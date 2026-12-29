// Seeded random runs of two tabs and a second account on one device, against the real #84 handler on local SQLite (#101).
// After every step, everything a person counted is on the device or in the ledger, once. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomRun } from './lib/random-run.mjs';

const RUNS = 450;
const STEPS = 60;

test('random runs: after every step everything counted is on the device or in the ledger, once', async () => {
  const seen = {};
  for (let seed = 1; seed <= RUNS; seed += 1) {
    const events = await randomRun(seed, STEPS).catch((error) => { throw new Error(`seed ${seed}: ${error.message}`, { cause: error }); });
    for (const [name, n] of Object.entries(events)) seen[name] = (seen[name] ?? 0) + n;
  }
  // Runs that never reach the hard cases would prove nothing.
  for (const name of ['saved', 'expired', 'unknown', 'refused', 'added again', 'removed', 'cleared', 'answer lost', 'request lost', 'server fault', 'closed while sending', 'saved after closing', 'storage failed', 'accepted second count', 'left the group', 'added for the person alone']) {
    assert.ok(seen[name] > 0, `no run had: ${name} (${JSON.stringify(seen)})`);
  }
});

test('the same seed gives the same run', async () => {
  assert.deepEqual(await randomRun(7, STEPS), await randomRun(7, STEPS));
});
