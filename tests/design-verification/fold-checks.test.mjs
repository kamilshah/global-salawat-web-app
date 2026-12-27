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

// ---- #25 TD-10 / RS-05: per-attempt journal (START / COMMITTED / ABORTED), interleaved attempts, crashes, lost replies.
// Oracle: an account is really deleted iff some attempt's step 1 committed. Replay must purge exactly those, plus user-requested orphan STARTs;
// it must never purge a live account of an inactivity-only attempt.
function runJournal(mode) {
  const kinds = [rnd() < 0.5 ? 'user' : 'inactivity', rnd() < 0.5 ? 'user' : 'inactivity'];
  const activeBetween = [rnd() < 0.4, rnd() < 0.4];                      // activity arrives before this attempt's step 1 (inactivity only)
  const acct = { deletingBy: null }; const journal = [];
  const at = [{ ph: 0, ok: null, dead: false }, { ph: 0, ok: null, dead: false }];
  const lostReply = [rnd() < 0.3, rnd() < 0.3];
  const step = (a) => {
    const st = at[a]; if (st.dead || st.ph > 2) return;
    if (rnd() < 0.08) { st.dead = true; return; }                        // crash
    if (st.ph === 0) { journal.push({ a, e: 'START', kind: kinds[a] }); st.ph = 1; }
    else if (st.ph === 1) {
      st.ok = acct.deletingBy === null && !(kinds[a] === 'inactivity' && activeBetween[a]);
      if (st.ok) acct.deletingBy = a; st.ph = 2;
    } else {
      const sawSuccess = st.ok && !lostReply[a];                         // lost reply: caller believes it failed
      if (mode === 'old') journal.push({ a, e: sawSuccess ? 'NONE' : 'CANCEL' });
      else if (acct.deletingBy === a) journal.push({ a, e: 'COMMITTED' });                 // re-read: this attempt moved it to DELETING
      else if (acct.deletingBy === null) journal.push({ a, e: 'ABORTED' });                // only if not DELETING
      st.ph = 3;
    }
  };
  for (let n = 0; n < 12; n++) step(Math.floor(rnd() * 2));
  if (mode === 'spec' && acct.deletingBy !== null && !journal.some((j) => j.e === 'COMMITTED')) journal.push({ a: acct.deletingBy, e: 'COMMITTED' }); // recovery: resume writes COMMITTED first
  const deleted = acct.deletingBy !== null;
  const committed = journal.some((j) => j.e === 'COMMITTED');
  const orphanUser = journal.some((j) => j.e === 'START' && j.kind === 'user' && !journal.some((k) => k.a === j.a && (k.e === 'ABORTED' || k.e === 'COMMITTED')));
  let purge;
  if (mode === 'old') { const last = journal.filter((j) => j.e !== 'NONE').at(-1); purge = journal.some((j) => j.e === 'START') && last && last.e !== 'CANCEL'; }
  else purge = committed || orphanUser;
  const inactivityOnlyLive = !deleted && kinds.every((k) => k === 'inactivity');
  return { deleted, purge: !!purge, orphanUser: orphanUser && !deleted, inactivityOnlyLive };
}
test('RS-05: per-attempt journal never resurrects a deleted account or purges a live inactivity-only one; the last-entry CANCEL rule does', () => {
  let oldBad = 0, orphanUserCases = 0;
  for (let t = 0; t < 20000; t++) {
    const seedState = seed; const spec = runJournal('spec');
    if (spec.deleted) assert.ok(spec.purge, 'deleted account must be re-purged');
    if (spec.inactivityOnlyLive) assert.ok(!spec.purge, 'live inactivity-only account must not be purged');
    if (spec.orphanUser) orphanUserCases++;
    seed = seedState; const old = runJournal('old');
    if ((old.deleted && !old.purge) || (old.inactivityOnlyLive && old.purge)) oldBad++;
  }
  assert.ok(oldBad > 0, 'non-vacuity: the CANCEL/last-entry rule must fail somewhere');
  assert.ok(orphanUserCases > 0, 'non-vacuity: user-requested orphan START occurs');
});

// ---- #25 TD-07 / AG-21: aggregate and pool are signed at all times; only their sum with live (accepted) must be >= 0.
test('AG-21: an original and its correction can go to different destinations (pool/aggregate, either way); aggregate or pool goes negative; the sums conserve', () => {
  let negAgg = 0, negPool = 0;
  for (const originalToPool of [true, false]) {
    for (let a = 1; a <= 6; a++) for (let c = 1; c <= a; c++) {          // original +a, correction -c (c <= a)
      let live = a - c, agg = 0, pool = 0; const accepted = a - c;
      if (originalToPool) { pool += a; live -= a; agg -= c; live += c; } else { agg += a; live -= a; pool -= c; live += c; }
      if (agg < 0) negAgg++; if (pool < 0) negPool++;
      assert.equal(live + agg + pool, accepted); assert.equal(live, 0); assert.ok(accepted >= 0);
    }
  }
  assert.ok(negAgg > 0 && negPool > 0, 'non-vacuity: both aggregate and pool must go negative in some assignment');
});
