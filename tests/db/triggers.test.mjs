// Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ADD, CORRECTION, KEY, insert, open } from './lib/database.mjs';

const CONFLICTS = ['', 'OR IGNORE', 'OR REPLACE', 'OR FAIL', 'OR ROLLBACK', 'OR ABORT'];
const TABLES = ['ledger', 'operation_keys', 'account_counters', 'global_counter', 'month_totals', 'ledger_high_water'];
const FEBRUARY = { occurred_local_date: '2027-02-01', attributed_local_date: '2027-02-01', attributed_month: '2027-02' };

const dump = (db, bigInts = false) => Object.fromEntries(TABLES.map((t) => {
  const all = db.prepare(`SELECT * FROM ${t}`);
  all.setReadBigInts(bigInts);
  return [t, all.all().map((r) => ({ ...r }))];
}));
const counters = (db) => {
  const { account_counters: a, global_counter: [g], month_totals: m } = dump(db);
  return {
    lifetime: a.map((r) => r.lifetime_units), global: [g.gross_added_units, g.corrected_units],
    months: Object.fromEntries(m.map((r) => [r.attributed_month, [r.accepted_units, r.accepted_rows, r.live_units, r.live_rows, r.gross_units, r.corrected_units]])),
  };
};

/** The insert is refused for the given reason and changes nothing, with every conflict clause. */
function refused(setUp, row, reason) {
  for (const conflict of CONFLICTS) {
    const db = open();
    setUp(db);
    const before = dump(db, true);
    assert.throws(() => insert(db, 'ledger', row, conflict), reason, conflict);
    assert.deepEqual(dump(db, true), before, conflict);
  }
}

test('an ADD and a CORRECTION move every counter in the same statement', () => {
  const db = open();
  insert(db, 'ledger', { ...ADD, units: 5 });
  assert.deepEqual(counters(db), { lifetime: [5, 0], global: [5, 0], months: { '2027-01': [5, 1, 5, 1, 5, 0] } });
  insert(db, 'ledger', { ...CORRECTION, units: -2 });
  assert.deepEqual(counters(db), { lifetime: [3, 0], global: [5, 2], months: { '2027-01': [3, 2, 3, 2, 5, 2] } });
  insert(db, 'ledger', { ...ADD, ...FEBRUARY, account_id: 'acct-2', op_id: 'op-3', units: 4 });
  assert.deepEqual(counters(db), { lifetime: [3, 4], global: [9, 2], months: { '2027-01': [3, 2, 3, 2, 5, 2], '2027-02': [4, 1, 4, 1, 4, 0] } });
});

test('last accepted time follows the latest ADD only and never moves backwards', () => {
  const db = open();
  const last = () => db.prepare("SELECT last_accepted_at AS t FROM account_counters WHERE account_id = 'acct-1'").get().t;
  insert(db, 'ledger', { ...ADD, accepted_at: 1000 });
  assert.equal(last(), 1000);
  insert(db, 'ledger', { ...ADD, op_id: 'op-3', accepted_at: 900 });
  assert.equal(last(), 1000);
  insert(db, 'ledger', { ...CORRECTION, accepted_at: 5000 });
  assert.equal(last(), 1000);
  insert(db, 'ledger', { ...ADD, op_id: 'op-4', accepted_at: 2000 });
  assert.equal(last(), 2000);
});

test('a live duplicate is refused and changes nothing', () => {
  const setUp = (db) => { insert(db, 'ledger', ADD); insert(db, 'operation_keys', KEY); };
  refused(setUp, { ...ADD, accepted_at: KEY.expires_at - 1 }, /LEDGER_LIVE_DUPLICATE/);
});

