// Protection-removal ("mutation") checks. Each named protection in the synthetic ledger is switched off in turn and the
// suite must fail for it, while passing with every protection on. This is what makes the other tests meaningful:
// a test that cannot fail proves nothing (AGENTS.md section 4).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as sc from './lib/scenarios.mjs';

const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
const detectedByRandomRuns = (fault) => seeds.some((seed) => { try { sc.randomRun(seed, { faults: [fault] }); return false; } catch (e) { return e instanceof assert.AssertionError; } });
const throwsAssertion = (fn) => { try { fn(); return false; } catch (e) { return e instanceof assert.AssertionError; } };

const byRandomRun = ['skip-idempotency', 'group-double-counts-global', 'personal-increments-group', 'fold-without-aggregate', 'fold-without-delete',
  'delete-account-drops-units', 'delete-account-reduces-global', 'group-delete-reduces-global', 'over-correct', 'public-leaks-account'];
const byScenario = { 'no-max-age': sc.expiredOpRejected, 'close-early': sc.earlyClosureRefused, 'publish-ignores-threshold': sc.publicNeedsCohort, 'no-warning-needed': sc.noDeletionWithoutWarning, 'no-chunk-pk': sc.duplicateWorkerRefused, 'no-v1': sc.v1GateHalts, 'no-v2': sc.v2GateHalts };

test('control: with every protection on, all scenarios pass', () => {
  for (const seed of seeds) sc.randomRun(seed);
  for (const fn of Object.values(byScenario)) fn([]);
  sc.publicTracksCorrectedTotal([]); sc.correctionCountsInCohort([]);
});

for (const fault of byRandomRun) {
  test(`removing "${fault}" is detected by the random runs`, () => assert.equal(detectedByRandomRuns(fault), true));
}
for (const [fault, fn] of Object.entries(byScenario)) {
  test(`removing "${fault}" is detected by its scenario`, () => assert.equal(throwsAssertion(() => fn([fault])), true));
}

// Note: with the test parameters PUB_MIN_DELTA equals PUB_STEP, so the minimum-delta gate is an equivalent mutant here and is not asserted.
test('public total follows the corrected total (C-024): the withdrawn monotone rule, an up-only delta gate and a stale basis are detected', () => {
  for (const f of ['publish-monotone', 'delta-up-only', 'publish-stale-basis']) assert.equal(throwsAssertion(() => sc.publicTracksCorrectedTotal([f])), true, f);
});
