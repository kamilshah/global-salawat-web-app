// Deleting an account over the routes (#120): who may, what every device is told, signing in meanwhile, and what is done after
// a restore. Local SQLite and the made-up Google, not Cloudflare D1 and not the real one. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { StorageBusyError, localDatabase } from '../../src/db/local.mjs';
import { createDeletion } from '../../src/deletion/steps.mjs';
import { createRoutes } from '../../src/routes.mjs';
import { JOURNAL_MIGRATIONS } from '../db/lib/database.mjs';
import { NOW, openDatabase, service } from '../signin/lib/service.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { drift } from '../submissions/lib/oracle.mjs';

const DELETE = 'POST /v1/me/delete';
const uuid = () => crypto.randomUUID();

/** Person 1 and person 2, each with counts. s.broken: whether the journal can't be written. s.before: runs before each write. */
async function twoPeople(t) {
  const hooks = { broken: false, before: async () => {} };
  const wrap = (db, which) => ({
    all: db.all,
    async batch(statements) {
      if (hooks.broken && which === 'journal') throw new StorageBusyError('no journal');
      await hooks.before(which, statements);
      return db.batch(statements);
    },
  });
  const s = await service(t, { create: createRoutes, countSettings: TEST_VALUES, totalSettings: { TOTAL_MAX_AGE: 60 }, wrap });
  const counted = (units) => ({ op_id: uuid(), units, source: 'TAP', claimed_occurred_at: new Date(s.clock.now).toISOString(), sent_at: new Date(s.clock.now).toISOString() });
  const person = async (n) => {
    const p = s.browser();
    const { account } = await p.signIn(n);
    const ask = async (route, more = {}) => { const { status, body, set } = await p.ask(route, { ...more, headers: { 'x-account': account, ...more.headers } }); return [status, body.code ?? body, set]; };
    const send = (units, body = counted(units)) => ask('POST /v1/submissions', { body });
    const lifetime = async () => (await ask('GET /v1/me/totals'))[1].lifetime_units;
    return { p, account, ask, send, lifetime };
  };
  const [one, two] = [await person(1), await person(2)];
  const [, { submission_id: first }] = await one.send(5);
  await one.send(7);
  await one.ask('POST /v1/corrections', { body: { op_id: uuid(), submission_id: first, units: 2 } });
  await two.send(4);
  const global = () => s.sqlite.prepare('SELECT * FROM global_counter').all().map((r) => ({ ...r }));
  const right = () => assert.deepEqual(drift(s.sqlite, { now: s.clock.now, retention: TEST_VALUES.KEY_RETENTION }), []);
  const said = async (who, route = 'GET /v1/me/totals', more) => (await who.ask(route, more)).slice(0, 2);
  const states = () => s.rows().accounts.map((a) => [a.ref, a.state]).sort(([ref]) => (ref === one.account ? -1 : 1)); // the first person first
  const lines = (event) => s.logs.filter((l) => l.event === event);
  return { ...s, hooks, person, counted, one, two, global, right, said, states, lines };
}
const outcome = async (who, route, more) => (await who.ask(route, more)).slice(0, 2);

test('a person deletes their account; their total stays in everybody’s, and signing in again starts a new person at 0', async (t) => {
  const s = await twoPeople(t);
  const before = s.global();
  const [status, body, set] = await s.one.ask(DELETE);
  assert.deepEqual([status, body], [200, {}]);
  assert.deepEqual(set.map((c) => c.split(';')[0]), ['__Host-session=']);
  assert.deepEqual(s.states(), [[s.two.account, 'ACTIVE']]);
  assert.deepEqual([s.global(), await s.two.lifetime()], [before, 4]);
  s.right();

  const again = await s.person(1);
  assert.notEqual(again.account, s.one.account);
  assert.deepEqual([await again.lifetime(), (await again.send(1))[0], await again.lifetime()], [0, 201, 1]);
  s.right();
});

