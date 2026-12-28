// Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate } from '../../src/db/migrate.mjs';
import { ADD, CORRECTION, KEY, MIGRATIONS, insert, open as openWith } from './lib/database.mjs';

// Tables and constraints only; the triggers of 0002 have their own tests.
const FIRST = MIGRATIONS.slice(0, 1);
const open = () => openWith(FIRST);

const rejects = (table, base, changes, why) => {
  const db = open();
  assert.throws(() => insert(db, table, { ...base, ...changes }), why, JSON.stringify(changes));
  assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0, JSON.stringify(changes));
};

// The column table in the #83 plan: name, type, ! for NOT NULL, and the position in the primary key.
const COLUMNS = {
  accounts: 'id TEXT! pk1, zone TEXT!, created_at INTEGER!',
  timezone_history: 'account_id TEXT! pk1, effective_from INTEGER! pk2, zone TEXT!',
  salawat_type: 'id INTEGER! pk1, code TEXT!',
  ledger: 'id INTEGER pk1, account_id TEXT!, op_id TEXT!, salawat_type_id INTEGER!, kind TEXT!, units INTEGER!, source TEXT!, group_id TEXT, '
    + 'accepted_at INTEGER!, effective_at INTEGER!, occurred_local_date TEXT!, attributed_local_date TEXT!, attributed_month TEXT!, '
    + 'late_attribution INTEGER!, corrected_submission_id INTEGER, reason_code TEXT',
  operation_keys: 'account_id TEXT! pk1, op_id TEXT! pk2, payload_hash TEXT!, submission_id INTEGER!, accepted_at INTEGER!, '
    + 'attributed_local_date TEXT!, attributed_month TEXT!, late_attribution INTEGER!, expires_at INTEGER!',
  account_counters: 'account_id TEXT! pk1, lifetime_units INTEGER!, last_accepted_at INTEGER',
  global_counter: 'id INTEGER! pk1, gross_added_units INTEGER!, corrected_units INTEGER!',
  month_totals: 'attributed_month TEXT! pk1, accepted_units INTEGER!, accepted_rows INTEGER!, live_units INTEGER!, live_rows INTEGER!, '
    + 'gross_units INTEGER!, corrected_units INTEGER!',
  ledger_high_water: 'id INTEGER! pk1, last_id INTEGER!',
};
const FOREIGN_KEYS = {
  timezone_history: ['account_id>accounts'], operation_keys: ['account_id>accounts'], account_counters: ['account_id>accounts'],
  ledger: ['account_id>accounts', 'salawat_type_id>salawat_type'],
};

test('the schema equals the column table, every table is STRICT, and a second run changes nothing', () => {
  const db = open();
  const dump = () => db.prepare('SELECT type, name, sql FROM sqlite_schema ORDER BY name').all();
  const before = dump();
  assert.deepEqual(migrate(db, FIRST), []);
  assert.deepEqual(dump(), before);

  const tables = db.prepare("SELECT name, strict FROM pragma_table_list WHERE schema = 'main' AND name NOT LIKE 'sqlite_%'").all()
    .filter((t) => t.name !== 'schema_migrations');
  assert.deepEqual(tables.map((t) => t.name).sort(), Object.keys(COLUMNS).sort());
  for (const { name, strict } of tables) {
    const columns = db.prepare('SELECT * FROM pragma_table_info(?)').all(name)
      .map((c) => `${c.name} ${c.type}${c.notnull ? '!' : ''}${c.pk ? ` pk${c.pk}` : ''}`).join(', ');
    assert.equal(columns, COLUMNS[name], name);
    assert.equal(strict, 1, name);
    const keys = db.prepare('SELECT * FROM pragma_foreign_key_list(?)').all(name).map((k) => `${k.from}>${k.table}`).sort();
    assert.deepEqual(keys, FOREIGN_KEYS[name] ?? [], name);
  }
});

test('operation_keys: a duplicate key is rejected; two accounts may use the same op_id', () => {
  const db = open();
  insert(db, 'operation_keys', KEY);
  assert.throws(() => insert(db, 'operation_keys', KEY), /UNIQUE/);
  insert(db, 'operation_keys', { ...KEY, account_id: 'acct-2' });
});

test('operation_keys: expiry, month and flags are checked', () => {
  rejects('operation_keys', KEY, { expires_at: 1000 }, /CHECK/);
  rejects('operation_keys', KEY, { attributed_month: '2027-02' }, /CHECK/);
  rejects('operation_keys', KEY, { attributed_local_date: '2027-02-31', attributed_month: '2027-02' }, /CHECK/);
  rejects('operation_keys', KEY, { late_attribution: 2 }, /CHECK/);
  rejects('operation_keys', KEY, { account_id: 'nobody' }, /FOREIGN KEY/);
});

