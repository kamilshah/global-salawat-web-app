// What the database itself guarantees for counts without an account (#202, ADR-003). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFLICTS, insert } from '../db/lib/database.mjs';
import { NOW, service } from './lib/service.mjs';

const ROW = { code: 'a'.repeat(64), units: 3, month: '2027-01', period: 1, undone: 0, expires_at: NOW };
const stays = (s, work, why) => { const before = s.everything(); assert.throws(work, why); assert.equal(s.everything(), before); };

test('a code is stored once, by whatever way it is put in', () => {
  const s = service();
  insert(s.sqlite, 'additions', ROW);
  for (const conflict of CONFLICTS) stays(s, () => insert(s.sqlite, 'additions', { ...ROW, units: 4 }, conflict), /ADDITION_KNOWN/);
  assert.deepEqual(s.wrong(), []);
});

test('the order of the additions is not kept, and the ceiling is worked out from the index alone', () => {
  const { sqlite } = service();
  assert.throws(() => sqlite.prepare('SELECT rowid FROM additions'), /no such column/);
  const plan = sqlite.prepare('EXPLAIN QUERY PLAN SELECT coalesce(sum(units), 0) FROM additions WHERE expires_at > 1').all();
  assert.match(plan.map((p) => p.detail).join(), /SEARCH additions USING COVERING INDEX/);
});

test('only what makes sense can be stored', () => {
  const s = service();
  for (const change of [{ code: 'a'.repeat(63) }, { code: 'A'.repeat(64) }, { units: 0 }, { month: '2027-13' }, { month: '2027-01-01' }, { period: 0 }, { undone: 2 }]) stays(s, () => insert(s.sqlite, 'additions', { ...ROW, ...change }), /CHECK/);
  stays(s, () => insert(s.sqlite, 'additions', { ...ROW, undone: 1 }), /ADDITION_FIXED/);
});

test('of a stored one only this can change: it is taken back, once', () => {
  const s = service();
  insert(s.sqlite, 'additions', ROW);
  for (const change of ['units = 4', "month = '2027-02'", 'expires_at = 5', `code = '${'b'.repeat(64)}'`, 'undone = 0', 'undone = 1, units = 4', "undone = 1, month = '2027-02'", 'undone = 1, expires_at = 5', 'undone = 1, period = 2', `undone = 1, code = '${'b'.repeat(64)}'`]) stays(s, () => s.sqlite.exec(`UPDATE additions SET ${change}`), /ADDITION_FIXED/);
  s.sqlite.exec('UPDATE additions SET undone = 1');
  for (const change of ['undone = 1', 'undone = 0']) stays(s, () => s.sqlite.exec(`UPDATE additions SET ${change}`), /ADDITION_FIXED/);
  assert.deepEqual([s.totals(), s.wrong()], [[3, 3, 0], []]);
});

test('without one of its counters nothing is stored', () => {
  for (const table of ['global_counter', 'addition_cohort']) {
    const s = service();
    s.sqlite.exec(`DELETE FROM ${table}`);
    assert.throws(() => insert(s.sqlite, 'additions', ROW), /COUNTER_MISSING/);
    assert.deepEqual(s.rows(), []);
  }
  for (const table of ['global_counter', 'month_totals', 'period_cohort', 'addition_cohort']) {
    const s = service();
    insert(s.sqlite, 'additions', ROW);
    s.sqlite.exec(`DELETE FROM ${table}`);
    stays(s, () => s.sqlite.exec('UPDATE additions SET undone = 1'), /COUNTER_MISSING/);
  }
});

test('there is one number of separate additions, and it is not below 0', () => {
  const s = service();
  assert.throws(() => insert(s.sqlite, 'addition_cohort', { id: 2, n: 0 }), /CHECK/);
  assert.throws(() => s.sqlite.exec('UPDATE addition_cohort SET n = -1'), /CHECK/);
});
