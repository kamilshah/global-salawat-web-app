// What the database itself guarantees when a group is deleted (#134): a count leaves its group only by moving its units, and nothing
// else in a stored row ever changes. Local SQLite here; `npm run test:d1` runs it on D1's engine. Synthetic data only.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { migrate } from '../../src/db/migrate.mjs';
import { ADD, CONFLICTS, CORRECTION, JOURNAL_MIGRATIONS, dump, group, insert, open as openAll } from './lib/database.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CLOSING = (g) => `UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE id = '${g}'`;
const STORED = (g) => `UPDATE groups SET entry_stored = 1 WHERE id = '${g}'`;
const OUT = 'UPDATE ledger SET group_id = NULL WHERE id = 1';
const GONE = (g) => `DELETE FROM group_counters WHERE group_id = '${g}'; DELETE FROM groups WHERE id = '${g}'`;
const FEBRUARY = { occurred_local_date: '2027-02-01', attributed_local_date: '2027-02-01', attributed_month: '2027-02' };

/** g-1 has 5 with 2 taken off, and 7 of somebody else; g-2 has 4; 9 are for no group. */
function open() {
  const db = openAll();
  for (const g of ['g-1', 'g-2']) group(db, g);
  const store = (n, row) => insert(db, 'ledger', { op_id: `op-${n}`, public_id: id(n), ...row });
  store(1, { ...ADD, op_id: 'op-1', units: 5, group_id: 'g-1' });
  store(2, { ...CORRECTION, op_id: 'op-2', units: -2, group_id: 'g-1' });
  store(3, { ...ADD, ...FEBRUARY, op_id: 'op-3', account_id: 'acct-2', units: 7, group_id: 'g-1' });
  store(4, { ...ADD, op_id: 'op-4', units: 4, group_id: 'g-2' });
  store(5, { ...ADD, op_id: 'op-5', units: 9 });
  return db;
}
const rows = (db, sql) => db.prepare(sql).all().map((r) => ({ ...r }));
const all = (db) => ({ ...dump(db), ...Object.fromEntries(['groups', 'group_members', 'group_counters', 'deleted_group_markers'].map((t) => [t, rows(db, `SELECT * FROM ${t}`)])) });
function refused(db, sql, why) {
  const before = all(db);
  db.exec('SAVEPOINT s');
  assert.throws(() => db.exec(sql), why, sql);
  if (db.isTransaction) db.exec('ROLLBACK TO s; RELEASE s');
  assert.deepEqual(all(db), before, sql);
}
const counter = (db, g = 'g-1') => { const [r] = rows(db, `SELECT * FROM group_counters WHERE group_id = '${g}'`); return [r.total_units, r.folded_units]; };

test('a count leaves its group only while that group is being deleted and the journal has it', () => {
  const db = open();
  refused(db, OUT, /LEDGER_APPEND_ONLY/);
  db.exec(CLOSING('g-1'));
  refused(db, OUT, /LEDGER_APPEND_ONLY/);
  db.exec(STORED('g-1'));
  refused(db, 'UPDATE ledger SET group_id = NULL WHERE id = 4', /LEDGER_APPEND_ONLY/); // of another group
  refused(db, 'UPDATE ledger SET group_id = NULL', /LEDGER_APPEND_ONLY/); // one of them is
  refused(db, 'DELETE FROM ledger WHERE id = 1', /LEDGER_APPEND_ONLY/);
  db.exec(OUT);
  assert.deepEqual(rows(db, 'SELECT id, group_id FROM ledger').map((r) => r.group_id), [null, 'g-1', 'g-1', 'g-2', null]);
});

test('nothing else in a stored row ever changes, also not together with it', () => {
  const db = open();
  db.exec(CLOSING('g-1'));
  db.exec(STORED('g-1'));
  const columns = rows(db, "SELECT name, type FROM pragma_table_info('ledger')").filter((c) => c.name !== 'group_id');
  assert.equal(columns.length, 16);
  for (const { name, type } of columns) {
    const other = { INTEGER: `coalesce(${name}, 0) + 1`, TEXT: `coalesce(${name}, '') || 'x'` }[type];
    for (const set of [`${name} = ${other}`, `group_id = NULL, ${name} = ${other}`]) for (const or of CONFLICTS) refused(db, `UPDATE ${or} ledger SET ${set} WHERE id = 1`, /LEDGER_APPEND_ONLY/);
    if (type === 'TEXT') refused(db, `UPDATE ledger SET group_id = NULL, ${name} = CASE WHEN ${name} IS NULL THEN 'x' END WHERE id = 1`, /LEDGER_APPEND_ONLY/);
  }
  for (const to of ["'g-2'", "'g-1'", "''"]) for (const row of [1, 5]) refused(db, `UPDATE ledger SET group_id = ${to} WHERE id = ${row}`, /LEDGER_APPEND_ONLY/);
  refused(db, 'UPDATE ledger SET group_id = NULL WHERE id = 5', /LEDGER_APPEND_ONLY/); // it is in none
});