test('once the key has expired, the batch order accepts the op exactly once more', () => {
  const db = open();
  insert(db, 'ledger', ADD);
  insert(db, 'operation_keys', KEY);
  const accept = (accepted_at) => {
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM operation_keys WHERE account_id = ? AND op_id = ? AND expires_at <= ?').run(KEY.account_id, KEY.op_id, accepted_at);
      insert(db, 'ledger', { ...ADD, accepted_at });
      insert(db, 'operation_keys', { ...KEY, submission_id: 2, accepted_at, expires_at: accepted_at + 1000 });
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  accept(KEY.expires_at); // expires_at = accepted_at counts as expired
  assert.equal(counters(db).lifetime[0], 6);
  const before = dump(db);
  assert.throws(() => accept(KEY.expires_at + 1), /LEDGER_LIVE_DUPLICATE/);
  assert.deepEqual(dump(db), before);
});

test('a key whose expiry equals the accepted time is expired', () => {
  const db = open();
  insert(db, 'operation_keys', KEY);
  insert(db, 'ledger', { ...ADD, accepted_at: KEY.expires_at });
  assert.equal(counters(db).lifetime[0], 3);
});

test('the same op_id from another account is not a duplicate', () => {
  const db = open();
  insert(db, 'operation_keys', KEY);
  insert(db, 'ledger', { ...ADD, account_id: 'acct-2' });
  assert.deepEqual(counters(db).lifetime, [0, 3]);
});

test('a missing counter row refuses the insert and changes nothing', () => {
  const missing = (table) => (db) => { insert(db, 'ledger', ADD); db.exec(`DELETE FROM ${table}`); };
  for (const table of ['account_counters', 'global_counter', 'ledger_high_water']) refused(missing(table), { ...ADD, op_id: 'op-3' }, /COUNTER_MISSING/);
});

test('a counter that would go below zero refuses the insert and changes nothing', () => {
  const add = (db) => insert(db, 'ledger', ADD);
  const both = (db) => { add(db); insert(db, 'ledger', { ...ADD, account_id: 'acct-2' }); };
  refused(both, { ...CORRECTION, units: -4 }, /COUNTER_NEGATIVE/); // lifetime
  refused(add, { ...CORRECTION, ...FEBRUARY, units: -1 }, /COUNTER_NEGATIVE/); // a month with nothing in it
  // Counters that already disagree: the Global check still holds by itself.
  refused((db) => { add(db); db.exec('UPDATE global_counter SET corrected_units = gross_added_units'); }, CORRECTION, /COUNTER_NEGATIVE/);
});

test('a counter too large to store refuses the insert and changes nothing', () => {
  const full = (db) => db.exec("UPDATE account_counters SET lifetime_units = 9223372036854775807 WHERE account_id = 'acct-1'");
  refused(full, ADD, /cannot store REAL/);
});

test('an id at or below the highest ever used is refused and changes nothing', () => {
  const setUp = (db) => { insert(db, 'ledger', ADD); insert(db, 'ledger', { ...ADD, id: 10, op_id: 'op-3' }); };
  for (const id of [4, 0, -5]) refused(setUp, { ...ADD, id, op_id: 'op-4' }, /LEDGER_ID_NOT_INCREASING/);
});

test('OR REPLACE cannot overwrite an accepted row', () => {
  const db = open();
  insert(db, 'ledger', ADD);
  const before = dump(db);
  assert.throws(() => insert(db, 'ledger', { ...ADD, id: 1, op_id: 'op-3', units: 5 }, 'OR REPLACE'), /LEDGER_ID_NOT_INCREASING/);
  assert.deepEqual(dump(db), before);
});

test('ledger rows cannot be updated or deleted', () => {
  const db = open();
  insert(db, 'ledger', ADD);
  const before = dump(db);
  for (const conflict of CONFLICTS) assert.throws(() => db.exec(`UPDATE ${conflict} ledger SET units = 9`), /LEDGER_APPEND_ONLY/);
  const names = Object.keys(ADD).join();
  assert.throws(() => db.exec(`INSERT INTO ledger (id, ${names}) SELECT id, ${names} FROM ledger WHERE 1 ON CONFLICT (id) DO UPDATE SET units = 9`), /LEDGER_APPEND_ONLY/);
  assert.throws(() => db.exec('DELETE FROM ledger'), /LEDGER_APPEND_ONLY/);
  assert.deepEqual(dump(db), before);
});

test('the Salawat type cannot be changed or removed', () => {
  const db = open();
  assert.throws(() => db.exec("UPDATE salawat_type SET code = 'default'"), /SALAWAT_TYPE_FIXED/);
  assert.throws(() => db.exec('DELETE FROM salawat_type'), /SALAWAT_TYPE_FIXED/);
});

test('replacing an account row does not reset its counters', () => {
  const db = open();
  insert(db, 'ledger', ADD);
  insert(db, 'accounts', { id: 'acct-1', zone: 'Europe/London', created_at: 0 }, 'OR REPLACE');
  assert.equal(counters(db).lifetime[0], 3);
});
