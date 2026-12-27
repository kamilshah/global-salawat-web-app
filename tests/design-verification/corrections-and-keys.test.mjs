// Design verification for #25 TD-06 (correction remaining units) and TD-03 (key expiry). Synthetic; no product code.
import test from 'node:test';
import assert from 'node:assert/strict';

// ---- corrections: exhaustive request sequences; oracle states safety and maximality as properties, not as the rule.
function run(origs, reqs) {
  const acc = origs.map(() => 0), out = [];
  for (const [i, u] of reqs) { const ok = i >= 0 && i < origs.length && u > 0 && u <= origs[i] - acc[i]; if (ok) acc[i] += u; out.push(ok); }
  return { acc, out };
}
test('corrections: accepted units never exceed the original; a request is rejected only if it truly does not fit (all sequences, 2 originals)', () => {
  const origs = [5, 3], menu = [];
  for (const i of [-1, 0, 1, 2]) for (const u of [-1, 0, 1, 2, 3, 6]) menu.push([i, u]);
  const go = (reqs) => {
    const { acc, out } = run(origs, reqs);
    acc.forEach((a, i) => assert.ok(a >= 0 && a <= origs[i], `safety ${JSON.stringify(reqs)}`));
    let sum = origs.map(() => 0);                                          // replay independently to check maximality
    reqs.forEach(([i, u], k) => {
      const fits = i >= 0 && i < origs.length && u >= 1 && u <= origs[i] - sum[i];
      assert.equal(out[k], fits, `maximality ${JSON.stringify(reqs)} @${k}`);
      if (fits) sum[i] += u;
    });
    if (reqs.length < 4) for (const m of menu) go([...reqs, m]);
  };
  go([]);
});
test('corrections: two corrections each valid alone but jointly over the remaining units: exactly one is accepted, in either order', () => {
  for (const [a, b] of [[3, 3], [4, 2], [5, 1], [2, 4]]) for (const order of [[a, b], [b, a]]) {
    const { acc } = run([5], order.map((u) => [0, u]));
    assert.equal(acc[0], a + b > 5 ? order[0] : a + b, `order ${order}`);
  }
});

// ---- key expiry: arithmetic of the post-expiry rule (#25 TD-03). All times in ms of real (server) time.
const D = 86_400_000, MAX_OP_AGE = 14 * D, SKEW = 5 * 60_000, KEY_RETENTION = MAX_OP_AGE + SKEW + 7 * D, MIN_KR = MAX_OP_AGE + SKEW + 7 * D;
const bounds = (claimedAge) => claimedAge < -SKEW ? 'OP_INVALID_TIME' : claimedAge > MAX_OP_AGE ? 'OP_TOO_OLD' : 'OK';
test('key expiry: a consistent-clock retry at or after key expiry is rejected OP_TOO_OLD, with margin (original age from -CLOCK_SKEW, retry exactly at expiry included)', () => {
  assert.ok(KEY_RETENTION >= MIN_KR);
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let n = 0; n < 20_000; n++) {
    const offset = Math.floor((rnd() - 0.5) * 4 * 365 * D);              // device clock error, constant (consistent)
    const T0 = 1.8e12 + Math.floor(rnd() * 1e9);
    const age0 = n % 5 === 0 ? -SKEW : Math.floor(-SKEW + rnd() * (MAX_OP_AGE + SKEW)); // original claimed age in [-SKEW, MAX_OP_AGE]
    const occ = T0 - age0;
    const retry = n % 7 === 0 ? T0 + KEY_RETENTION : T0 + KEY_RETENTION + Math.floor(rnd() * 400 * D); // exactly at expires_at, or later
    const claimedAge = (retry + offset) - (occ + offset);
    assert.equal(bounds(claimedAge), 'OP_TOO_OLD');
    assert.ok(claimedAge >= KEY_RETENTION - SKEW, 'precise lower bound is KEY_RETENTION - CLOCK_SKEW');
    assert.ok(claimedAge - MAX_OP_AGE >= 7 * D, 'at least the 7-day slack beyond MAX_OP_AGE');
  }
});
test('key expiry: an honest client that stops at its local expiry always retries while the key is still held', () => {
  for (let age0 = 0; age0 <= MAX_OP_AGE; age0 += D / 4) { const occ = -age0, T0 = 0, lastRetry = occ + MAX_OP_AGE; assert.ok(lastRetry - T0 < KEY_RETENTION); }
});
test('key expiry: documented residual - a device clock moved back by at least the key retention gets a second acceptance (bounded only by caps)', () => {
  const T0 = 0, occ = -D, retry = T0 + KEY_RETENTION + D, jump = -(KEY_RETENTION + D);   // clock moved back between attempts
  const claimedAge = (retry + jump) - (occ + jump + 0 * 0) ;
  const claimedAgeMixed = (retry + jump) - occ;                           // occurrence stamped before the jump, send after it
  assert.equal(bounds(claimedAge), 'OP_TOO_OLD');                         // both stamps shifted: still rejected
  assert.equal(bounds(claimedAgeMixed), 'OK');                            // occurrence stamped before the jump: accepted as a new op
});
