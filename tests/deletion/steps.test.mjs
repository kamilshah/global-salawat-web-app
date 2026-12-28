// The steps of deleting an account (#120), stopped at every point, against a separate calculation. Local SQLite, not
// Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { StorageBusyError, localDatabase } from '../../src/db/local.mjs';
import { migrate } from '../../src/db/migrate.mjs';
import { createDeletion } from '../../src/deletion/steps.mjs';
import { JOURNAL_MIGRATIONS, dump, insert } from '../db/lib/database.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { drift } from '../submissions/lib/oracle.mjs';
import { MINUTE, NOW, service } from '../submissions/lib/service.mjs';

const DAY = 24 * 60 * MINUTE;
const rowsOf = (sqlite, sql, ...values) => sqlite.prepare(sql).all(...values).map((r) => ({ ...r }));

/** Two people with counts, corrections, keys, a zone change and what sign-in keeps. acct-1 has 5 rows in two months. */
async function people({ rows = 2 } = {}) {
  const s = service();
  const journal = new DatabaseSync(':memory:');
  migrate(journal, JOURNAL_MIGRATIONS);
  s.sqlite.exec("UPDATE accounts SET ref = 'ref-of-' || id");
  for (const [i, id] of ['acct-1', 'acct-2'].entries()) {
    insert(s.sqlite, 'sign_in_identities', { sub: `sub-of-${id}`, account_id: id });
    insert(s.sqlite, 'adult_confirmations', { account_id: id, confirmed_at: 0, terms_version: 'x' });
    insert(s.sqlite, 'timezone_history', { account_id: id, effective_from: 0, zone: 'UTC' });
    insert(s.sqlite, 'started_sign_ups', { token_hash: String(i).repeat(64), sub: `sub-of-${id}`, ends_at: NOW });
    for (const n of [2, 3]) insert(s.sqlite, 'sessions', { token_hash: `${i}${n}`.repeat(32), account_id: id, created_day: '2027-01-31', renewed_day: '2027-01-31', ends_day: '2028-03-06' });
    const { body } = await s.send(10 * i + 1, { units: 5, account: id });
    await s.correct(10 * i + 2, body.submission_id, 2, { account: id });
    await s.send(10 * i + 3, { units: 9, account: id });
  }
  s.clock.now += DAY; // February
  await s.send(4, { units: 7 });
  await s.send(5, { units: 1 });
  const logs = [];
  /** wrap: what stands between the steps and each database. */
  const deletion = (wrap = (db) => db) => createDeletion({ db: wrap(localDatabase(s.sqlite), 'main'), journal: wrap(localDatabase(journal), 'journal'), clock: () => s.clock.now, log: (line) => logs.push(line), rows });
  const right = () => assert.deepEqual(drift(s.sqlite, { now: s.clock.now, retention: TEST_VALUES.KEY_RETENTION }), []);
  right();
  return { ...s, journal, logs, deletion, right, entries: () => rowsOf(journal, 'SELECT * FROM deletion_entries') };
}
const state = (s) => rowsOf(s.sqlite, "SELECT state, entry_stored FROM accounts WHERE id = 'acct-1'")[0];
/** Every table that still holds a text that belongs to acct-1. */
function whereItIs(s, words) {
  const found = [];
  for (const db of [s.sqlite, s.journal]) {
    for (const { name } of rowsOf(db, "SELECT name FROM sqlite_schema WHERE type = 'table'")) {
      const text = JSON.stringify(rowsOf(db, `SELECT * FROM ${name}`));
      if (words.some((word) => text.includes(word))) found.push(name);
    }
  }
  return found.sort();
}

/** The end of every deletion of acct-1, however it went. */
function isDeleted(s, before, words) {
  s.right();
  assert.deepEqual(whereItIs(s, words), ['deleted_accounts', 'deletion_entries']);
  assert.deepEqual(rowsOf(s.sqlite, 'SELECT * FROM deleted_accounts'), [{ id: 'acct-1', ref: 'ref-of-acct-1', deletion_month: '2027-02' }]);
  assert.deepEqual(s.entries(), [{ account_id: 'acct-1', deletion_month: '2027-02' }]);
  const now = dump(s.sqlite);
  assert.deepEqual(now.global_counter, before.global_counter);
  assert.deepEqual(now.month_totals.map((m) => [m.attributed_month, m.accepted_units, m.accepted_rows, m.pool_units, m.pool_rows]), [['2027-01', 24, 6, 12, 3], ['2027-02', 8, 2, 8, 2]]);
  for (const table of ['ledger', 'operation_keys', 'account_counters']) assert.deepEqual(now[table], before[table].filter((r) => r.account_id === 'acct-2'), table);
  for (const table of ['sessions', 'sign_in_identities', 'adult_confirmations', 'timezone_history']) assert.ok(rowsOf(s.sqlite, `SELECT * FROM ${table}`).every((r) => r.account_id === 'acct-2'), table);
  assert.deepEqual([rowsOf(s.sqlite, 'SELECT count(*) AS n FROM sessions')[0].n, rowsOf(s.sqlite, 'SELECT sub FROM started_sign_ups')], [2, [{ sub: 'sub-of-acct-2' }]]);
}
const words = (s) => ['acct-1', ...dump(s.sqlite).ledger.filter((r) => r.account_id === 'acct-1').flatMap((r) => [r.public_id, r.op_id])];

test('everything of the person goes, one marker and one entry stay, and what they counted stays counted', async () => {
  const s = await people();
  const [before, all] = [dump(s.sqlite), words(s)];
  await s.deletion().begin('acct-1');
  assert.deepEqual(rowsOf(s.sqlite, 'SELECT account_id FROM sessions'), [{ account_id: 'acct-2' }, { account_id: 'acct-2' }]); // signed out at once
  assert.equal(await s.deletion().goOn('acct-1'), 'DELETED');
  isDeleted(s, before, all);
  assert.equal(await s.deletion().goOn('acct-1'), 'DELETED');
  isDeleted(s, before, all);
});