test('only the person who is signed in and named, from the app’s own page, deletes anything', async (t) => {
  const s = await twoPeople(t);
  const everything = () => JSON.stringify([s.rows(), s.global(), s.journal.prepare('SELECT * FROM deletion_entries').all()]);
  const before = everything();
  for (const [headers, answer] of [
    [{ 'x-account': s.two.account }, [401, 'UNAUTHENTICATED']], [{ 'x-account': null }, [401, 'UNAUTHENTICATED']], [{ 'x-account': s.rows().accounts[0].id }, [401, 'UNAUTHENTICATED']],
    [{ origin: 'https://evil.example' }, [403, 'NOT_FROM_THE_APP']], [{ origin: null }, [403, 'NOT_FROM_THE_APP']], [{ 'content-type': 'text/plain' }, [403, 'NOT_FROM_THE_APP']],
  ]) assert.deepEqual(await outcome(s.one, DELETE, { headers }), answer, JSON.stringify(headers));
  const { status, body } = await s.browser().ask(DELETE, { headers: { 'x-account': s.one.account } }); // knows the name, but is not signed in
  assert.deepEqual([status, body.code], [401, 'UNAUTHENTICATED']);
  assert.equal(everything(), before);
});

test('the other devices are told that it is deleted, on every route, and nobody else is', async (t) => {
  const s = await twoPeople(t);
  const phone = await s.person(1);
  await s.one.ask(DELETE);
  for (const [route, more] of [
    ['GET /v1/session'], ['GET /v1/me/totals'], ['GET /v1/me/entries', { query: '?date=2027-01-01' }], ['POST /v1/submissions', { body: s.counted(1) }],
    ['POST /v1/corrections', { body: { op_id: uuid(), submission_id: uuid(), units: 1 } }], ['POST /v1/sign-out/everywhere'], [DELETE],
  ]) {
    assert.deepEqual(await s.said(phone, route, more), [410, 'ACCOUNT_DELETED'], route);
    for (const name of [null, 'somebody', '']) assert.deepEqual(await outcome(phone, route, { ...more, headers: { 'x-account': name } }), [401, 'UNAUTHENTICATED'], `${route} ${name}`);
  }
  assert.equal(await s.two.lifetime(), 4);
  s.right();
});

test('while it can’t be finished nothing is removed, everybody of the account is told so, and any device of theirs goes on with it', async (t) => {
  const s = await twoPeople(t);
  const phone = await s.person(1);
  s.hooks.broken = true;
  const rows = () => s.sqlite.prepare('SELECT count(*) AS n FROM ledger').get().n;
  const before = rows();
  assert.deepEqual(await s.said(s.one, DELETE), [409, 'ACCOUNT_DELETING']);
  for (const who of [phone, s.one]) for (const [route, more] of [['GET /v1/session'], ['GET /v1/me/totals'], ['POST /v1/submissions', { body: s.counted(1) }], [DELETE]]) assert.deepEqual(await s.said(who, route, more), [409, 'ACCOUNT_DELETING'], route);
  assert.deepEqual([rows(), s.states()[0], await s.two.lifetime()], [before, [s.one.account, 'DELETING'], 4]);
  s.right();
  s.hooks.broken = false;
  assert.deepEqual(await s.said(phone), [410, 'ACCOUNT_DELETED']);
  assert.deepEqual(s.states(), [[s.two.account, 'ACTIVE']]);
  s.right();
});

test('signing in meanwhile never opens the account, on either way in', async (t) => {
  const s = await twoPeople(t);
  // Known to Google and to the server, but the account has gone from the browser: straight in, if nothing stopped it.
  s.hooks.broken = true;
  await s.one.ask(DELETE);
  const p = s.browser();
  assert.equal((await p.choose(1)).to, '/#signin.deleting');
  assert.deepEqual([p.jar.get('__Host-session'), await p.principal()], [undefined, null]);
  assert.equal(s.lines('sign-in-return').at(-1).outcome, 'DELETING');
  assert.equal(s.states()[0][1], 'DELETING');

  // Finished at the way back: this visit still says so, and the next one starts a new person.
  const back = (await p.atGoogle())['Made-up person 1'];
  s.hooks.broken = false;
  assert.equal((await p.comeBack(back)).to, '/#signin.deleting');
  assert.deepEqual(s.states(), [[s.two.account, 'ACTIVE']]);
  assert.equal((await p.choose(1)).to, '/#confirm');
});

