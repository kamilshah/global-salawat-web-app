// Design verification for #25 TD-07 I5/I8a-d and TD-13 (Owner decision DL-21). Synthetic; no product code.
// Method: exhaustive enumeration of every event sequence up to length 7 over a small alphabet. The oracle recomputes
// G, C, I and the publication basis from the EVENT LOG alone, so it does not share state with the rule under test.
import test from 'node:test';
import assert from 'node:assert/strict';

const STEP = 3, fs = (x) => Math.floor(x / STEP) * STEP;
const EVENTS = [['add', 1], ['add', 2], ['add', 3], ['corr', 0, 1], ['corr', 0, 2], ['corr', -1, 1], ['pub']]; // corr index -1 = latest add

/** The rule under test: a batch publishes floor_step(I); a correction is accepted only up to the remaining units. */
function step(st, ev) {
  const s = { ...st, adds: st.adds.map((a) => ({ ...a })) };
  if (ev[0] === 'add') { s.adds.push({ u: ev[1], c: 0 }); s.G += ev[1]; }
  else if (ev[0] === 'corr') {
    const o = s.adds[ev[1] < 0 ? s.adds.length - 1 : ev[1]];
    if (o && ev[2] <= o.u - o.c) { o.c += ev[2]; s.C += ev[2]; }
  } else s.P = fs(s.G - s.C);
  return s;
}
/** Independent oracle: everything is re-derived from the log of events and the accept decisions it implies. */
function oracle(log) {
  let G = 0, C = 0, basis = null; const adds = [];
  for (const ev of log) {
    if (ev[0] === 'add') { adds.push({ u: ev[1], c: 0 }); G += ev[1]; }
    else if (ev[0] === 'corr') { const o = adds[ev[1] < 0 ? adds.length - 1 : ev[1]]; if (o && ev[2] <= o.u - o.c) { o.c += ev[2]; C += ev[2]; } }
    else basis = { G, C, I: G - C };
  }
  return { G, C, I: G - C, basis };
}
const old = (P, I, C) => P - fs(I) <= C;                       // the withdrawn I8 formula
let seen = { nodes: 0, oldViolated: 0, lowerTight: 0, upperTight: 0, decreased: 0, monotoneBreaksI8b: 0 };

function walk(st, log, depth) {
  const o = oracle(log); seen.nodes++;
  assert.ok(o.G >= 0 && o.C >= 0 && o.I === o.G - o.C && o.I >= 0, 'I5');
  for (const a of st.adds) assert.ok(a.c >= 0 && a.c <= a.u, 'remaining units never negative');
  if (st.P !== null) {
    const b = o.basis, dG = o.G - b.G, dC = o.C - b.C;
    assert.ok(st.P >= 0 && st.P % STEP === 0, 'I8a');
    assert.equal(st.P, fs(b.I), 'I8b');
    assert.ok(b.I - st.P >= 0 && b.I - st.P < STEP, 'I8b range');
    assert.ok(st.P <= fs(o.G), 'I8c');
    assert.ok(-dC <= o.I - st.P && o.I - st.P < dG + STEP, `I8d ${log}`);
    if (!old(st.P, o.I, o.C)) seen.oldViolated++;
    if (o.I - st.P === -dC && dC > 0) seen.lowerTight++;
    if (o.I - st.P === dG + STEP - 1 && dG > 0) seen.upperTight++;
  }
  if (depth === 7) return;
  for (const ev of EVENTS) {
    const nxt = step(st, ev);
    if (ev[0] === 'pub' && st.P !== null && nxt.P < st.P) { seen.decreased++; seen.monotoneBreaksI8b++; } // a monotone publisher would keep P_prev != floor_step(I_k): I8b broken
    walk(nxt, [...log, ev], depth + 1);
  }
}

test('I5 and I8a-d hold for every event sequence up to length 7 (exhaustive, step 3)', () => {
  walk({ G: 0, C: 0, P: null, adds: [] }, [], 0);
  assert.ok(seen.nodes > 900_000, `explored ${seen.nodes} states`);
});
test('the search is not vacuous: the withdrawn I8 formula is violated, both I8d bounds are attained, P can decrease, a monotone publisher breaks I8b', () => {
  assert.ok(seen.oldViolated > 0, 'withdrawn formula never violated?');
  assert.ok(seen.lowerTight > 0 && seen.upperTight > 0, 'I8d bounds never attained');
  assert.ok(seen.decreased > 0, 'P never decreased (DL-21)');
  assert.ok(seen.monotoneBreaksI8b > 0, 'monotone mutation not detected');
});
test("the Checker's counterexample: step 10, publish at I=10, correct 1 unit", () => {
  const S = 10, f = (x) => Math.floor(x / S) * S, P = f(10), I = 10 - 1, C = 1;
  assert.equal(P - f(I) <= C, false, 'old I8 (P - floor_step(I) <= C) fails');
  assert.ok(-C <= I - P && I - P < 0 + S, 'I8d holds');
});