test('stopped before or after any write, it ends the same once somebody else goes on with it; the totals are right all the way', async () => {
  const points = async (stop) => {
    const s = await people({ rows: 1 });
    const [before, all] = [dump(s.sqlite), words(s)];
    let writes = 0;
    const wrap = (db) => ({
      all: db.all,
      async batch(statements) {
        writes += 1;
        if (stop === writes - 0.5) throw new Error('stopped before');
        await db.batch(statements);
        s.right();
        if (stop === writes) throw new Error('stopped after');
      },
    });
    const run = async () => { const d = s.deletion(wrap); await d.begin('acct-1'); await d.goOn('acct-1'); };
    if (stop === undefined) await run(); else await assert.rejects(run, /stopped/);
    s.right();
    if (stop === 0.5) { assert.equal(state(s).state, 'ACTIVE'); return writes; } // it never began, so there is nothing to go on with
    // The person never comes back.
    await s.deletion().goOnAll();
    isDeleted(s, before, all);
    return writes;
  };
  const writes = await points();
  assert.equal(writes, 9); // begin, the journal, noting it, five pieces of one row, the end
  for (let n = 0.5; n <= writes; n += 0.5) await points(n);
});

test('without the journal nothing is removed, and it goes on once the journal is back', async () => {
  const s = await people();
  const [before, all] = [dump(s.sqlite), words(s)];
  let broken = true;
  const wrap = (db, which) => ({ all: db.all, batch: async (statements) => { if (broken && which === 'journal') throw new StorageBusyError('no journal'); return db.batch(statements); } });
  const deletion = s.deletion(wrap);
  await deletion.begin('acct-1');
  await assert.rejects(() => deletion.goOn('acct-1'), /no journal/);
  await deletion.goOnAll(); // reports, and does not throw
  assert.deepEqual(dump(s.sqlite), before);
  assert.deepEqual([state(s), s.entries()], [{ state: 'DELETING', entry_stored: 0 }, []]);
  broken = false;
  await deletion.goOnAll();
  isDeleted(s, before, all);
  assert.deepEqual(s.logs, [{ event: 'deletion-waiting', outcome: 'STOPPED' }, { event: 'deletion-waiting', outcome: 'DELETED' }]);
});

test('an entry that the journal only seemed to store is not taken as stored', async () => {
  const s = await people();
  const before = dump(s.sqlite);
  const deletion = s.deletion((db, which) => (which === 'journal' ? { all: db.all, batch: async () => {} } : db));
  await deletion.begin('acct-1');
  await assert.rejects(() => deletion.goOn('acct-1'), /JOURNAL_ENTRY_MISSING/);
  assert.deepEqual([dump(s.sqlite), state(s)], [before, { state: 'DELETING', entry_stored: 0 }]);
});

test('the month of the entry is that of the start, however late it goes on', async () => {
  const s = await people();
  await s.deletion().begin('acct-1');
  s.clock.now += 40 * DAY;
  await s.deletion().begin('acct-1');
  await s.deletion().goOnAll();
  assert.deepEqual(s.entries(), [{ account_id: 'acct-1', deletion_month: '2027-02' }]);
});

test('two at once delete once', async () => {
  const s = await people({ rows: 1 });
  const [before, all] = [dump(s.sqlite), words(s)];
  const [a, b] = [s.deletion(), s.deletion()];
  await Promise.all([a.begin('acct-1'), b.begin('acct-1')]);
  assert.deepEqual(await Promise.all([a.goOn('acct-1'), b.goOn('acct-1'), b.goOnAll()]), ['DELETED', 'DELETED', undefined]);
  isDeleted(s, before, all);
});

test('going on never deletes an account that nobody asked to delete', async () => {
  const s = await people();
  const before = dump(s.sqlite);
  assert.equal(await s.deletion().goOn('acct-1'), 'ACTIVE');
  await s.deletion().goOnAll();
  assert.deepEqual([dump(s.sqlite), s.entries(), s.logs, state(s).state], [before, [], [], 'ACTIVE']);
});

test('one deletion that can’t go on does not hold up another, and no log line says whose it is', async () => {
  const s = await people();
  const deletion = s.deletion();
  await deletion.begin('acct-1');
  await deletion.begin('acct-2');
  s.sqlite.exec("DELETE FROM account_counters WHERE account_id = 'acct-1'"); // damaged by hand
  await deletion.goOnAll();
  assert.deepEqual(rowsOf(s.sqlite, 'SELECT id, state FROM accounts'), [{ id: 'acct-1', state: 'DELETING' }]);
  assert.deepEqual(s.logs, [{ event: 'deletion-waiting', outcome: 'STOPPED', reason: 'COUNTER_MISSING' }, { event: 'deletion-waiting', outcome: 'DELETED' }]);
});

test('a database that can’t be read is told, and stops nothing else', async () => {
  const logs = [];
  const broken = { all: async () => { throw new StorageBusyError('storage is busy'); } };
  await createDeletion({ db: broken, journal: broken, clock: () => NOW, log: (line) => logs.push(line), rows: 1 }).goOnAll();
  assert.deepEqual(logs, [{ event: 'deletion-waiting', outcome: 'STOPPED' }]);
});

test('it does not start without the number of rows of a piece', () => {
  for (const rows of [undefined, 0, 1.5, '[TBD]']) assert.throws(() => createDeletion({ rows }), /DELETE_CHUNK_ROWS is \[TBD\]/);
});
