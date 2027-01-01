// The public total where people count without an account: a number of separate additions stands in for a number of people
// (#202, ADR-003). Local SQLite, not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { insert } from '../db/lib/database.mjs';
import { HOUR, NOW, VALUES, open } from './lib/total.mjs';

const OWN = { PUB_INTERVAL: HOUR, PUB_STEP: 10, PUB_MIN_DELTA: 10, PUB_MIN_CONTRIBUTORS: 2, PUB_MIN_TOTAL_CONTRIBUTORS: 3, PUB_MIN_ADDITIONS: 3 };
let last = 0;
const add = (s, units) => { last += 1; insert(s.sqlite, 'additions', { code: String(last).padStart(64, '0'), units, month: '2027-01', period: s.people()[0], expires_at: NOW }); };
const fresh = (s) => s.sqlite.prepare('SELECT n FROM addition_cohort').get().n;

test('it publishes at exactly enough separate additions since the last change, and at one fewer it doesn’t', async () => {
  const s = open({ values: OWN });
  add(s, 20);
  add(s, 5);
  assert.equal(await s.batch(), 'NOT_YET');
  add(s, 1);
  assert.equal(await s.batch(), 'PUBLISHED');
  assert.deepEqual([s.shown(), fresh(s)], [20, 0]);
  add(s, 50);
  add(s, 50);
  assert.equal(await s.batch(), 'NOT_YET'); // the earlier ones count no more
  assert.equal(fresh(s), 2);
  add(s, 1);
  assert.equal(await s.batch(), 'PUBLISHED');
  assert.equal(s.shown(), 120);
});

test('enough additions without enough difference change nothing, and stay counted', async () => {
  const s = open({ values: OWN });
  for (let n = 0; n < 4; n += 1) add(s, 2);
  assert.equal(await s.batch(), 'NOT_YET');
  assert.equal(fresh(s), 4);
});

test('with counts of accounts waiting too, both rules apply: additions of somebody else never publish what one account counted', async () => {
  const s = open({ values: OWN });
  const enough = () => { for (let n = 0; n < 3; n += 1) add(s, 20); };
  enough();
  const first = s.count('a', 7);
  assert.equal(await s.batch(), 'NOT_YET');
  s.count('b', 1);
  assert.equal(await s.batch(), 'NOT_YET'); // enough accounts now, and one too few ever
  s.count('c', 1);
  assert.equal(await s.batch(), 'PUBLISHED');
  assert.equal(s.shown(), 60);
  s.count('a', 50);
  s.count('b', 50);
  assert.equal(await s.batch(), 'NOT_YET'); // enough accounts, and no additions
  enough();
  assert.equal(await s.batch(), 'PUBLISHED');
  enough();
  assert.equal(await s.batch(), 'PUBLISHED'); // none of an account since
  s.correct('a', first, 7);
  enough();
  assert.equal(await s.batch(), 'NOT_YET'); // a correction is somebody's too
});

test('where people need an account, additions don’t stand in for people', async () => {
  const s = open({ values: VALUES });
  for (let n = 0; n < 20; n += 1) add(s, 20);
  assert.equal(await s.batch(), 'NOT_YET');
});

test('without its number of additions nothing is published, and that is told', async () => {
  const s = open({ values: OWN });
  s.sqlite.exec('DELETE FROM addition_cohort');
  assert.equal(await s.batch(), 'FAULT');
  assert.equal(s.logs.at(-1).reason, 'COUNTER_MISSING');
});

test('it does not start with a part of the rule for people, or with no number of additions', () => {
  const s = open();
  const { PUB_MIN_TOTAL_CONTRIBUTORS, ...part } = OWN;
  for (const values of [part, { ...OWN, PUB_MIN_ADDITIONS: 0 }, { ...OWN, PUB_MIN_ADDITIONS: undefined }]) assert.throws(() => s.total(values), /PUB_MIN/, JSON.stringify(values));
});
