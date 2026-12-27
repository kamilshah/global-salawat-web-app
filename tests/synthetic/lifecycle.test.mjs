// Synthetic integrity suite, part 2: month aggregation, interruption, deletion, inactivity, publication,
// reconciliation and recovery. Synthetic data only. Provisional against issue #25 revision 8 (a design task, not complete).
import assert from 'node:assert/strict';
import test from 'node:test';
import { addCalendarMonths, closeEligibleAt, localDate } from './lib/ledger.mjs';
import { check, compareWithOracle, publicLeaks } from './lib/invariants.mjs';
import { setup, T0 } from './lib/harness.mjs';

const JAN_ELIGIBLE = (env) => closeEligibleAt('2027-01', env.ledger.p.MONTH_GRACE_MS);
const clean = ({ ledger, oracle }) => { const s = ledger.snapshot(); assert.deepEqual(check(s), []); assert.deepEqual(compareWithOracle(s, oracle), []); };
const sub = (env, accountId, opId, units, extra = {}) => env.oracle.record(accountId, env.ledger.submit({ accountId, opId, units, ...extra }), units, extra.groupId);
const fill = (env, n = 8) => { env.ledger.createGroup('grp-1', 'acc-a'); env.ledger.join('grp-1', 'acc-b'); for (let i = 0; i < n; i++) sub(env, i % 2 ? 'acc-b' : 'acc-a', `op-${i}`, i + 1, i % 3 ? { groupId: 'grp-1' } : {}); };

test('month closure instants: UTC+14 ends first, UTC-12 ends last (design example E1-E3 in #25)', () => {
  const end = (tz) => [...Array(72 * 4)].map((_, i) => Date.UTC(2027, 0, 30, 0, 0) + i * 15 * 6e4).find((t) => localDate(t, tz) >= '2027-02-01');
  assert.equal(new Date(end('Pacific/Kiritimati')).toISOString(), '2027-01-31T10:00:00.000Z');
  assert.equal(new Date(end('UTC')).toISOString(), '2027-02-01T00:00:00.000Z');
  assert.equal(new Date(end('Etc/GMT+12')).toISOString(), '2027-02-01T12:00:00.000Z');
  assert.equal(closeEligibleAt('2027-01', 6 * 36e5), Date.UTC(2027, 1, 1, 18));
});

test('inv 5: aggregation preserves every accepted contribution (counters, per-account, per-group, Global)', () => {
  const env = setup(); fill(env);
  const before = env.ledger.snapshot(); const total = env.ledger.internalTotal();
  assert.equal(env.ledger.planMonth('2027-01').code, 'MONTH_NOT_ELIGIBLE');
  env.clock.set(JAN_ELIGIBLE(env));
  assert.equal(env.ledger.foldMonth('2027-01').closed, true);
  const after = env.ledger.snapshot();
  assert.equal(after.ledger.length, 0, 'detail deleted only after verification');
  assert.equal(env.ledger.internalTotal(), total);
  assert.deepEqual(Object.values(after.accounts).map((a) => a.lifetime), Object.values(before.accounts).map((a) => a.lifetime));
  assert.equal(after.months['2027-01'].aggregate, total);
  assert.equal(after.months['2027-01'].state, 'CLOSED');
  clean(env);
});

test('inv 5: a repeated fold is a no-op and cannot double count', () => {
  const env = setup(); fill(env); env.clock.set(JAN_ELIGIBLE(env));
  env.ledger.foldMonth('2027-01'); const once = JSON.stringify(env.ledger.snapshot());
  assert.equal(env.ledger.foldMonth('2027-01').ok, false);
  assert.equal(env.ledger.foldChunk('2027-01').ok, false);
  assert.equal(JSON.stringify(env.ledger.snapshot()), once);
});

