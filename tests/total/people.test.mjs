// How many different people took part, as the database itself counts them (#121). Local SQLite, not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { migrate } from '../../src/db/migrate.mjs';
import { ADD, CORRECTION, MIGRATIONS, insert, open as openAll } from '../db/lib/database.mjs';

const BEFORE = 6; // the migrations before this one
let last = 0;
const add = (db, account, more = {}) => insert(db, 'ledger', { ...ADD, account_id: account, op_id: `op-${last += 1}`, public_id: `00000000-0000-4000-8000-${String(last).padStart(12, '0')}`, ...more });
const correct = (db, account, id) => add(db, account, { ...CORRECTION, account_id: account, op_id: `op-${last + 1}`, corrected_submission_id: id });
const rows = (db, sql) => db.prepare(sql).all().map((r) => Object.values(r));
/** [the period, how many in it, how many ever, [account, its last period, whether ever]...] */
const people = (db) => [...rows(db, 'SELECT period_id, n FROM period_cohort')[0], rows(db, 'SELECT n FROM total_cohort')[0][0], ...rows(db, 'SELECT account_id, last_period_id, ever_contributed FROM account_counters ORDER BY account_id')];
/** What a batch that publishes will do. */
const nextPeriod = (db) => db.exec('UPDATE period_cohort SET period_id = period_id + 1, n = 0');

test('each account is counted once in a period and once ever, for a count or a correction', () => {
  const db = openAll();
  assert.deepEqual(people(db), [1, 0, 0, ['acct-1', null, 0], ['acct-2', null, 0]]);
  add(db, 'acct-1');
  add(db, 'acct-1');
  assert.deepEqual(people(db), [1, 1, 1, ['acct-1', 1, 1], ['acct-2', null, 0]]);
  add(db, 'acct-2');
  assert.deepEqual(people(db), [1, 2, 2, ['acct-1', 1, 1], ['acct-2', 1, 1]]);
  nextPeriod(db);
  assert.deepEqual(people(db), [2, 0, 2, ['acct-1', 1, 1], ['acct-2', 1, 1]]);
  correct(db, 'acct-1', 1);
  correct(db, 'acct-1', 1);
  assert.deepEqual(people(db), [2, 1, 2, ['acct-1', 2, 1], ['acct-2', 1, 1]]);
});

test('a count that is refused counts nobody, whatever refuses it', () => {
  const db = openAll();
  assert.throws(() => correct(db, 'acct-1', 9), /CORRECTION_ORIGINAL/);
  db.exec("CREATE TRIGGER fault AFTER UPDATE ON total_cohort BEGIN SELECT RAISE(ABORT, 'FAULT'); END");
  assert.throws(() => add(db, 'acct-1'), /FAULT/);
  assert.deepEqual([people(db), rows(db, 'SELECT * FROM ledger')], [[1, 0, 0, ['acct-1', null, 0], ['acct-2', null, 0]], []]);
});

test('without its numbers of people nothing is counted at all', () => {
  for (const table of ['period_cohort', 'total_cohort']) {
    const db = openAll();
    db.exec(`DELETE FROM ${table}`);
    assert.throws(() => add(db, 'acct-1'), /COUNTER_MISSING/, table);
    assert.deepEqual(rows(db, 'SELECT * FROM ledger'), []);
  }
});

test('deleting an account takes both of its notes away and lowers neither number', () => {
  const db = openAll();
  add(db, 'acct-1');
  add(db, 'acct-2');
  db.exec("UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02', entry_stored = 1 WHERE id = 'acct-1'");
  db.exec("DELETE FROM ledger WHERE account_id = 'acct-1'; DELETE FROM account_counters WHERE account_id = 'acct-1'; DELETE FROM accounts WHERE id = 'acct-1'");
  assert.deepEqual(people(db), [1, 2, 2, ['acct-2', 1, 1]]);
});

test('a database that held counts before has the same numbers as if they had been made after', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, MIGRATIONS.slice(0, BEFORE));
  for (const id of ['acct-1', 'acct-2', 'acct-3', 'acct-4']) insert(db, 'accounts', { id, zone: 'UTC', created_at: 0 });
  add(db, 'acct-1');
  add(db, 'acct-1');
  add(db, 'acct-3');
  add(db, 'acct-4');
  // One is half way through a deletion: its counts have left, but it is still there.
  db.exec("UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02', entry_stored = 1 WHERE id = 'acct-4'; DELETE FROM ledger WHERE account_id = 'acct-4'");
  migrate(db, MIGRATIONS);
  assert.deepEqual(people(db), [1, 3, 3, ['acct-1', 1, 1], ['acct-2', null, 0], ['acct-3', 1, 1], ['acct-4', 1, 1]]);
  add(db, 'acct-3');
  add(db, 'acct-2');
  assert.deepEqual(people(db).slice(0, 3), [1, 4, 4]);
});

test('an empty database is taken over as nobody', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, MIGRATIONS);
  assert.deepEqual(people(db), [1, 0, 0]);
});

test('there is one of each number, whole and never below 0', () => {
  const db = openAll();
  for (const sql of ["INSERT INTO period_cohort (id, period_id, n) VALUES (2, 1, 0)", 'INSERT INTO total_cohort (id, n) VALUES (2, 0)', 'UPDATE period_cohort SET n = -1', 'UPDATE total_cohort SET n = -1', 'UPDATE period_cohort SET n = 0.5', 'UPDATE period_cohort SET period_id = 0', 'UPDATE account_counters SET ever_contributed = 2']) {
    assert.throws(() => db.exec(sql), /CHECK constraint|cannot store REAL/, sql);
  }
});