test('each count that leaves moves its units inside the group, and no total changes', () => {
  const db = open();
  const before = dump(db);
  db.exec(CLOSING('g-1'));
  db.exec(STORED('g-1'));
  const seen = [1, 2, 3].map((row) => { db.exec(`UPDATE ledger SET group_id = NULL WHERE id = ${row}`); return counter(db); });
  assert.deepEqual([seen, counter(db, 'g-2')], [[[10, 5], [10, 3], [10, 10]], [4, 0]]);
  const { ledger, ...totals } = dump(db);
  const { ledger: was, ...then } = before;
  assert.deepEqual([totals, ledger], [then, was.map((r) => ({ ...r, group_id: r.group_id === 'g-1' ? null : r.group_id }))]);
});

test('a count can’t leave a group whose counter is missing', () => {
  const db = open();
  db.exec(`${CLOSING('g-1')}; ${STORED('g-1')}; DELETE FROM group_counters WHERE group_id = 'g-1'`);
  refused(db, OUT, /GROUP_COUNTER_MISSING/);
});

test('a group goes only once the journal has it and no count is left; then one marker stays, and it never comes back', () => {
  const db = open();
  refused(db, GONE('g-1'), /GROUP_NOT_READY/);
  db.exec(CLOSING('g-1'));
  refused(db, GONE('g-1'), /GROUP_NOT_READY/);
  db.exec(STORED('g-1'));
  refused(db, GONE('g-1'), /GROUP_NOT_READY/);
  db.exec("UPDATE ledger SET group_id = NULL WHERE group_id = 'g-1'");
  db.exec(GONE('g-1'));
  assert.deepEqual([rows(db, 'SELECT * FROM deleted_group_markers'), rows(db, 'SELECT id FROM groups')], [[{ id: 'g-1', deletion_month: '2027-02' }], [{ id: 'g-2' }]]);
  for (const or of CONFLICTS) refused(db, `INSERT ${or} INTO groups (id, name, created_day) VALUES ('g-1', 'Test group', '2027-01-01')`, /GROUP_DELETED/);
});

test('a group without a count still has to be in the journal', () => {
  const db = openAll();
  group(db, 'g-3');
  db.exec(CLOSING('g-3'));
  refused(db, GONE('g-3'), /GROUP_NOT_READY/);
  db.exec(STORED('g-3'));
  db.exec(GONE('g-3'));
});

test('while a group is being deleted, a person can still take off what they counted, once', () => {
  const db = open();
  db.exec(`${CLOSING('g-1')}; ${STORED('g-1')}; ${OUT}`);
  const fix = (n, more) => insert(db, 'ledger', { ...CORRECTION, op_id: `op-${n}`, public_id: id(n), units: -1, ...more });
  assert.throws(() => fix(6, { group_id: 'g-1' }), /CORRECTION_ORIGINAL/); // read just before the count left the group
  fix(6);
  assert.throws(() => fix(7, { units: -3 }), /CORRECTION_TOO_LARGE/); // the one that is still in the group is seen
  assert.deepEqual([counter(db), dump(db).account_counters[0].lifetime_units], [[10, 5], 15]);
});

test('the journal holds a group’s id and a month, once, and only grows', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, JOURNAL_MIGRATIONS);
  const entry = { group_id: 'g-1', deletion_month: '2027-02' };
  insert(db, 'group_deletion_entries', entry);
  assert.throws(() => insert(db, 'group_deletion_entries', entry), /UNIQUE/);
  assert.throws(() => insert(db, 'group_deletion_entries', { group_id: 'g-2', deletion_month: '2027-02-03' }), /CHECK/);
  insert(db, 'group_deletion_entries', entry, 'OR IGNORE');
  for (const sql of ["UPDATE group_deletion_entries SET deletion_month = '2027-03'", 'DELETE FROM group_deletion_entries', "INSERT OR REPLACE INTO group_deletion_entries VALUES ('g-1', '2027-03')"]) assert.throws(() => db.exec(sql), /JOURNAL_APPEND_ONLY/, sql);
  assert.deepEqual(rows(db, 'SELECT * FROM group_deletion_entries'), [entry]);
});