test('interrupted aggregation: a crash at any chunk boundary loses and duplicates nothing after resume', () => {
  for (let crashChunk = 1; crashChunk <= 4; crashChunk++) {
    const env = setup(); fill(env, 9); env.clock.set(JAN_ELIGIBLE(env));
    const total = env.ledger.internalTotal();
    env.ledger.crashAt = { point: 'fold-before-delete', nth: crashChunk };
    assert.equal(env.ledger.foldMonth('2027-01').closed, true, `crash in chunk ${crashChunk}`);
    assert.equal(env.ledger.internalTotal(), total);
    assert.deepEqual(check(env.ledger.snapshot()), []);
    assert.equal(env.ledger.snapshot().months['2027-01'].aggregate, total);
  }
});

test('after closure: late arrivals are attributed to the open month, never into closed history; corrections are refused', () => {
  const env = setup({ tz: 'Etc/GMT+12' }); // UTC-12, the latest month end
  const r = sub(env, 'acc-a', 'old', 5);
  env.clock.set(JAN_ELIGIBLE(env)); env.ledger.foldMonth('2027-01');
  const aggregateBefore = env.ledger.snapshot().months['2027-01'].aggregate;
  const late = sub(env, 'acc-a', 'late', 3, { claimedAgeMs: 3 * 864e5 }); // performed in January, arrives after closure
  assert.equal(late.lateAttribution, true); assert.equal(late.month, '2027-02');
  assert.equal(env.ledger.correct({ accountId: 'acc-a', opId: 'f', submissionId: r.submissionId, units: 1 }).code, 'CORRECTION_TARGET_INVALID', 'detail is gone');
  const s = env.ledger.snapshot();
  assert.equal(s.months['2027-01'].aggregate, aggregateBefore, 'historical aggregate unchanged');
  assert.equal(env.ledger.internalTotal(), 8);
  clean(env);
});

test('inv 4: correcting a submission whose month is closing is refused and leaves totals untouched', () => {
  const env = setup(); const r = sub(env, 'acc-a', 'op-1', 5); sub(env, 'acc-a', 'op-2', 5);
  env.clock.set(JAN_ELIGIBLE(env)); env.ledger.planMonth('2027-01');
  assert.equal(env.ledger.correct({ accountId: 'acc-a', opId: 'f', submissionId: r.submissionId, units: 1 }).code, 'MONTH_CLOSED');
  assert.equal(env.ledger.internalTotal(), 10); clean(env);
});

test('inv 6, 5: account deletion never reduces Global, removes the account, and later ops are refused', () => {
  const env = setup(); fill(env); const total = env.ledger.internalTotal();
  assert.equal(env.ledger.deleteAccount('acc-a').ok, true);
  const s = env.ledger.snapshot();
  assert.equal(s.accounts['acc-a'], undefined);
  assert.equal(s.ledger.some((r) => r.accountId === 'acc-a'), false);
  assert.equal(JSON.stringify(s).includes('acc-a|'), false, 'no operation keys left for the deleted account');
  assert.equal(env.ledger.internalTotal(), total);
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'after', units: 1 }).code, 'ACCOUNT_DELETED');
  assert.equal(s.groups['grp-1'].members.includes('acc-a'), false);
  assert.ok(s.months['2027-01'].pool > 0, 'contributions kept as an unattributed pool');
  assert.deepEqual(check(s), []);
});

test('inv 6: I1 holds after every deletion chunk, and a crash mid-deletion resumes without loss', () => {
  const env = setup(); fill(env, 10); const total = env.ledger.internalTotal();
  env.ledger.deleteAccountBegin('acc-a');
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'x', units: 1 }).code, 'ACCOUNT_DELETING');
  env.ledger.crashAt = { point: 'account-chunk-after', nth: 2 };
  for (let i = 0; i < 10; i++) {
    try { const c = env.ledger.deleteAccountChunk('acc-a'); assert.deepEqual(check(env.ledger.snapshot()), []); if (c.remaining === 0) break; } catch (e) { assert.match(e.message, /^CRASH@/); assert.deepEqual(check(env.ledger.snapshot()), []); }
  }
  env.ledger.deleteAccountFinish('acc-a');
  assert.equal(env.ledger.internalTotal(), total); assert.deepEqual(check(env.ledger.snapshot()), []);
});

