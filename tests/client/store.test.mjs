// The stores: the one in memory that the other tests use, and the real one in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { browser, findBrowser } from './lib/chromium.mjs';
import { memoryStore } from './lib/device.mjs';
import { CONTRACT } from './lib/store-contract.mjs';

for (const [name, run] of Object.entries(CONTRACT)) test(`in memory: ${name}`, async () => {
  const store = memoryStore();
  await run({ make: async () => store, again: async () => store });
});

const binary = findBrowser();
const missing = binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)';

test('CI has a browser, so the tests below cannot be skipped there', { skip: !process.env.CI && missing }, () => assert.ok(binary, missing || ''));

test('IndexedDB in a real browser', { skip: missing }, async (t) => {
  const b = await browser(binary);
  t.after(b.close);
  for (const part of ['contract', 'first', 'second']) {
    for (const [name, error] of await b.run(`part=${part}`)) await t.test(`browser: ${name}`, () => assert.equal(error, null));
  }
});
