import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig } from '../../src/submissions/config.mjs';
import { TEST_VALUES } from './lib/config.mjs';

const refuses = (change, why) => assert.throws(() => loadConfig({ ...TEST_VALUES, ...change }), why, JSON.stringify(change));

test('explicit values are accepted and cannot be changed afterwards', () => {
  const config = loadConfig(TEST_VALUES);
  assert.deepEqual({ ...config }, TEST_VALUES);
  assert.throws(() => { config.MAX_UNITS_PER_OP = 1; }, TypeError);
});

test('it refuses to start while any value is still [TBD], which is the default for all of them', () => {
  assert.throws(() => loadConfig(), /MAX_OP_AGE is \[TBD\]/);
  for (const name of Object.keys(TEST_VALUES)) {
    refuses({ [name]: '[TBD]' }, new RegExp(`${name} is \\[TBD\\]`));
    refuses({ [name]: undefined }, new RegExp(`${name} is \\[TBD\\]`));
  }
});

test('it refuses to start when keys would expire before a retry could', () => {
  const least = TEST_VALUES.MAX_OP_AGE + TEST_VALUES.CLOCK_SKEW + TEST_VALUES.KEY_SLACK;
  loadConfig({ ...TEST_VALUES, KEY_RETENTION: least });
  refuses({ KEY_RETENTION: least - 1 }, /KEY_RETENTION/);
});

test('it refuses values that are not whole numbers in range, and unknown names', () => {
  for (const name of Object.keys(TEST_VALUES)) for (const bad of [-1, 1.5, '5', null, NaN, 2 ** 53]) refuses({ [name]: bad }, new RegExp(name));
  for (const name of ['MAX_OP_AGE', 'KEY_SLACK', 'MAX_UNITS_PER_OP', 'MAX_BODY_BYTES']) refuses({ [name]: 0 }, new RegExp(name));
  loadConfig({ ...TEST_VALUES, CLOCK_SKEW: 0 });
  refuses({ MAX_AGE: 1 }, /unknown setting: MAX_AGE/);
});
