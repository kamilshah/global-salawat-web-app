// What the database itself guarantees when an account is deleted (#120). Local SQLite, not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { migrate } from '../../src/db/migrate.mjs';
import { ADD, CORRECTION, JOURNAL_MIGRATIONS, MIGRATIONS, dump, insert, open as openAll } from './lib/database.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FEBRUARY = { occurred_local_date: '2027-02-01', attributed_local_date: '2027-02-01', attributed_month: '2027-02' };
const DELETING = "UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02' WHERE id = 'acct-1'";
const STORED = "UPDATE accounts SET entry_stored = 1 WHERE id = 'acct-1'";
const SESSION = { token_hash: 'a'.repeat(64), account_id: 'acct-1', created_day: '2027-01-31', renewed_day: '2027-01-31', ends_day: '2028-03-06' };

/** acct-1 has 5, 2 taken off, and 4 in the next month; acct-2 has 7. */
function open() {
  const db = openAll();
  db.exec("UPDATE accounts SET ref = 'ref-of-' || id");
  insert(db, 'ledger', { ...ADD, units: 5, public_id: id(1) });
  insert(db, 'ledger', { ...CORRECTION, units: -2, public_id: id(2) });
  insert(db, 'ledger', { ...ADD, ...FEBRUARY, op_id: 'op-3', units: 4, public_id: id(3) });
  insert(db, 'ledger', { ...ADD, account_id: 'acct-2', units: 7, public_id: id(4) });
  return db;
}
const all = (db) => ({ ...dump(db), accounts: db.prepare('SELECT * FROM accounts').all().map((r) => ({ ...r })) });
const refused = (db, sql, why) => {
  const before = all(db);
  assert.throws(() => db.exec(sql), why, sql);
  assert.deepEqual(all(db), before, sql);
};
const ACCOUNT_GONE = "DELETE FROM account_counters WHERE account_id = 'acct-1'; DELETE FROM accounts WHERE id = 'acct-1'";

test('an account that was there before is active, with nothing moved', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, MIGRATIONS.slice(0, 5));
  insert(db, 'accounts', { id: 'old', zone: 'UTC', created_at: 0 });
  insert(db, 'ledger', { ...ADD, account_id: 'old', public_id: id(1) });
  migrate(db, MIGRATIONS);
  assert.deepEqual({ ...db.prepare('SELECT state, deletion_reason, deletion_month, entry_stored FROM accounts').get() }, { state: 'ACTIVE', deletion_reason: null, deletion_month: null, entry_stored: 0 });
  const { account_counters: [account], month_totals: [month] } = dump(db);
  assert.deepEqual([account.folded_units, month.pool_units, month.pool_rows, month.live_units], [0, 0, 0, 3]);
});

test('a ledger row leaves only if its account is being deleted and the journal has it', () => {
  const db = open();
  refused(db, 'DELETE FROM ledger WHERE id = 1', /LEDGER_APPEND_ONLY/);
  db.exec(DELETING);
  refused(db, 'DELETE FROM ledger WHERE id = 1', /LEDGER_APPEND_ONLY/);
  db.exec(STORED);
  refused(db, 'DELETE FROM ledger', /LEDGER_APPEND_ONLY/); // one of them is somebody else's
  refused(db, 'UPDATE ledger SET units = 9 WHERE id = 1', /LEDGER_APPEND_ONLY/);
  db.exec('DELETE FROM ledger WHERE id = 1');
  assert.equal(dump(db).ledger.length, 3);
});

test('each row that leaves moves its units to the pool of its month and to the account, and no total changes', () => {
  const db = open();
  const before = dump(db);
  db.exec(DELETING);
  db.exec(STORED);
  const seen = [];
  for (const row of [1, 2, 3]) { // the submission leaves before its correction
    db.exec(`DELETE FROM ledger WHERE id = ${row}`);
    const now = dump(db);
    assert.deepEqual(now.global_counter, before.global_counter);
    seen.push([now.account_counters[0].folded_units, ...now.month_totals.flatMap((m) => [m.live_units, m.live_rows, m.pool_units, m.pool_rows])]);
    for (const [i, { live_units, live_rows, pool_units, pool_rows, ...rest }] of now.month_totals.entries()) {
      const { live_units: _u, live_rows: _r, pool_units: _p, pool_rows: _q, ...was } = before.month_totals[i];
      assert.deepEqual(rest, was);
    }
    assert.equal(now.account_counters[0].lifetime_units, 7);
  }
  assert.deepEqual(seen, [[5, 5, 2, 5, 1, 4, 1, 0, 0], [3, 7, 1, 3, 2, 4, 1, 0, 0], [7, 7, 1, 3, 2, 0, 0, 4, 1]]);
  assert.deepEqual(dump(db).account_counters[1], before.account_counters[1]);
});

