// Scenario runners shared by the property test and the mutation test. Each throws (AssertionError) on a violation.
import assert from 'node:assert/strict';
import { check, compareWithOracle, publicLeaks } from './invariants.mjs';
import { addCalendarMonths, closeEligibleAt } from './ledger.mjs';
import { mulberry32, setup, T0 } from './harness.mjs';

const verify = (env, prev) => {
  const snap = env.ledger.snapshot();
  assert.deepEqual(check(snap, { prev, floorStep: env.ledger.p.PUB_STEP }), [], 'invariant violated');
  assert.deepEqual(compareWithOracle(snap, env.oracle), [], 'an accepted contribution was not counted exactly once');
  assert.deepEqual(publicLeaks(env.ledger.publicView()), [], 'public view leaks');
  return snap;
};

/** Random but reproducible mix of every operation, with invariants checked after every step. */
export function randomRun(seed, { faults = [], steps = 80 } = {}) {
  const rnd = mulberry32(seed); const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
  const ids = ['a1', 'a2', 'a3', 'a4']; const env = setup({ faults, accounts: ids, tz: pick(['UTC', 'Etc/GMT+12', 'Pacific/Kiritimati', 'America/New_York']) });
  const { ledger, clock, oracle } = env; ledger.createGroup('g1', 'a1'); ledger.createGroup('g2', 'a2'); ledger.join('g1', 'a3'); ledger.join('g2', 'a3'); ledger.join('g1', 'a2');
  const sent = []; let prev = ledger.snapshot(); let n = 0;
  for (let i = 0; i < steps; i++) {
    const r = rnd(); const acct = pick(ids); const live = ledger.snapshot().accounts[acct];
    if (r < 0.40) { // new submission, optionally group-attributed, optionally an old offline op
      const op = { accountId: acct, opId: `op${n++}`, units: 1 + Math.floor(rnd() * 20), groupId: rnd() < 0.5 ? pick(['g1', 'g2', null]) : null, claimedAgeMs: rnd() < 0.3 ? Math.floor(rnd() * 5 * 864e5) : 0 };
      const res = ledger.submit(op); oracle.record(acct, res, op.units, op.groupId); sent.push(op);
    } else if (r < 0.60 && sent.length) { // retry of an earlier op (lost response / second device / duplicate worker)
      const op = pick(sent); oracle.record(op.accountId, ledger.submit(op), op.units, op.groupId);
    } else if (r < 0.68 && live) { // correction of an own accepted submission
      const rows = ledger.snapshot().ledger.filter((x) => x.accountId === acct && x.kind === 'ADD');
      if (rows.length) { const t = pick(rows); const u = 1 + Math.floor(rnd() * t.units); oracle.record(acct, ledger.correct({ accountId: acct, opId: `fix${n++}`, submissionId: t.id, units: u }), -u, t.groupId); }
    } else if (r < 0.78) clock.advance(Math.floor(rnd() * 20 * 864e5));
    else if (r < 0.88) { // month closure attempts: early ones must be refused; eligible ones fold, sometimes crashing
      const open = Object.entries(ledger.snapshot().months).filter(([, m]) => m.state === 'OPEN').map(([k]) => k).sort();
      if (open.length) { const m = open[0]; if (clock() >= closeEligibleAt(m, ledger.p.MONTH_GRACE_MS)) { if (rnd() < 0.5) ledger.crashAt = { point: 'fold-before-delete', nth: 1 + Math.floor(rnd() * 3) }; ledger.foldMonth(m); ledger.crashAt = null; } else assert.equal(ledger.planMonth(m).ok, false, 'closure before eligibility must be refused'); }
    } else if (r < 0.92 && live && rnd() < 0.5) ledger.deleteAccount(acct);
    else if (r < 0.95) { const g = pick(['g1', 'g2']); if (ledger.snapshot().groups[g]) ledger.deleteGroup(g); }
    else ledger.publish();
    prev = verify(env, prev);
  }
  return env;
}

