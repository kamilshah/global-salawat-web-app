// Design-verification (synthetic, serial, in-memory; NOT product tests). Spec: issue #25 section 6a "Window rule" (PB-18) and TD-07 I8 "stored step" (PB-19).
import test from 'node:test';
import assert from 'node:assert/strict';

let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

// ---- PB-18: window_cohort keyed by window id; a batch evaluates only the named window.
// Oracle: distinct accounts with >=1 event in window w, recomputed from the raw event log.
function runWindows(events, mode) {
  const cohort = new Map();            // window_id -> n   (spec: keep current and previous window only)
  const last = new Map();              // account -> last_window_id
  let withdrawn = 0, withdrawnWin = null;   // withdrawn rule: one integer, reset only when a batch runs
  const lastW = new Map();
  for (const [acct, w] of events) {
    if (mode === 'spec') {
      if (last.get(acct) !== w) { cohort.set(w, (cohort.get(w) ?? 0) + 1); last.set(acct, w); }
      for (const k of [...cohort.keys()]) if (k < w - 1) cohort.delete(k);
    } else {                           // withdrawn: counted once per account until a batch resets
      if (lastW.get(acct) !== withdrawnWin) { withdrawn++; lastW.set(acct, withdrawnWin); }
    }
  }
  return { cohort, withdrawn };
}
test('PB-18: spec cohort for window w equals the oracle even when batches are skipped; the reset-only-when-a-batch-runs rule does not', () => {
  let withdrawnWrong = 0;
  for (let t = 0; t < 3000; t++) {
    const events = []; const nAcc = 1 + Math.floor(rnd() * 4);
    for (let w = 0; w < 5; w++) for (let a = 0; a < nAcc; a++) if (rnd() < 0.5) for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) events.push([a, w]);
    const { cohort, withdrawn } = runWindows(events, 'spec');
    for (const w of [3, 4]) {            // windows still retained (current and previous)
      const oracle = new Set(events.filter(([, ww]) => ww === w).map(([a]) => a)).size;
      assert.equal(cohort.get(w) ?? 0, oracle, `window ${w}`);
    }
    // one account active in three consecutive windows is three single-contributor windows
    const solo = runWindows([[0, 0], [0, 1], [0, 2]], 'spec').cohort;
    assert.deepEqual([solo.get(1), solo.get(2)], [1, 1]);
    const w2 = runWindows(events, 'withdrawn').withdrawn;   // batches never ran: all five windows pooled
    if (w2 !== new Set(events.filter(([, ww]) => ww === 4).map(([a]) => a)).size) withdrawnWrong++;
    void withdrawn;
  }
  assert.ok(withdrawnWrong > 0, 'non-vacuity: the withdrawn rule must differ from the oracle somewhere');
});

// ---- PB-19: I8a-d evaluated with the step stored in publication_basis, not the current PUB_STEP.
const floorStep = (x, s) => Math.floor(x / s) * s;
test('PB-19: PUB_STEP changes between batches; I8a-d hold with the stored step and fail with the current one', () => {
  let storedViol = 0, currentViol = 0, steps = 0;
  for (let t = 0; t < 4000; t++) {
    let G = 0, C = 0, basis = null, step = 10;
    for (let i = 0; i < 12; i++) {
      const r = rnd();
      if (r < 0.5) G += 1 + Math.floor(rnd() * 9);
      else if (r < 0.7 && G - C > 0) C += 1;
      else if (r < 0.8) step = [5, 10, 20][Math.floor(rnd() * 3)];          // PUB_STEP changes (takes effect next batch)
      else { const I = G - C; basis = { G, C, I, P: floorStep(I, step), step }; }   // batch publishes
      if (!basis) continue; steps++;
      const I = G - C, dG = G - basis.G, dC = C - basis.C;
      const ok = (s) => basis.P >= 0 && basis.P % s === 0 && basis.P === floorStep(basis.I, s) && basis.P <= floorStep(G, s) && -dC <= I - basis.P && I - basis.P < dG + s;
      if (!ok(basis.step)) storedViol++;
      if (!ok(step)) currentViol++;
    }
  }
  assert.equal(storedViol, 0);
  assert.ok(currentViol > 0, 'non-vacuity: using the current step must raise false violations');
  assert.ok(steps > 10000);
});
