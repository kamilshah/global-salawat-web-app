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
  let split = 0, negative = 0;
  for (let t = 0; t < 3000; t++) {
    const m = month();
    for (let i = 0; i < 30; i++) { const a = Math.floor(rnd() * 3); if (rnd() < 0.7) m.add(a, 1 + Math.floor(rnd() * 5)); else m.correct(a); }
    const total = m.rows.reduce((x, r) => x + r.u, 0); let aggregate = 0, cursor = 0, live = total;
    const size = 1 + Math.floor(rnd() * 6);
    while (true) {
      const chunk = m.rows.filter((r) => r.id > cursor).sort((a, b) => a.id - b.id).slice(0, size);
      if (!chunk.length) break;
      const ids = new Set(chunk.map((r) => r.id));
      if (chunk.some((r) => r.corr && !ids.has(r.ref)) || chunk.some((r) => !r.corr && m.rows.some((c) => c.ref === r.id && !ids.has(c.id)))) split++;
      const moved = chunk.reduce((x, r) => x + r.u, 0); aggregate += moved; live -= moved; cursor = chunk[chunk.length - 1].id;
      if (live < 0) negative++;                                        // net live counter is signed between commits (#25 TD-07)
      for (const r of chunk) m.rows.splice(m.rows.indexOf(r), 1);
    }
    assert.equal(live, 0);                                             // zero at quiescence
    assert.equal(aggregate, total);                                    // V2: moved units equal the snapshot; nothing needs the reference
    assert.equal(m.rows.length, 0);
  }
  assert.ok(negative > 0, 'non-vacuity: the signed net counter must go negative somewhere (a CHECK >= 0 would wedge the fold)');
  assert.ok(split > 0, 'non-vacuity: an original and its correction must land in different chunks');
});

// ---- #25 TD-10 / RS-05: revocable write-ahead journal. Replay uses the LAST entry per id.
test('RS-05: after activity cancels an inactivity deletion, a later restore must not purge the live account; the START-only marker rule does', () => {
  let startOnlyWrong = 0;
  for (let t = 0; t < 4000; t++) {
    const journal = []; const deleted = new Set();
    for (let i = 0; i < 12; i++) {
      const id = Math.floor(rnd() * 4); if (deleted.has(id)) continue;
      journal.push({ id, e: 'START' });                                // write-ahead, before the step-1 transaction
      if (rnd() < 0.5) journal.push({ id, e: 'CANCEL' }); else deleted.add(id);   // CANCEL when the re-check skipped
    }
    const last = new Map(); for (const j of journal) last.set(j.id, j.e);
    const purge = new Set([...last].filter(([, e]) => e === 'START').map(([id]) => id));
    assert.deepEqual([...purge].sort(), [...deleted].sort());          // oracle: ids really deleted
    const startOnly = new Set(journal.filter((j) => j.e === 'START').map((j) => j.id));
    if ([...startOnly].some((id) => !deleted.has(id))) startOnlyWrong++;
  }
  assert.ok(startOnlyWrong > 0, 'non-vacuity: a START-only marker must purge a live account somewhere');
});
