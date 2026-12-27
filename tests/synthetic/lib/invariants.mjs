// Independent reconciliation checker for the synthetic ledger. It reads only a plain snapshot (Ledger#snapshot) and
// recomputes everything from rows and counters, so it does not trust the code paths it checks. It returns drift
// records that name the counter that disagrees, and never repairs anything (the ledger is never edited).
// Invariant numbering follows issue #25 TD-07 (I1..I8). Provisional until #25 is merged.

const sum = (xs) => xs.reduce((a, b) => a + b, 0);

export function check(snap, { prev = null, floorStep } = {}) {
  if (floorStep === undefined && snap.published > 0) throw new Error('check(): pass floorStep once anything has been published (the I8 bound depends on it)');
  floorStep ??= 1;
  const v = [];
  const add = (id, counter, detail) => v.push({ id, counter, detail });
  const live = snap.ledger;

  // I1 account: lifetime = folded + live net (every commit, including mid-deletion)
  for (const a of Object.values(snap.accounts)) {
    const net = sum(live.filter((r) => r.accountId === a.id).map((r) => r.units));
    if (a.lifetime !== a.folded + net) add('I1', `account:${a.id}`, `lifetime ${a.lifetime} != folded ${a.folded} + live ${net}`);
  }
  // I2 group: total = folded + live net of rows attributed to the group
  for (const g of Object.values(snap.groups)) {
    const net = sum(live.filter((r) => r.groupId === g.id).map((r) => r.units));
    if (g.total !== g.folded + net) add('I2', `group:${g.id}`, `total ${g.total} != folded ${g.folded} + live ${net}`);
  }
  // I3 global internal exact total = sum over months of aggregate + pool + live
  const I = snap.global.gross - snap.global.corrected;
  const months = Object.entries(snap.months);
  const monthSum = sum(months.map(([, m]) => m.aggregate + m.pool + m.live));
  if (I !== monthSum) add('I3', 'global', `gross-corrected ${I} != months ${monthSum}`);
  // I4 structural
  const seen = new Set();
  for (const r of live) {
    const k = `${r.accountId}|${r.opId}`;
    if (seen.has(k)) add('I4', `op:${k}`, 'duplicate (account, op) in ledger');
    seen.add(k);
    if (r.kind === 'ADD' && !(Number.isInteger(r.units) && r.units > 0)) add('I4', `row:${r.id}`, 'ADD units must be a positive integer');
    if (r.kind === 'CORRECTION') {
      const orig = live.find((x) => x.id === r.corrects);
      if (!orig || orig.accountId !== r.accountId) add('I4', `row:${r.id}`, 'orphan or cross-account correction');
      else {
        const left = orig.units + sum(live.filter((x) => x.kind === 'CORRECTION' && x.corrects === orig.id).map((x) => x.units));
        if (left < 0) add('I4', `row:${orig.id}`, 'corrections exceed original');
      }
    }
  }
  const chunkKeys = new Set();
  for (const c of snap.chunks) { const k = `${c.month}#${c.seq}`; if (chunkKeys.has(k)) add('I4', `chunk:${k}`, 'duplicate fold chunk record'); chunkKeys.add(k); }
  if (snap.global.gross < 0 || snap.global.corrected < 0) add('I4', 'global', 'negative counter');
  // I5 monotone gross and corrected across observations
  if (prev && (snap.global.gross < prev.global.gross || snap.global.corrected < prev.global.corrected)) add('I5', 'global', 'gross/corrected decreased between observations');
  // I6 per month: accepted = live + aggregate + pool, and live equals the rows really present
  for (const [m, mo] of months) {
    if (mo.accepted !== mo.live + mo.aggregate + mo.pool) add('I6', `month:${m}`, 'accepted != live + aggregate + pool (units)');
    if (mo.acceptedRows !== mo.liveRows + mo.aggregateRows + mo.poolRows) add('I6', `month:${m}`, 'accepted != live + aggregate + pool (rows)');
    const rows = live.filter((r) => r.month === m);
    if (rows.length !== mo.liveRows || sum(rows.map((r) => r.units)) !== mo.live) add('I6', `month:${m}`, 'live counters disagree with ledger rows');
    if (mo.state === 'CLOSED' && rows.length) add('I6', `month:${m}`, 'CLOSED month still has detail rows');
  }
  // I7 each op contributes to Global once: one row per key, and gross equals the sum of ADD units ever accepted
  const addedEver = sum(months.map(([, m]) => m.accepted)); // net of corrections
  if (addedEver !== I) add('I7', 'global', `accepted-by-month ${addedEver} != internal total ${I}`);
  // I8 public bounds: monotone, never above floor_step(gross), never above internal total by more than corrections
  const P = snap.published;
  if (P > Math.floor(snap.global.gross / floorStep) * floorStep) add('I8', 'published', 'published above floor_step(gross)');
  // Finding F-01: #25 TD-07 I8 states `P - floor_step(I) <= corrected_units`, which is false once rounding applies
  // (gross 20, one unit corrected: P = 20, floor_step(I) = 10, excess 10 > 1). The sound bound rounds corrections up to a step.
  const allowed = Math.ceil(snap.global.corrected / floorStep) * floorStep;
  if (P - Math.floor(I / floorStep) * floorStep > allowed) add('I8', 'published', 'excess over internal total exceeds corrections (rounded up to a step)');
  if (prev && P < prev.published) add('I8', 'published', 'published value decreased');
  return v;
}

/** Ground-truth comparison: an external tally of what the server told clients it accepted. */
export function compareWithOracle(snap, oracle) {
  const v = [];
  const I = snap.global.gross - snap.global.corrected;
  if (I !== oracle.netUnits) v.push({ id: 'EXACTLY-ONCE', counter: 'global', detail: `internal ${I} != accepted by clients ${oracle.netUnits}` });
  for (const [id, units] of Object.entries(oracle.perAccount)) {
    const a = snap.accounts[id];
    if (a && a.lifetime !== units) v.push({ id: 'EXACTLY-ONCE', counter: `account:${id}`, detail: `lifetime ${a.lifetime} != accepted ${units}` });
  }
  for (const [id, units] of Object.entries(oracle.perGroup)) {
    const g = snap.groups[id];
    if (g && g.total !== units) v.push({ id: 'EXACTLY-ONCE', counter: `group:${id}`, detail: `group total ${g.total} != accepted ${units}` });
  }
  return v;
}

/** Public output must expose no per-person data. */
export const PUBLIC_KEYS = ['label', 'total'];
export function publicLeaks(view) {
  const extra = Object.keys(view).filter((k) => !PUBLIC_KEYS.includes(k));
  return extra.length ? [{ id: 'PUBLIC', counter: 'publicView', detail: `unexpected keys: ${extra.join(',')}` }] : [];
}
