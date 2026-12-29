// The rules for a CORRECTION row (0004). Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ADD, CONFLICTS, CORRECTION, dump, group, insert, open } from './lib/database.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LATE = { occurred_local_date: '2027-01-31', attributed_local_date: '2027-02-01', attributed_month: '2027-02', late_attribution: 1 };
const add = (n, change = {}) => ({ ...ADD, op_id: `add-${n}`, units: 5, public_id: id(n), ...change });
const correct = (n, change = {}) => ({ ...CORRECTION, op_id: `fix-${n}`, public_id: id(n), ...change });
const ledgerAnd = (...rows) => (db) => {
  if (rows.some((row) => row.group_id)) group(db, 'g-1');
  for (const row of rows) insert(db, 'ledger', row);
};

/** The insert is refused for the given reason and changes nothing, with every conflict clause. */
function refused(setUp, row, reason) {
  for (const conflict of CONFLICTS) {
    const db = open();
    setUp(db);
    const before = dump(db);
    assert.throws(() => insert(db, 'ledger', row, conflict), reason, conflict);
    assert.deepEqual(dump(db), before, conflict);
  }
}

test('corrections take units off their own original until nothing is left', () => {
  const db = open();
  ledgerAnd(add(1), add(2, { group_id: 'g-1', source: 'MANUAL', ...LATE }), correct(3, { units: -2 }), correct(4, { units: -3 }),
    correct(5, { units: -5, corrected_submission_id: 2, group_id: 'g-1', source: 'MANUAL', ...LATE }))(db);
  assert.deepEqual(dump(db).account_counters.map((r) => r.lifetime_units), [0, 0]);
  assert.deepEqual(dump(db).month_totals.map((r) => [r.attributed_month, r.accepted_units]), [['2027-01', 0], ['2027-02', 0]]);
});

test('a correction of more than is left is refused, although the account has more', () => {
  refused(ledgerAnd(add(1), add(2)), correct(3, { units: -6 }), /CORRECTION_TOO_LARGE/);
  refused(ledgerAnd(add(1), add(2), correct(3, { units: -3 })), correct(4, { units: -3 }), /CORRECTION_TOO_LARGE/);
  refused(ledgerAnd(add(1), add(2), correct(3, { units: -5 })), correct(4), /CORRECTION_TOO_LARGE/);
});

test('a correction needs an original submission of the same account', () => {
  const setUp = ledgerAnd(add(1), add(2, { account_id: 'acct-2' }), correct(3));
  for (const change of [{ corrected_submission_id: 9 }, { corrected_submission_id: 2 }, { corrected_submission_id: 3 }, { account_id: 'acct-2' }]) {
    refused(setUp, correct(4, change), /CORRECTION_ORIGINAL/);
  }
});

test('a correction keeps the date, month, late flag, times, source and group of its original', () => {
  const day = { attributed_local_date: '2027-01-30' };
  for (const change of [day, { attributed_local_date: '2027-02-01', attributed_month: '2027-02' }, { late_attribution: 1 }, { occurred_local_date: '2027-01-30' }, { effective_at: 901 }, { source: 'MANUAL' }, { group_id: 'g-1' }]) {
    refused(ledgerAnd(add(1), add(2, change)), correct(3, change), /CORRECTION_ORIGINAL/);
  }
  refused(ledgerAnd(add(1, { group_id: 'g-1' })), correct(3, { group_id: null }), /CORRECTION_ORIGINAL/);
});

test('the same correction is stored once, however late it is repeated (C-1)', () => {
  const setUp = ledgerAnd(add(1), add(2), correct(3));
  for (const change of [{}, { corrected_submission_id: 2 }, { units: -9 }]) refused(setUp, correct(4, { op_id: 'fix-3', accepted_at: 9e12, ...change }), /CORRECTION_REPEATED/);
});

test('another account may use the same op_id, and so may a submission before or after', () => {
  const db = open();
  ledgerAnd(add(1), add(2, { account_id: 'acct-2' }), correct(3), correct(4, { op_id: 'fix-3', account_id: 'acct-2', corrected_submission_id: 2 }),
    correct(5, { op_id: 'add-1' }), add(6, { op_id: 'fix-3' }))(db);
  assert.deepEqual(dump(db).account_counters.map((r) => r.lifetime_units), [8, 4]);
});

test('the sum of what is left uses an index', () => {
  const plan = open().prepare('EXPLAIN QUERY PLAN SELECT sum(units) FROM ledger WHERE id = 1 OR corrected_submission_id = 1').all().map((r) => r.detail).join();
  assert.match(plan, /ledger_corrected/);
  assert.doesNotMatch(plan, /SCAN/);
});