test('inv 5, 6: deleting an account in the middle of a month fold counts every row exactly once', () => {
  const env = setup(); fill(env, 10); const total = env.ledger.internalTotal();
  env.clock.set(JAN_ELIGIBLE(env));
  env.ledger.planMonth('2027-01'); env.ledger.foldChunk('2027-01');
  assert.equal(env.ledger.deleteAccount('acc-b').ok, true);
  for (let i = 0; i < 20; i++) { const r = env.ledger.foldChunk('2027-01'); if (r.done) break; }
  assert.equal(env.ledger.verifyMonth('2027-01').closed, true);
  assert.equal(env.ledger.internalTotal(), total); assert.deepEqual(check(env.ledger.snapshot()), []);
});

test('inv 7: group deletion never reduces Global and leaves members and their totals untouched', () => {
  const env = setup(); fill(env); const total = env.ledger.internalTotal();
  const lifetimes = Object.values(env.ledger.snapshot().accounts).map((a) => a.lifetime);
  assert.equal(env.ledger.deleteGroup('grp-1').ok, true);
  const s = env.ledger.snapshot();
  assert.equal(s.groups['grp-1'], undefined); assert.equal(s.ledger.some((r) => r.groupId === 'grp-1'), false);
  assert.equal(env.ledger.internalTotal(), total);
  assert.deepEqual(Object.values(s.accounts).map((a) => a.lifetime), lifetimes);
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'g', units: 1, groupId: 'grp-1' }).code, 'GROUP_MEMBERSHIP_INVALID');
  assert.deepEqual(check(s), []);
});

test('inactivity: warning at 5 months, deletion only after 6 months + MAX_OP_AGE and only with a recorded warning', () => {
  const env = setup({ accounts: ['acc-a'] }); const warned = [];
  const last = T0; sub(env, 'acc-a', 'op-1', 5);
  env.clock.set(addCalendarMonths(last, 5) - 1); assert.deepEqual(env.ledger.warnInactive((id) => warned.push(id)), []);
  env.clock.set(addCalendarMonths(last, 6) + env.ledger.p.MAX_OP_AGE_MS + 1);
  assert.deepEqual(env.ledger.deleteInactive(), [], 'no warning recorded: must not delete');
  env.clock.set(addCalendarMonths(last, 5)); assert.deepEqual(env.ledger.warnInactive((id) => warned.push(id)), ['acc-a']);
  env.clock.set(addCalendarMonths(last, 6) + env.ledger.p.MAX_OP_AGE_MS - 1); assert.deepEqual(env.ledger.deleteInactive(), [], 'inside the safety margin');
  env.clock.set(addCalendarMonths(last, 6) + env.ledger.p.MAX_OP_AGE_MS);
  assert.deepEqual(env.ledger.deleteInactive(), ['acc-a']);
  assert.equal(env.ledger.internalTotal(), 5, 'Global preserved'); assert.deepEqual(check(env.ledger.snapshot()), []);
});

test('inactivity: sign-in style activity does not reset the clock, an accepted submission does and cancels deletion', () => {
  const env = setup({ accounts: ['acc-a'] }); sub(env, 'acc-a', 'op-1', 5);
  env.clock.set(addCalendarMonths(T0, 5) + 1); env.ledger.warnInactive(() => {});
  env.ledger.submit({ accountId: 'acc-a', opId: 'rejected', units: 0 }); // rejected: must not count as activity
  env.clock.set(addCalendarMonths(T0, 6) + env.ledger.p.MAX_OP_AGE_MS - 10);
  sub(env, 'acc-a', 'late-but-valid', 2, { claimedAgeMs: 60_000 });
  env.clock.set(addCalendarMonths(T0, 6) + env.ledger.p.MAX_OP_AGE_MS + 10);
  assert.deepEqual(env.ledger.deleteInactive(), [], 'accepted submission reset the clock');
  assert.equal(env.ledger.snapshot().accounts['acc-a'].lastAcceptedAt, addCalendarMonths(T0, 6) + env.ledger.p.MAX_OP_AGE_MS - 10, 'accepted time, not claimed performed time');
});