test('ledger: op_id is not unique, so a retry after key expiry can be accepted (#83 Q-1)', () => {
  const db = open();
  insert(db, 'ledger', ADD);
  insert(db, 'ledger', ADD);
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT 1 FROM ledger WHERE account_id = 'a' AND op_id = 'b'").all();
  assert.match(plan[0].detail, /ledger_account_op/);
});

test('ledger: units must be whole numbers with the sign of their kind', () => {
  for (const units of [0, -1]) rejects('ledger', ADD, { units }, /CHECK/);
  for (const units of [0, 1]) rejects('ledger', CORRECTION, { units }, /CHECK/);
  for (const units of [1.5, 'x', null]) rejects('ledger', ADD, { units }, /cannot store|NOT NULL/);
});

test('ledger: kind and reference must agree', () => {
  rejects('ledger', ADD, { corrected_submission_id: 1 }, /CHECK/);
  rejects('ledger', CORRECTION, { corrected_submission_id: null }, /CHECK/);
  rejects('ledger', ADD, { reason_code: 'r' }, /CHECK/);
  rejects('ledger', ADD, { kind: 'OTHER' }, /CHECK/);
  insert(open(), 'ledger', CORRECTION); // The original may already have been folded away (TD-06).
});

test('ledger: dates are real, the month matches its date, and flags and source are limited', () => {
  rejects('ledger', ADD, { attributed_month: '2027-02' }, /CHECK/);
  rejects('ledger', ADD, { attributed_local_date: '2027-1-31', attributed_month: '2027-1-' }, /CHECK/);
  rejects('ledger', ADD, { occurred_local_date: '2027-02-30' }, /CHECK/);
  rejects('ledger', ADD, { late_attribution: 2 }, /CHECK/);
  rejects('ledger', ADD, { source: 'OTHER' }, /CHECK/);
  for (const source of ['TAP', 'MANUAL', 'MIXED']) insert(open(), 'ledger', { ...ADD, source });
});

test('only the platform Salawat type exists and can be referenced', () => {
  const db = open();
  assert.throws(() => insert(db, 'salawat_type', { id: 2, code: 'default' }), /CHECK/);
  assert.throws(() => db.exec("UPDATE salawat_type SET code = 'other'"), /CHECK/);
  rejects('ledger', ADD, { salawat_type_id: 2 }, /FOREIGN KEY/);
  rejects('ledger', ADD, { account_id: 'nobody' }, /FOREIGN KEY/);
});

test('counters cannot go below zero, except live counts', () => {
  const db = open();
  insert(db, 'account_counters', { account_id: 'acct-1' });
  assert.throws(() => db.exec('UPDATE account_counters SET lifetime_units = -1'), /CHECK/);
  assert.throws(() => db.exec('UPDATE global_counter SET gross_added_units = -1, corrected_units = -1'), /CHECK/);
  assert.throws(() => db.exec('UPDATE global_counter SET corrected_units = -1'), /CHECK/);
  assert.throws(() => db.exec('UPDATE global_counter SET corrected_units = 1'), /CHECK/);
  assert.throws(() => db.exec('UPDATE ledger_high_water SET last_id = -1'), /CHECK/);
  insert(db, 'month_totals', { attributed_month: '2027-01' });
  for (const column of ['accepted_units', 'accepted_rows', 'gross_units', 'corrected_units']) {
    assert.throws(() => db.exec(`UPDATE month_totals SET ${column} = -1`), /CHECK/, column);
  }
  db.exec('UPDATE month_totals SET live_units = -1, live_rows = -1');
});

test('the single Global and high-water rows exist and cannot be joined by a second', () => {
  const db = open();
  assert.deepEqual({ ...db.prepare('SELECT * FROM global_counter').get() }, { id: 1, gross_added_units: 0, corrected_units: 0 });
  assert.deepEqual({ ...db.prepare('SELECT * FROM ledger_high_water').get() }, { id: 1, last_id: 0 });
  assert.throws(() => insert(db, 'global_counter', { id: 2 }), /CHECK/);
  assert.throws(() => insert(db, 'ledger_high_water', { id: 2, last_id: 0 }), /CHECK/);
});

test('a row with a group and one without are one ledger row and one Global unit each', () => {
  const db = open();
  insert(db, 'ledger', { ...ADD, units: 1 });
  insert(db, 'ledger', { ...ADD, op_id: 'op-3', units: 1, group_id: 'group-1' });
  assert.deepEqual({ ...db.prepare('SELECT count(*) AS n, sum(units) AS units FROM ledger').get() }, { n: 2, units: 2 });
  assert.doesNotMatch(COLUMNS.global_counter, /group/);
});

test('ledger ids are not reused after the table is emptied (test-only delete)', () => {
  const db = open();
  insert(db, 'ledger', ADD);
  const last = insert(db, 'ledger', ADD).lastInsertRowid;
  db.exec('DELETE FROM ledger');
  assert.ok(insert(db, 'ledger', ADD).lastInsertRowid > last);
});
