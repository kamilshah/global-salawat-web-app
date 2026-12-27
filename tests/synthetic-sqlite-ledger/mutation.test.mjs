// Each protection is switched off in turn; the matching test(s) MUST then fail. LOCAL SQLite, synthetic data.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { scenarios, randomRun } from './lib/scenarios.mjs';
import { makeEnv } from './lib/env.mjs';
import { MUTANTS } from './lib/mutants.mjs';

const env0 = makeEnv(); after(() => env0.cleanup());
const SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);

for (const [fault, names, alsoRandom] of MUTANTS) {
  for (const name of names) {
    test(`mutant ${fault}: "${name}" fails`, () => {
      const env = makeEnv([fault]);
      try { assert.throws(() => scenarios[name](env), undefined, `${name} did not notice ${fault}`); } finally { env.cleanup(); }
    });
  }
  if (alsoRandom) {
    test(`mutant ${fault}: some seeded random run fails`, () => {
      const env = makeEnv([fault]); let failedSeed = null;
      try { for (const seed of SEEDS) { try { randomRun(env, seed); } catch { failedSeed = seed; break; } } } finally { env.cleanup(); }
      assert.ok(failedSeed !== null, `no seed in 1..25 noticed ${fault}`);
    });
  }
}
// The unmutated ledger passes every scenario the mutants are judged by (guards against vacuous failures).
test('control: unmutated ledger passes all mutation-targeted scenarios and all seeds', () => {
  const env = makeEnv(); try { for (const n of new Set(MUTANTS.flatMap((m) => m[1]))) scenarios[n](env); for (const s of SEEDS) randomRun(env, s); } finally { env.cleanup(); }
});
