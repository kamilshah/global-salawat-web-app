import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, TECH, model, maxScale, worstShare } from './model.mjs';

test('hand-computed base case at 1,000 registered accounts', () => {
  const m = model(1000, PROFILES.base);
  assert.equal(m.dau, 200);
  assert.equal(m.increments, 10000);
  assert.equal(m.uniqueBatches, 1000);
  assert.equal(m.syncReq, 1200);          // 1000 batches x 1.2 retry multiplier
  assert.equal(m.otherReq, 2000);         // 200 DAU x 10
  assert.equal(m.authReq, 180);           // 200 x 0.3 sign-ins x 3 requests
  assert.equal(m.totalReq, 3380);
  assert.equal(m.writes, 5240);           // 1000 x 5 + duplicates x 0 + 60 sign-ins x 4
  assert.equal(m.reads, 26800);           // 1200 x (3+1) + 2000 x (10+1)
  assert.equal(m.email, 20);              // 2% of 1,000 new accounts x 1 email
  assert.equal(m.peakConc, 6);
});

test('duplicates from retries add requests but no rows written', () => {
  const a = model(1000, { ...PROFILES.base, retryMult: 1.0 });
  const b = model(1000, { ...PROFILES.base, retryMult: 2.0 });
  assert.ok(b.totalReq > a.totalReq);
  assert.equal(b.writes, a.writes);
});

test('busy day doubles requests, writes and reads but not new-account email', () => {
  const a = model(1000, PROFILES.base), b = model(1000, PROFILES.base, TECH, 2);
  assert.equal(b.totalReq, a.totalReq * 2);
  assert.equal(b.writes, a.writes * 2);
  assert.equal(b.email, a.email);
});

test('quota use grows with scale and profile', () => {
  const s = [100, 500, 1000, 5000].map((n) => worstShare(model(n, PROFILES.base), { email: false, storage: false }));
  for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1]);
  assert.ok(worstShare(model(1000, PROFILES.high)) > worstShare(model(1000, PROFILES.low)));
});

test('maxScale stays within the 60% target and one more step exceeds it', () => {
  const n = maxScale(PROFILES.base, TECH, 1, 0.6, { email: false });
  assert.ok(worstShare(model(n, PROFILES.base), { email: false }) <= 0.6);
  assert.ok(worstShare(model(n + 2, PROFILES.base), { email: false }) > 0.6);
});

test('sessions and reconciliation reads are derived from the same inputs', () => {
  const m = model(1000, PROFILES.base);
  assert.equal(m.sessions, 400);          // 200 DAU x 2 sessions
  assert.equal(m.reconReads, 180000);     // 1000 batches x 180 days
  assert.equal(model(5000, PROFILES.high).reconReads, 2700000);
});
