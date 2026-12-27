// Issue #12 capacity model. Pure arithmetic on stated inputs. Nothing here is measured.
// Every technical parameter is an ESTIMATE or UNKNOWN placeholder (see TECH). Not Owner-approved.

export const SCALES = [100, 500, 1000, 5000];

// From issue #12 (proposed planning assumptions, not forecasts).
export const PROFILES = {
  low:  { dauPct: 0.10, incPerDau: 20,  sessionsPerDau: 1, batchesPerDau: 2,  apiPerDau: 5,  retryMult: 1.0, peakConcPct: 0.01 },
  base: { dauPct: 0.20, incPerDau: 50,  sessionsPerDau: 2, batchesPerDau: 5,  apiPerDau: 10, retryMult: 1.2, peakConcPct: 0.03 },
  high: { dauPct: 0.30, incPerDau: 100, sessionsPerDau: 3, batchesPerDau: 10, apiPerDau: 20, retryMult: 2.0, peakConcPct: 0.10 },
};

// Documented limits (Free plan), see the provider-limits report `docs/research/PROVIDER-LIMITS.md` (open PR #63, branch claude/e0-11-provider-limits; NOT on main until that PR merges). Access date 2026-12-27.
export const LIMITS = {
  workerReqPerDay: 100000,   // Workers Free, documented
  d1WritesPerDay: 100000,    // D1 Free rows written, documented
  d1ReadsPerDay: 5000000,    // D1 Free rows read, documented
  d1DbBytes: 500 * 1024 * 1024, // D1 Free per database, documented
  emailPerDay: 100,          // Resend Free per day, documented (no provider approved)
};

// ESTIMATES (E) and UNKNOWNS (U). Replace with measurements when they exist.
export const TECH = {
  rowsWrittenPerNewBatch: 5,     // E: from PR #64 design, about 4 to 5 incl. index rows; local SQLite, not D1
  rowsWrittenPerDuplicate: 0,    // E: duplicate retry hits ON CONFLICT DO NOTHING; D1 counting of skipped conflicts is U
  rowsReadPerBatch: 3,           // E: idempotency lookup plus totals
  rowsReadPerOtherApi: 10,       // E: indexed reads, "20 rows" order of magnitude in the #11 report
  sessionCheckReads: 1,          // E: one session row read per authenticated request (auth library behaviour U)
  signInsPerDauDay: 0.3,         // E: share of DAU needing a fresh sign-in per day
  requestsPerSignIn: 3,          // E
  rowsWrittenPerSignIn: 4,       // E: session plus verification rows (auth library U)
  newAccountsPerDayPct: 0.02,    // E: of registered accounts per day (launch-period assumption)
  emailsPerNewAccount: 1,        // E: verification mail, only if an emailed-link/verify design is chosen (no provider approved)
  emailsPerSignIn: 0,            // E: 0 for password or passkey designs; 1 for an emailed-link design (shown as variant)
  bytesPerEntry: 200,            // E: entry row incl. index overhead
  retentionDays: 180,            // E: placeholder, retention is an Owner/adviser decision (#15, Epic 1 #34)
  peakHourShare: 0.15,           // E: share of a day's requests in the busiest hour
  busyDayMult: 2,                // proposal in #12
  burstMult: 5,                  // proposal in #12
  abuseRequestsPerDay: 20000,    // E: separate abuse scenario, unauthenticated, non-writing
  headroomTarget: 0.60,          // proposal in #12
};

export function model(registered, p, t = TECH, dayMult = 1) {
  const dau = registered * p.dauPct;
  const increments = dau * p.incPerDau * dayMult;
  const uniqueBatches = dau * p.batchesPerDau * dayMult;
  const syncReq = uniqueBatches * p.retryMult;
  const dupReq = syncReq - uniqueBatches;
  const otherReq = dau * p.apiPerDau * dayMult;
  const signIns = dau * t.signInsPerDauDay * dayMult;
  const authReq = signIns * t.requestsPerSignIn;
  const totalReq = syncReq + otherReq + authReq;
  const reads = syncReq * (t.rowsReadPerBatch + t.sessionCheckReads)
              + otherReq * (t.rowsReadPerOtherApi + t.sessionCheckReads);
  const writes = uniqueBatches * t.rowsWrittenPerNewBatch + dupReq * t.rowsWrittenPerDuplicate
               + signIns * t.rowsWrittenPerSignIn;
  const newAccounts = registered * t.newAccountsPerDayPct;
  const email = newAccounts * t.emailsPerNewAccount + signIns * t.emailsPerSignIn;
  const storageBytes = dau * p.batchesPerDau * t.bytesPerEntry * t.retentionDays; // steady-state entries kept for retentionDays, base daily rate
  const sessions = dau * p.sessionsPerDau * dayMult;
  const reconReads = uniqueBatches * t.retentionDays; // one full reconciliation reads about N rows (PR #64); N = entries kept at this day's rate
  const peakConc = dau * p.peakConcPct;
  const peakRps = totalReq * t.peakHourShare / 3600;
  const burstRps = peakRps * t.burstMult;
  return { registered, dau, sessions, reconReads, increments, uniqueBatches, syncReq, otherReq, authReq, totalReq,
           reads, writes, email, storageBytes, peakConc, peakRps, burstRps,
           pctReq: totalReq / LIMITS.workerReqPerDay, pctWrites: writes / LIMITS.d1WritesPerDay,
           pctReads: reads / LIMITS.d1ReadsPerDay, pctEmail: email / LIMITS.emailPerDay,
           pctStorage: storageBytes / LIMITS.d1DbBytes, pctRecon: reconReads / LIMITS.d1ReadsPerDay };
}

export function dominant(m) {
  const q = { 'Worker requests': m.pctReq, 'D1 writes': m.pctWrites, 'D1 reads': m.pctReads, 'Email': m.pctEmail }; // daily quotas only; storage is a retention question, reported separately
  return Object.entries(q).sort((a, b) => b[1] - a[1])[0];
}

export function worstShare(m, { email = true, storage = true } = {}) {
  return Math.max(m.pctReq, m.pctWrites, m.pctReads, email ? m.pctEmail : 0, storage ? m.pctStorage : 0);
}

// Largest registered-account count at which every counted quota stays at or under `target` of its allowance.
export function maxScale(p, t = TECH, dayMult = 1, target = TECH.headroomTarget, opts = {}) {
  let lo = 0, hi = 1e7;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (worstShare(model(mid, p, t, dayMult), opts) <= target) lo = mid; else hi = mid;
  }
  return Math.floor(lo);
}
