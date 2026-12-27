// Seeded randomised runs; invariants checked after every step. On failure the message starts with the seed.
// Override with SEEDS="5,9" to replay specific seeds.
import { test, after } from 'node:test';
import { randomRun } from './lib/scenarios.mjs';
import { makeEnv } from './lib/env.mjs';

const env = makeEnv(); after(() => env.cleanup());
export const SEEDS = process.env.SEEDS ? process.env.SEEDS.split(',').map(Number) : Array.from({ length: 25 }, (_, i) => i + 1);
for (const seed of SEEDS) test(`random run seed=${seed}`, (t) => { const r = randomRun(env, seed); t.diagnostic(JSON.stringify(r)); });
