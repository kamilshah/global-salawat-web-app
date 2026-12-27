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

// ---- #25 TD-10 / RS-05 (rev 8.8): one deletion entry, written AFTER step 1 commits and BEFORE step 2 (and before the user is told).
// Model: up to two overlapping attempts (any kind), crashes at every point, lost replies, journal outage, recovery, and a restore to any earlier DB state.
// Safety: replay purges exactly the ids with an entry; an entry exists only after step 1 committed, so a live account is never purged.
// Liveness: an account whose deletion the user was told succeeded is purged by any restore (entry durable before the confirmation).
function runDeletion(mode) {
  const db = { state: 'ACTIVE' }; const journal = []; const snaps = [{ ...db }]; let told = false; let epoch = 0, badEntry = false;
  const restoreN = rnd() < 0.5 ? Math.floor(rnd() * 10) : -1;
  const at = [{ ph: 0, dead: false, ep: 0 }, { ph: 0, dead: false, ep: 0 }];
  const outage = rnd() < 0.25;
  const step = (a) => {
    const t = at[a]; if (t.dead || t.ph > 2) return;
    if (rnd() < 0.08) { t.dead = true; return; }
    if (t.ph === 0) { if (db.state === 'ACTIVE' && rnd() >= 0.2) { db.state = 'DELETING'; snaps.push({ ...db }); t.ok = true; } t.ph = 1; }   // step 1 (may fail or skip: writes nothing)
    else if (t.ph === 1) {
      const fresh = mode === 'nofence' || t.ep === epoch;                                                            // restore fence: earlier-epoch attempts may not write or confirm
      if (t.ok && !outage && fresh && !journal.includes('E')) { journal.push('E'); if (t.ep !== epoch || db.state !== 'DELETING') badEntry = true; } // entry after step 1 commits
      if (mode !== 'old') told = told || (t.ok && fresh && journal.includes('E'));                                           // user told only once the entry is durable
      if (mode === 'old') told = told || !!t.ok;                                                                     // old: told right after step 1
      t.ph = 2;
    } else t.ph = 3;
  };
  for (let n = 0; n < 10; n++) {
    if (n === restoreN) {                                                                                          // restore: entries first (spec), then roll the DB back to an earlier state
      if (mode !== 'nofence' && db.state === 'DELETING' && !outage && !journal.includes('E')) journal.push('E');
      epoch++; db.state = snaps[Math.floor(rnd() * snaps.length)].state;
    }
    step(Math.floor(rnd() * 2));
  }
  if (!outage && db.state === 'DELETING' && !journal.includes('E')) journal.push('E');                                // recovery writes a missing entry first
  const deleted = db.state === 'DELETING';
  const restoreTo = snaps[Math.floor(rnd() * snaps.length)];                                                          // restore to any earlier DB state
  const afterRestoreActive = restoreTo.state === 'ACTIVE';
  const purged = journal.includes('E');                                                                               // replay purges exactly ids with an entry
  return { badEntry, deleted, outage, purged, afterRestoreActive, told: told && deleted, liveRestoredPurged: purged && !deleted };
}
test('RS-05: restore fence (no stale entry), a told deletion is purged after any restore, recovery writes missing entries; telling the user before the entry is durable fails', () => {
  let toldAndRestoredActive = 0;
  for (let t = 0; t < 20000; t++) {
    const st = seed; const r = runDeletion('spec');
    assert.ok(!r.badEntry, 'an earlier-epoch attempt must never write an entry');
    if (r.deleted && !r.outage) assert.ok(r.purged, 'recovery must write a missing entry for a DELETING account');
    if (r.told) { assert.ok(r.purged, 'told deletion must be purged on replay'); if (r.afterRestoreActive) toldAndRestoredActive++; }
  }
  let nofenceBad = 0; seed = 777;
  for (let t = 0; t < 20000; t++) if (runDeletion('nofence').badEntry) nofenceBad++;
  assert.ok(nofenceBad > 0, 'non-vacuity: without the restore fence a stale worker writes an entry for a restored (live) account');
  assert.ok(toldAndRestoredActive > 0, 'non-vacuity: told deletions restored to a pre-step-1 state occur');
  let oldBad = 0; seed = 12345;
  for (let t = 0; t < 20000; t++) { const r = runDeletion('old'); if (r.told && !r.purged) oldBad++; }
  assert.ok(oldBad > 0, 'non-vacuity: telling the user before the entry is durable loses deletions');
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