test('a missing counter stops a row from leaving', () => {
  for (const missing of ["DELETE FROM month_totals WHERE attributed_month = '2027-01'", "DELETE FROM account_counters WHERE account_id = 'acct-1'"]) {
    const db = open();
    db.exec(DELETING);
    db.exec(STORED);
    db.exec(missing);
    refused(db, 'DELETE FROM ledger WHERE id = 1', /COUNTER_MISSING/);
  }
});

test('an account that is being deleted takes no count, no correction and no session', () => {
  const db = open();
  db.exec(DELETING);
  const before = all(db);
  for (const conflict of ['', 'OR IGNORE', 'OR REPLACE']) {
    assert.throws(() => insert(db, 'ledger', { ...ADD, op_id: 'op-5', public_id: id(5) }, conflict), /ACCOUNT_DELETING/);
    assert.throws(() => insert(db, 'ledger', { ...CORRECTION, op_id: 'op-5', public_id: id(5) }, conflict), /ACCOUNT_DELETING/);
    assert.throws(() => insert(db, 'sessions', SESSION, conflict), /ACCOUNT_DELETING/);
  }
  assert.deepEqual(all(db), before);
  insert(db, 'ledger', { ...ADD, account_id: 'acct-2', op_id: 'op-5', public_id: id(5) });
  insert(db, 'sessions', { ...SESSION, account_id: 'acct-2' });
});

test('a deletion is never taken back, and its state is whole', () => {
  const db = open();
  for (const half of ["state = 'DELETING'", "state = 'DELETING', deletion_reason = 'USER'", "state = 'DELETING', deletion_reason = 'OTHER', deletion_month = '2027-02'", "state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02-03'",
    "state = 'GONE'", "deletion_reason = 'USER'", "deletion_month = '2027-02'", 'entry_stored = 1']) refused(db, `UPDATE accounts SET ${half} WHERE id = 'acct-1'`, /constraint failed/);
  db.exec(DELETING);
  refused(db, "UPDATE accounts SET state = 'ACTIVE', deletion_reason = NULL, deletion_month = NULL WHERE id = 'acct-1'", /ACCOUNT_DELETING/);
  refused(db, "UPDATE accounts SET deletion_month = '2027-03' WHERE id = 'acct-1'", /ACCOUNT_DELETING/);
  db.exec(STORED);
  refused(db, "UPDATE accounts SET entry_stored = 0 WHERE id = 'acct-1'", /ACCOUNT_DELETING/);
});

test('an account goes only once it is being deleted, the journal has it and no row is left; then one marker stays', () => {
  const db = open();
  const rowsGone = "DELETE FROM ledger WHERE account_id = 'acct-1'";
  const refusedAll = (why) => { db.exec('BEGIN'); assert.throws(() => db.exec(ACCOUNT_GONE), why); db.exec('ROLLBACK'); };
  refusedAll(/ACCOUNT_NOT_READY/);
  db.exec(DELETING);
  refusedAll(/ACCOUNT_NOT_READY/);
  db.exec(STORED);
  refusedAll(/ACCOUNT_NOT_READY/);
  db.exec(rowsGone);
  db.exec(ACCOUNT_GONE);
  assert.deepEqual(db.prepare('SELECT * FROM deleted_accounts').all().map((r) => ({ ...r })), [{ id: 'acct-1', ref: 'ref-of-acct-1', deletion_month: '2027-02' }]);
  assert.deepEqual(db.prepare('SELECT id FROM accounts').all().map((r) => r.id), ['acct-2']);
});

test('an account without a row still has to be in the journal', () => {
  const db = openAll();
  assert.throws(() => db.exec(ACCOUNT_GONE), /ACCOUNT_NOT_READY/);
  const other = openAll();
  other.exec(DELETING);
  assert.throws(() => other.exec(ACCOUNT_GONE), /ACCOUNT_NOT_READY/);
});

test('the journal holds an id and a month, once, and only grows', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, JOURNAL_MIGRATIONS);
  insert(db, 'deletion_entries', { account_id: 'acct-1', deletion_month: '2027-02' });
  assert.throws(() => insert(db, 'deletion_entries', { account_id: 'acct-1', deletion_month: '2027-02' }), /UNIQUE/);
  assert.throws(() => insert(db, 'deletion_entries', { account_id: 'acct-2', deletion_month: '2027-02-03' }), /CHECK/);
  insert(db, 'deletion_entries', { account_id: 'acct-1', deletion_month: '2027-02' }, 'OR IGNORE');
  for (const sql of ["UPDATE deletion_entries SET deletion_month = '2027-03'", 'DELETE FROM deletion_entries', "INSERT OR REPLACE INTO deletion_entries VALUES ('acct-1', '2027-03')"]) assert.throws(() => db.exec(sql), /JOURNAL_APPEND_ONLY/, sql);
  assert.deepEqual(db.prepare('SELECT * FROM deletion_entries').all().map((r) => ({ ...r })), [{ account_id: 'acct-1', deletion_month: '2027-02' }]);
});
