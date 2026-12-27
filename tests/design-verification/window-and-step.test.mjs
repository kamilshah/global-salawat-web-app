// Design-verification (synthetic, serial, in-memory; NOT product tests). Spec: issue #25 section 6a "Cohort rule" (PB-18) and TD-07 I8 "stored step" (PB-19).
import test from 'node:test';
import assert from 'node:assert/strict';

let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

// ---- PB-18: period cohort = distinct accounts since the last SUCCESSFUL publication (#25 section 6a "Cohort rule").
// Oracle: distinct accounts with >=1 event since the last successful publish, recomputed from the raw event log.
function runPeriods(steps, mode, k) {
  let n = 0, period = 0; const last = new Map(); const log = []; const out = [];
  for (const st of steps) {
    if (st.ev) {
      const [acct] = st.ev; log.push(acct);
      if (mode === 'count-every-event') n++;
      else if (last.get(acct) !== period) { n++; last.set(acct, period); }   // spec: once per account per period
    } else {                                                                   // batch at a boundary
      const oracle = new Set(log).size;
      out.push([n, oracle]);
      const pass = (mode === 'spec-gate-on-oracle' ? oracle : n) >= k;
      if (pass) { period++; n = 0; log.length = 0; }
      else if (mode === 'reset-every-boundary') { n = 0; last.clear(); period++; }
    }
  }
  return out;
}
test('PB-18: cohort equals the raw-log oracle across skipped batches; count-every-event and reset-every-boundary rules do not', () => {
  const wrong = { 'count-every-event': 0, 'reset-every-boundary': 0 };
  for (let t = 0; t < 3000; t++) {
    const steps = []; const nAcc = 1 + Math.floor(rnd() * 4), k = 2 + Math.floor(rnd() * 2);
    for (let w = 0; w < 6; w++) { for (let a = 0; a < nAcc; a++) if (rnd() < 0.5) for (let c = 1 + Math.floor(rnd() * 3); c > 0; c--) steps.push({ ev: [a] }); steps.push({}); }
    for (const [n, o] of runPeriods(steps, 'spec', k)) assert.equal(n, o);
    for (const m of Object.keys(wrong)) if (runPeriods(steps, m, k).some(([n, o]) => n !== o)) wrong[m]++;
  }
  for (const m of Object.keys(wrong)) assert.ok(wrong[m] > 0, `non-vacuity: ${m} must differ from the oracle somewhere`);
  // one account active over six boundaries never forms a k=2 cohort
  const solo = []; for (let w = 0; w < 6; w++) { solo.push({ ev: [0] }, {}); }
  assert.ok(runPeriods(solo, 'spec', 2).every(([n]) => n === 1));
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
