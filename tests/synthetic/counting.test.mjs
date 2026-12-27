// Synthetic integrity suite, part 1: counting, retries, devices, offline, corrections, attribution.
// Synthetic data only. Provisional against issue #25 revision 8 (a design task, not complete). Serial model: real concurrency is NOT TESTED.
import assert from 'node:assert/strict';
import test from 'node:test';
import { check, compareWithOracle } from './lib/invariants.mjs';
import { setup } from './lib/harness.mjs';

const clean = ({ ledger, oracle }) => {
  const snap = ledger.snapshot();
  assert.deepEqual(check(snap), []);
  assert.deepEqual(compareWithOracle(snap, oracle), []);
};
const sub = (env, accountId, opId, units, extra = {}) => env.oracle.record(accountId, env.ledger.submit({ accountId, opId, units, ...extra }), units, extra.groupId);

test('inv 1, 8: a duplicate submission is counted exactly once and returns the original answer', () => {
  const env = setup();
  const first = sub(env, 'acc-a', 'op-1', 5);
  const again = sub(env, 'acc-a', 'op-1', 5);
  assert.equal(first.submissionId, again.submissionId);
  assert.equal(again.replay, true);
  assert.equal(env.ledger.internalTotal(), 5);
  assert.equal(env.ledger.snapshot().accounts['acc-a'].lifetime, 5);
  clean(env);
});

test('inv 8: reusing an op id with a different payload is a conflict and changes nothing', () => {
  const env = setup();
  sub(env, 'acc-a', 'op-1', 5);
  const bad = env.ledger.submit({ accountId: 'acc-a', opId: 'op-1', units: 6 });
  assert.deepEqual([bad.ok, bad.code], [false, 'OP_CONFLICT']);
  assert.equal(env.ledger.internalTotal(), 5);
  clean(env);
});

test('inv 1: two accounts may use the same op id independently', () => {
  const env = setup();
  sub(env, 'acc-a', 'op-1', 2); sub(env, 'acc-b', 'op-1', 3);
  assert.equal(env.ledger.internalTotal(), 5);
  clean(env);
});

test('inv 1, 8: many interleaved copies of the same ops (concurrent submissions, serial store) count once each', () => {
  const env = setup();
  const ops = Array.from({ length: 20 }, (_, i) => ({ accountId: i % 2 ? 'acc-a' : 'acc-b', opId: `op-${i}`, units: i + 1 }));
  const order = [...ops, ...ops, ...ops].sort((x, y) => (x.opId + x.accountId).length * 7919 % 13 - (y.opId + y.accountId).length * 7919 % 13);
  for (const o of order) sub(env, o.accountId, o.opId, o.units);
  assert.equal(env.ledger.internalTotal(), ops.reduce((a, o) => a + o.units, 0));
  clean(env);
});

test('multiple devices: the same queued op sent from two devices counts once; distinct ops both count', () => {
  const env = setup();
  const deviceOne = { accountId: 'acc-a', opId: 'op-offline-1', units: 7, claimedAgeMs: 3_600_000 };
  const deviceTwo = { ...deviceOne, claimedAgeMs: 3_600_000 }; // a copy of the same queue entry (e.g. restored browser profile)
  sub(env, deviceOne.accountId, deviceOne.opId, 7, deviceOne);
  sub(env, deviceTwo.accountId, deviceTwo.opId, 7, deviceTwo);
  sub(env, 'acc-a', 'op-device-two-own', 4);
  assert.equal(env.ledger.snapshot().accounts['acc-a'].lifetime, 11);
  clean(env);
});

test('offline retry: lost response, retry after the maximum age still returns the original acceptance', () => {
  const env = setup();
  const first = sub(env, 'acc-a', 'op-1', 5, { claimedAgeMs: 1000 });
  env.clock.advance(env.ledger.p.MAX_OP_AGE_MS * 3);
  const retry = env.ledger.submit({ accountId: 'acc-a', opId: 'op-1', units: 5, claimedAgeMs: 1000 });
  assert.equal(retry.submissionId, first.submissionId);
  assert.equal(env.ledger.internalTotal(), 5);
  clean(env);
});

test('expired operations are rejected permanently and leave no trace; boundaries are inclusive', () => {
  const env = setup(); const { MAX_OP_AGE_MS: max, CLOCK_SKEW_MS: skew } = env.ledger.p;
  const before = JSON.stringify(env.ledger.snapshot());
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'x1', units: 1, claimedAgeMs: max + 1 }).code, 'OP_TOO_OLD');
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'x2', units: 1, claimedAgeMs: -skew - 1 }).code, 'OP_INVALID_TIME');
  assert.equal(JSON.stringify(env.ledger.snapshot()), before);
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'x3', units: 1, claimedAgeMs: max }).ok, true);
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'x4', units: 1, claimedAgeMs: -skew }).ok, true);
});

