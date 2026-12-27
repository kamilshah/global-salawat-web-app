// LOCAL SQLite (node:sqlite), NOT Cloudflare D1. Synthetic data only.
import { test, after } from 'node:test';
import { scenarios } from './lib/scenarios.mjs';
import { makeEnv } from './lib/env.mjs';

const env = makeEnv(); after(() => env.cleanup());
for (const [name, fn] of Object.entries(scenarios)) test(name, () => fn(env));