export function expiredOpRejected(faults) { const env = setup({ faults }); const res = env.ledger.submit({ accountId: 'acc-a', opId: 'e', units: 1, claimedAgeMs: env.ledger.p.MAX_OP_AGE_MS + 1 }); assert.equal(res.ok, false, 'an op older than MAX_OP_AGE must be rejected'); }
export function earlyClosureRefused(faults) { const env = setup({ faults }); env.ledger.submit({ accountId: 'acc-a', opId: 'x', units: 1 }); assert.equal(env.ledger.planMonth('2027-01').ok, false, 'closing before UTC-12 month end + grace must be refused'); }
export function publicNeedsCohort(faults) { const env = setup({ faults }); env.ledger.submit({ accountId: 'acc-a', opId: 'x', units: 50 }); env.ledger.publish(); assert.equal(env.ledger.publicView().total, null, 'one contributor must not produce a visible number'); }
export function noDeletionWithoutWarning(faults) { const env = setup({ faults, accounts: ['acc-a'] }); env.ledger.submit({ accountId: 'acc-a', opId: 'x', units: 1 }); env.clock.set(addCalendarMonths(T0, 7)); assert.deepEqual(env.ledger.deleteInactive(), [], 'must not delete without a recorded warning'); }
export function duplicateWorkerRefused(faults) {
  const env = setup({ faults }); for (let i = 0; i < 6; i++) env.ledger.submit({ accountId: 'acc-a', opId: `o${i}`, units: 1 });
  env.clock.set(closeEligibleAt('2027-01', env.ledger.p.MONTH_GRACE_MS)); env.ledger.planMonth('2027-01'); env.ledger.foldChunk('2027-01');
  const run = env.ledger.s.folds['2027-01']; run.seq = 0; // a stale second worker that does not know chunk 0 is applied
  env.ledger.foldChunk('2027-01'); assert.deepEqual(check(env.ledger.snapshot()), [], 'a duplicate chunk record must not be accepted');
}

export function v1GateHalts(faults) {
  const env = setup({ faults }); for (let i = 0; i < 4; i++) env.ledger.submit({ accountId: 'acc-a', opId: `o${i}`, units: 2 });
  env.ledger.s.months['2027-01'].live += 1; // injected counter corruption
  env.clock.set(closeEligibleAt('2027-01', env.ledger.p.MONTH_GRACE_MS));
  const r = env.ledger.planMonth('2027-01');
  assert.equal(r.halted, 'V1', 'corrupt counters must halt the month before anything is deleted');
  assert.equal(env.ledger.s.ledger.length, 4, 'no detail may be deleted after a V1 halt');
}
export function v2GateHalts(faults) {
  const env = setup({ faults }); for (let i = 0; i < 6; i++) env.ledger.submit({ accountId: 'acc-a', opId: `o${i}`, units: 2 });
  env.clock.set(closeEligibleAt('2027-01', env.ledger.p.MONTH_GRACE_MS)); env.ledger.planMonth('2027-01'); env.ledger.foldChunk('2027-01');
  env.ledger.s.months['2027-01'].aggregate += 1; // injected fault mid-fold
  for (let i = 0; i < 10 && !env.ledger.foldChunk('2027-01').done; i++);
  assert.equal(env.ledger.verifyMonth('2027-01').closed, false, 'a final mismatch must halt, not close');
  assert.equal(env.ledger.s.months['2027-01'].state, 'HALTED');
}
/** C-024 (Owner, Option 1): after a correction of an already-published contribution, a later batch moves the public total DOWN to the
 *  rounded current corrected total. Detects the withdrawn revision 7 monotone rule ('publish-monotone'), an up-only delta gate
 *  ('delta-up-only') and a stale publication basis ('publish-stale-basis', caught by I8b). */
export function publicTracksCorrectedTotal(faults) {
  const env = setup({ faults, accounts: ['a', 'b', 'c'] });
  const r = env.ledger.submit({ accountId: 'a', opId: 'o1', units: 30 }); env.ledger.submit({ accountId: 'b', opId: 'o2', units: 5 }); env.ledger.submit({ accountId: 'c', opId: 'o3', units: 5 });
  assert.equal(env.ledger.publish().total, 40);
  env.ledger.correct({ accountId: 'a', opId: 'f', submissionId: r.submissionId, units: 20 });
  for (const id of ['a', 'b', 'c']) env.ledger.submit({ accountId: id, opId: `n${id}`, units: 1 }); // a full window of contributors again; I = 23
  assert.equal(env.ledger.publish().total, 20, 'the public total follows the corrected total downward at the next batch');
  assert.deepEqual(check(env.ledger.snapshot(), { floorStep: env.ledger.p.PUB_STEP }), [], 'I8a-d hold after the batch');
}
/** A correction counts towards the window cohort (#25 section 9): with only corrections in the window the batch may still publish. */
export function correctionCountsInCohort(faults) {
  const env = setup({ faults, accounts: ['a', 'b', 'c'] });
  const ids = ['a', 'b', 'c'].map((id) => [id, env.ledger.submit({ accountId: id, opId: `o${id}`, units: 20 }).submissionId]);
  assert.equal(env.ledger.publish().total, 60);
  for (const [id, sid] of ids) env.ledger.correct({ accountId: id, opId: `f${id}`, submissionId: sid, units: 10 }); // I = 30, window = three correctors
  assert.equal(env.ledger.publish().total, 30, 'three accounts with corrections form a cohort');
}