test('invalid units are rejected without changing any total', () => {
  const env = setup();
  for (const units of [0, -1, 1.5, NaN, env.ledger.p.MAX_UNITS_PER_OP + 1]) assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: `u${units}`, units }).code, 'OP_INVALID');
  assert.equal(env.ledger.internalTotal(), 0);
});

test('inv 2, 3: a group-attributed submission increments personal, group and Global once each', () => {
  const env = setup(); env.ledger.createGroup('grp-1', 'acc-a');
  sub(env, 'acc-a', 'op-1', 9, { groupId: 'grp-1' });
  const s = env.ledger.snapshot();
  assert.equal(s.accounts['acc-a'].lifetime, 9);
  assert.equal(s.groups['grp-1'].total, 9);
  assert.equal(env.ledger.internalTotal(), 9);
  clean(env);
});

test('inv 3: a personal submission does not increment any group total, even for a group member', () => {
  const env = setup(); env.ledger.createGroup('grp-1', 'acc-a'); env.ledger.createGroup('grp-2', 'acc-a');
  sub(env, 'acc-a', 'op-1', 4);
  const s = env.ledger.snapshot();
  assert.deepEqual([s.groups['grp-1'].total, s.groups['grp-2'].total], [0, 0]);
  assert.equal(env.ledger.internalTotal(), 4);
  clean(env);
});

test('attribution: multiple groups, one group per submission, membership required, history survives leaving', () => {
  const env = setup(); env.ledger.createGroup('grp-1', 'acc-a'); env.ledger.createGroup('grp-2', 'acc-a'); env.ledger.join('grp-1', 'acc-b');
  sub(env, 'acc-a', 'op-1', 2, { groupId: 'grp-1' }); sub(env, 'acc-a', 'op-2', 3, { groupId: 'grp-2' });
  assert.equal(env.ledger.submit({ accountId: 'acc-b', opId: 'op-3', units: 1, groupId: 'grp-2' }).code, 'GROUP_MEMBERSHIP_INVALID');
  sub(env, 'acc-b', 'op-4', 5, { groupId: 'grp-1' });
  env.ledger.leave('grp-1', 'acc-b');
  assert.equal(env.ledger.submit({ accountId: 'acc-b', opId: 'op-5', units: 1, groupId: 'grp-1' }).code, 'GROUP_MEMBERSHIP_INVALID');
  const s = env.ledger.snapshot();
  assert.deepEqual([s.groups['grp-1'].total, s.groups['grp-2'].total, s.accounts['acc-b'].lifetime], [7, 3, 5]);
  assert.equal(env.ledger.internalTotal(), 10);
  clean(env);
});

test('inv 4: a correction is a compensating entry; the original is kept and totals follow', () => {
  const env = setup(); env.ledger.createGroup('grp-1', 'acc-a');
  const r = sub(env, 'acc-a', 'op-1', 10, { groupId: 'grp-1' });
  env.oracle.record('acc-a', env.ledger.correct({ accountId: 'acc-a', opId: 'fix-1', submissionId: r.submissionId, units: 4 }), -4, 'grp-1');
  const s = env.ledger.snapshot();
  assert.equal(s.ledger.length, 2, 'original row preserved, correction row added');
  assert.equal(s.ledger[0].units, 10);
  assert.deepEqual([s.accounts['acc-a'].lifetime, s.groups['grp-1'].total, env.ledger.internalTotal()], [6, 6, 6]);
  assert.equal(s.global.gross, 10, 'gross never decreases');
  clean(env);
});

test('inv 4: corrections cannot exceed the original, cannot target someone else\'s submission, and replay safely', () => {
  const env = setup();
  const r = sub(env, 'acc-a', 'op-1', 5);
  assert.equal(env.ledger.correct({ accountId: 'acc-a', opId: 'f1', submissionId: r.submissionId, units: 3 }).ok, true);
  assert.equal(env.ledger.correct({ accountId: 'acc-a', opId: 'f1', submissionId: r.submissionId, units: 3 }).replay, true);
  assert.equal(env.ledger.correct({ accountId: 'acc-a', opId: 'f2', submissionId: r.submissionId, units: 3 }).code, 'CORRECTION_EXCEEDS_REMAINING');
  assert.equal(env.ledger.correct({ accountId: 'acc-b', opId: 'f3', submissionId: r.submissionId, units: 1 }).code, 'CORRECTION_TARGET_INVALID');
  assert.equal(env.ledger.internalTotal(), 2);
  assert.deepEqual(check(env.ledger.snapshot()), []);
});