test('public aggregation: no number below the cohort threshold; rounded; unaffected by deletion; no per-person keys', () => {
  const env = setup({ accounts: ['a', 'b', 'c', 'd'] });
  sub(env, 'a', 'o1', 7); assert.equal(env.ledger.publicView().total, null, 'a single contributor is not observable');
  sub(env, 'a', 'o1b', 25); assert.equal(env.ledger.publish().total, null, 'one distinct contributor, however large: nothing shown');
  sub(env, 'a', 'o1c', 1); sub(env, 'b', 'o2', 9); sub(env, 'c', 'o3', 5); // window now has three distinct accounts; internal total 47
  const v = env.ledger.publish();
  assert.equal(v.total, 40, 'rounded down to PUB_STEP'); assert.deepEqual(publicLeaks(v), []);
  sub(env, 'd', 'o4', 3);
  assert.equal(env.ledger.publish().total, 40, 'one contributor in the window: unchanged');
  assert.equal(env.ledger.publish().total, 40, 'polling without new activity is constant');
  env.ledger.deleteAccount('a');
  assert.equal(env.ledger.publicView().total, 40, 'deletion does not change the published value');
  assert.equal(env.ledger.internalTotal(), 50);
  assert.deepEqual(check(env.ledger.snapshot(), { floorStep: env.ledger.p.PUB_STEP }), []);
});

test('public aggregation (C-024): a correction after publication may lower the public total at the next batch; I8a-d hold between batches', () => {
  const env = setup({ accounts: ['a', 'b', 'c'] });
  const r = sub(env, 'a', 'o1', 30); sub(env, 'b', 'o2', 5); sub(env, 'c', 'o3', 5);
  assert.equal(env.ledger.publish().total, 40);
  env.oracle.record('a', env.ledger.correct({ accountId: 'a', opId: 'f', submissionId: r.submissionId, units: 20 }), -20);
  assert.equal(env.ledger.publicView().total, 40, 'between batches the published value is unchanged (delayed view)');
  assert.equal(env.ledger.internalTotal(), 20);
  assert.deepEqual(check(env.ledger.snapshot(), { floorStep: env.ledger.p.PUB_STEP }), [], 'I8d allows the lag: -dC <= I - P');
  for (const id of ['a', 'b', 'c']) sub(env, id, `n${id}`, 1);
  assert.equal(env.ledger.publish().total, 20, 'the next batch publishes floor_step(I) even though it is lower');
  assert.deepEqual(check(env.ledger.snapshot(), { floorStep: env.ledger.p.PUB_STEP }), []);
});

test('I8d counterexample from the #25 Checker (C-026): PUB_STEP 10, P = 10 at I = 10, then a 1-unit correction: the withdrawn bound fails, I8d holds', () => {
  const env = setup({ accounts: ['a', 'b', 'c'] });
  const r = sub(env, 'a', 'o1', 4); sub(env, 'b', 'o2', 3); sub(env, 'c', 'o3', 3);
  assert.equal(env.ledger.publish().total, 10);
  env.oracle.record('a', env.ledger.correct({ accountId: 'a', opId: 'f', submissionId: r.submissionId, units: 1 }), -1);
  const s = env.ledger.snapshot(); const step = env.ledger.p.PUB_STEP; const I = env.ledger.internalTotal();
  assert.equal(I, 9);
  assert.ok(s.published - Math.floor(I / step) * step > s.global.corrected, 'the withdrawn revision 7 bound (P - floor_step(I) <= corrected) is false here');
  assert.deepEqual(check(s, { floorStep: step }), [], 'I8a-d hold on this model');
});