test('a deletion that starts between the look-up and the session gives no session', async (t) => {
  const s = await twoPeople(t);
  const { id } = s.rows().accounts.find((a) => a.ref === s.one.account);
  const at = async (needle, run) => {
    s.hooks.broken = true;
    s.hooks.before = async (_which, statements) => {
      if (!statements.some(([sql]) => sql.includes(needle))) return;
      s.hooks.before = async () => {};
      await s.deletion.begin(id);
    };
    const result = await run();
    assert.equal(s.rows().sessions.filter((r) => r.account_id === id).length, 0);
    return result;
  };
  const p = s.browser();
  assert.equal((await at('INSERT INTO sessions', () => p.choose(1))).to, '/#signin.deleting');
});

test('Continue for a person whose account is being deleted gives no session either', async (t) => {
  const s = await twoPeople(t);
  // Two devices of a new person: one makes the account and deletes it, the other is still at the 18+ screen.
  await s.one.ask(DELETE); // person 1 is new again
  const [a, b] = [s.browser(), s.browser()];
  await a.choose(1);
  await b.choose(1);
  const held = s.rows().started_sign_ups;
  await a.agree();
  const { account } = (await a.ask('GET /v1/session')).body;
  // As if the second had come back from Google just before the first pressed Continue.
  for (const row of held) s.sqlite.prepare('INSERT INTO started_sign_ups (token_hash, sub, ends_at) VALUES (?, ?, ?)').run(row.token_hash, row.sub, row.ends_at);
  s.hooks.broken = true;
  await a.ask(DELETE, { headers: { 'x-account': account } });
  const { status, body } = await b.agree();
  assert.deepEqual([status, body.code], [409, 'ACCOUNT_DELETING']);
  assert.equal(s.rows().sessions.length, 1);
});

test('a count or correction at the moment of the deletion is refused, or was accepted before and is kept once', async (t) => {
  for (const kind of ['submission', 'correction']) {
    const s = await twoPeople(t);
    const { id } = s.rows().accounts.find((a) => a.ref === s.one.account);
    const row = s.sqlite.prepare("SELECT public_id FROM ledger WHERE account_id = ? AND kind = 'ADD' ORDER BY id DESC").get(id);
    const units = () => s.sqlite.prepare('SELECT gross_added_units - corrected_units AS n FROM global_counter').get().n;
    const before = units();
    s.hooks.before = async (_which, statements) => {
      if (!statements.some(([sql]) => sql.includes('INSERT INTO ledger'))) return;
      s.hooks.before = async () => {};
      await s.deletion.begin(id);
    };
    const answer = kind === 'submission' ? await s.said(s.one, 'POST /v1/submissions', { body: s.counted(3) })
      : await s.said(s.one, 'POST /v1/corrections', { body: { op_id: uuid(), submission_id: row.public_id, units: 1 } });
    assert.deepEqual(answer, [409, 'ACCOUNT_DELETING'], kind);
    assert.deepEqual([await s.said(s.one), units()], [[410, 'ACCOUNT_DELETED'], before]);
    s.right();
  }
});

test('nothing is read of an account whose deletion started after the request was let in', async (t) => {
  const s = await twoPeople(t);
  const { id } = s.rows().accounts.find((a) => a.ref === s.one.account);
  const sqlite = localDatabase(s.sqlite);
  let started = false;
  const db = { batch: sqlite.batch, async all(sql, ...values) { if (!started && sql.includes('FROM accounts')) { started = true; await s.deletion.begin(id); } return sqlite.all(sql, ...values); } };
  const { createTotalsHandler } = await import('../../src/submissions/read.mjs');
  const read = createTotalsHandler({ db, clock: () => s.clock.now, log: () => {}, principal: async () => ({ accountId: id }) });
  const response = await read(new Request('https://example.com/v1/me/totals'));
  assert.deepEqual([response.status, (await response.json()).code], [409, 'ACCOUNT_DELETING']);
});

test('two requests at once, and one while it runs, delete once', async (t) => {
  const s = await twoPeople(t);
  const phone = await s.person(1);
  const before = s.global();
  const answers = await Promise.all([s.said(s.one, DELETE), s.said(phone, DELETE), s.said(s.one, DELETE)]);
  assert.ok(answers.some(([status]) => status === 200) && answers.every(([status]) => [200, 410].includes(status)), JSON.stringify(answers));
  assert.deepEqual([s.global(), s.journal.prepare('SELECT count(*) AS n FROM deletion_entries').get().n, s.states()], [before, 1, [[s.two.account, 'ACTIVE']]]);
  s.right();
});

