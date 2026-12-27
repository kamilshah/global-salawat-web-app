// Design-verification (synthetic, in-memory; NOT product tests). Spec: #25 section 8 (V1) with I6, and TD-06 (corrections vs chunks).
import test from 'node:test';
import assert from 'node:assert/strict';
let seed = 5; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

function month() {
  const rows = []; let id = 0, accepted = 0, pool = 0;                  // accepted_units, pool_units for the month
  const add = (acct, u) => { rows.push({ id: ++id, acct, u }); accepted += u; };
  const correct = (acct) => {                                           // compensating row, only against a live original of the same account
    const orig = rows.filter((r) => r.acct === acct && r.u > 0 && !r.corr);
    if (!orig.length) return; const o = orig[Math.floor(rnd() * orig.length)];
    const rem = o.u + rows.filter((r) => r.ref === o.id).reduce((x, r) => x + r.u, 0);
    if (rem > 0) { const u = 1 + Math.floor(rnd() * rem); rows.push({ id: ++id, acct, u: -u, ref: o.id, corr: true }); accepted -= u; }
  };
  const deleteAccount = (acct) => { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].acct === acct) { pool += rows[i].u; rows.splice(i, 1); } };
  return { rows, add, correct, deleteAccount, get accepted() { return accepted; }, get pool() { return pool; } };
}
test('V1: S == live == accepted - pool holds after open-month account deletions; the withdrawn form (live == accepted) fails', () => {
  let oldFails = 0;
  for (let t = 0; t < 4000; t++) {
    const m = month();
    for (let i = 0; i < 25; i++) { const a = Math.floor(rnd() * 4), r = rnd(); if (r < 0.6) m.add(a, 1 + Math.floor(rnd() * 5)); else if (r < 0.85) m.correct(a); else m.deleteAccount(a); }
    const S = m.rows.reduce((x, r) => x + r.u, 0);                     // row-derived snapshot after A1 (aggregate is 0 before the fold)
    assert.equal(S, m.accepted - m.pool);
    if (S !== m.accepted) oldFails++;
  }
  assert.ok(oldFails > 0, 'non-vacuity: the withdrawn V1 must fail when pool > 0');
});
test('TD-06: id-range fold chunks may delete an original before its corrections; net units are conserved without a foreign key', () => {
  let split = 0;
  for (let t = 0; t < 3000; t++) {
    const m = month();
    for (let i = 0; i < 30; i++) { const a = Math.floor(rnd() * 3); if (rnd() < 0.7) m.add(a, 1 + Math.floor(rnd() * 5)); else m.correct(a); }
    const total = m.rows.reduce((x, r) => x + r.u, 0); let aggregate = 0, cursor = 0;
    const size = 1 + Math.floor(rnd() * 6);
    while (true) {
      const chunk = m.rows.filter((r) => r.id > cursor).sort((a, b) => a.id - b.id).slice(0, size);
      if (!chunk.length) break;
      const ids = new Set(chunk.map((r) => r.id));
      if (chunk.some((r) => r.corr && !ids.has(r.ref)) || chunk.some((r) => !r.corr && m.rows.some((c) => c.ref === r.id && !ids.has(c.id)))) split++;
      aggregate += chunk.reduce((x, r) => x + r.u, 0); cursor = chunk[chunk.length - 1].id;
      for (const r of chunk) m.rows.splice(m.rows.indexOf(r), 1);
    }
    assert.equal(aggregate, total);                                    // V2: moved units equal the snapshot; nothing needs the reference
    assert.equal(m.rows.length, 0);
  }
  assert.ok(split > 0, 'non-vacuity: an original and its correction must land in different chunks');
});
