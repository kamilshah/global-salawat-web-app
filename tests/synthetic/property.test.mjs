// Synthetic integrity suite, part 3: seeded random runs over every operation. Reproducible: a failure names its seed.
import test from 'node:test';
import { randomRun } from './lib/scenarios.mjs';

test('random runs: invariants I1-I8, exactly-once against the external tally, and no public leaks hold after every step', () => {
  for (let seed = 1; seed <= 150; seed++) {
    try { randomRun(seed); } catch (e) { e.message = `seed ${seed}: ${e.message}`; throw e; }
  }
});