test('the next sign-in of anybody finishes a deletion that waits, and one that can’t be finished stops nobody', async (t) => {
  const s = await twoPeople(t);
  s.hooks.broken = true;
  await s.one.ask(DELETE);
  assert.equal((await s.browser().choose(2)).to, '/#home');
  assert.equal(s.states()[0][1], 'DELETING');
  s.hooks.broken = false;
  assert.equal((await s.browser().ask('GET /v1/sign-in')).status, 303);
  assert.deepEqual(s.states(), [[s.two.account, 'ACTIVE']]);
  s.right();
  assert.deepEqual(s.lines('deletion-waiting').map((l) => l.outcome), ['STOPPED', 'STOPPED', 'DELETED']);
});

test('no log line holds an id, a reference or Google’s id', async (t) => {
  const s = await twoPeople(t);
  const { accounts: [{ id, ref }], sign_in_identities: ids } = s.rows();
  s.hooks.broken = true;
  await s.one.ask(DELETE);
  s.hooks.broken = false;
  await s.one.ask('GET /v1/me/totals');
  for (const line of s.logs) assert.ok(Object.values(line).every((v) => typeof v === 'number' || /^[A-Z_]+$|^[a-z-]+$/.test(v)), JSON.stringify(line));
  for (const secret of [id, ref, ...ids.map((i) => i.sub)]) assert.ok(!JSON.stringify(s.logs).includes(secret));
});

test('restored from a copy of before, the journal deletes the person again, and nobody else', async (t) => {
  const s = await twoPeople(t);
  const path = `/tmp/restore-${uuid()}.sqlite`;
  s.sqlite.prepare('VACUUM INTO ?').run(path);
  t.after(async () => (await import('node:fs')).rmSync(path, { force: true }));
  await s.one.ask(DELETE);
  const after = s.rows();

  const restored = openDatabase(path);
  const logs = [];
  const deletion = createDeletion({ db: localDatabase(restored), journal: localDatabase(s.journal), clock: () => NOW + 90 * 86_400_000, log: (l) => logs.push(l), rows: 2 });
  assert.equal(restored.prepare('SELECT count(*) AS n FROM accounts').get().n, 2);
  await deletion.goOnAll();
  assert.equal(restored.prepare('SELECT count(*) AS n FROM accounts').get().n, 2); // nothing in the copy itself says so
  assert.equal(await deletion.deleteAgain(), 1);
  const all = (db, table) => db.prepare(`SELECT * FROM ${table}`).all().map((r) => ({ ...r }));
  assert.deepEqual(all(restored, 'accounts'), after.accounts);
  assert.deepEqual(all(restored, 'sessions'), after.sessions);
  for (const table of ['deleted_accounts', 'global_counter', 'month_totals', 'ledger']) assert.deepEqual(all(restored, table), all(s.sqlite, table), table);
  assert.equal(all(s.journal, 'deletion_entries').length, 1);
  assert.equal(await deletion.deleteAgain(), 0);
});

test('restored but not deleted again, a person who deletes once more in a later month is still deleted', async (t) => {
  const s = await twoPeople(t);
  const { id } = s.rows().accounts.find((a) => a.ref === s.one.account);
  s.journal.prepare('INSERT INTO deletion_entries VALUES (?, ?)').run(id, '2020-01');
  assert.equal((await s.said(s.one, DELETE))[0], 200);
  assert.deepEqual(s.journal.prepare('SELECT deletion_month FROM deletion_entries').all().map((r) => r.deletion_month), ['2020-01']);
  s.right();
});

test('after a restore, a person who can’t be deleted again is not passed over in silence', async (t) => {
  const s = await twoPeople(t);
  const { id } = s.rows().accounts[0];
  const journal = openDatabase(':memory:', JOURNAL_MIGRATIONS);
  journal.prepare('INSERT INTO deletion_entries VALUES (?, ?)').run(id, '2027-01');
  s.sqlite.prepare('DELETE FROM account_counters WHERE account_id = ?').run(id); // damaged by hand
  const deletion = createDeletion({ db: localDatabase(s.sqlite), journal: localDatabase(journal), clock: () => NOW, log: () => {}, rows: 2 });
  await assert.rejects(() => deletion.deleteAgain(), /COUNTER_MISSING/);
});