test('reconciliation: each injected corruption is detected and names the counter', () => {
  const env = setup(); fill(env, 6); env.clock.set(JAN_ELIGIBLE(env));
  const base = env.ledger.snapshot(); assert.deepEqual(check(base), []);
  const cases = [
    ['I1', 'account:acc-a', (s) => { s.accounts['acc-a'].lifetime += 1; }],
    ['I2', 'group:grp-1', (s) => { s.groups['grp-1'].total -= 1; }],
    ['I3', 'global', (s) => { s.global.gross += 1; }],
    ['I4', 'op:acc-a|op-0', (s) => { s.ledger.push({ ...s.ledger.find((r) => r.opId === 'op-0'), id: 999 }); }],
    ['I6', 'month:2027-01', (s) => { s.months['2027-01'].aggregate += 2; }],
    ['I7', 'global', (s) => { s.months['2027-01'].accepted += 1; s.months['2027-01'].live += 1; }],
    ['I8c', 'published', (s) => { s.published = 10_000; s.basis = { G: s.global.gross, C: s.global.corrected, I: 10_000, P: 10_000 }; }],
    ['I8b', 'published', (s) => { s.published = 10; s.basis = { G: s.global.gross, C: s.global.corrected, I: 40, P: 10 }; }],
    ['I8d', 'published', (s) => { s.published = 0; s.basis = { G: s.global.gross + 50, C: s.global.corrected, I: 0, P: 0 }; }],
  ];
  for (const [id, counter, mutate] of cases) {
    const s = structuredClone(base); mutate(s);
    const found = check(s, { floorStep: 10 });
    assert.ok(found.some((v) => v.id === id && v.counter === counter), `${id} ${counter} not detected: ${JSON.stringify(found)}`);
  }
  assert.ok(check(structuredClone(base), { prev: { ...base, global: { gross: base.global.gross + 1, corrected: 0 } } }).some((v) => v.id === 'I5'));
});

test('recovery: restore from a backup taken before a deletion, re-purge before serving, no lost or duplicated contribution', () => {
  const env = setup(); fill(env, 6);
  const backup = env.ledger.backup(); const totalAtBackup = env.ledger.internalTotal();
  env.ledger.deleteAccount('acc-a'); sub(env, 'acc-b', 'after-backup', 4); // this op will be lost by the restore (expected RPO loss)
  env.ledger.restore(backup);
  assert.ok(env.ledger.snapshot().accounts['acc-a'], 'restore resurrected the deleted account');
  env.ledger.repurge();
  const s = env.ledger.snapshot();
  assert.equal(s.accounts['acc-a'], undefined, 'deleted account is purged again before serving');
  assert.equal(env.ledger.internalTotal(), totalAtBackup);
  assert.deepEqual(check(s), []);
  assert.equal(env.ledger.submit({ accountId: 'acc-a', opId: 'z', units: 1 }).code, 'ACCOUNT_DELETED');
});

test('recovery: restoring mid-fold resumes to a verified close with the same totals', () => {
  const env = setup(); fill(env, 9); env.clock.set(JAN_ELIGIBLE(env)); const total = env.ledger.internalTotal();
  env.ledger.planMonth('2027-01'); env.ledger.foldChunk('2027-01');
  const b = env.ledger.backup(); env.ledger.foldChunk('2027-01'); env.ledger.restore(b);
  for (let i = 0; i < 20; i++) if (env.ledger.foldChunk('2027-01').done) break;
  assert.equal(env.ledger.verifyMonth('2027-01').closed, true);
  assert.equal(env.ledger.internalTotal(), total); assert.deepEqual(check(env.ledger.snapshot()), []);
});
