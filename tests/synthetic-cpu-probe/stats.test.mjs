import test from 'node:test';
import assert from 'node:assert/strict';
import { percentile, summarise } from './stats.mjs';

test('nearest-rank percentiles on a known list', () => {
  const s = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(s, 50), 50);
  assert.equal(percentile(s, 95), 95);
  assert.equal(percentile(s, 99), 99);
  assert.equal(percentile(s, 100), 100);
});

test('summarise reports n, min, max and mean', () => {
  const r = summarise([3, 1, 2]);
  assert.deepEqual([r.n, r.min, r.max, r.mean, r.p50], [3, 1, 3, 2, 2]);
});
