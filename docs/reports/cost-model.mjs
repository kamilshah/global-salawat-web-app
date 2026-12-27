// Cost and capacity model for Global Salawat (issue #12 inputs, mission scale points). PROPOSED, not approved.
// Run: node docs/reports/cost-model.mjs   (prints Markdown; no dependencies; no network; no purchase implied)
//
// Sourced (Cloudflare docs, accessed 2026-12-27): Workers Free 100,000 requests/day, 10 ms CPU, static assets free;
// Workers Paid $5/month, 10M requests then $0.30/M, 30M CPU-ms then $0.02/M CPU-ms; D1 Free 5M rows read/day,
// 100,000 rows written/day, 5 GB total / 500 MB per database; D1 Paid 25B reads then $0.001/M, 50M writes then $1.00/M,
// 5 GB then $0.75/GB-month; no D1 egress charge; Time Travel 7 days Free / 30 days Paid.
// ESTIMATES (unmeasured; to be replaced by measurement, see below): rows written/read per operation, CPU per request,
// bytes per row, usage profile. They are labelled "est" and drive every number below.
const SRC = {
  freeReqDay: 100_000, freeReadsDay: 5_000_000, freeWritesDay: 100_000, freeStorageMB: 500, freeCpuMs: 10,
  paid: { base: 5, reqIncM: 10, reqPerM: 0.30, cpuIncMs: 30e6, cpuPerMms: 0.02, readsIncM: 25_000, readsPerM: 0.001, writesIncM: 50, writesPerM: 1.0, storIncGB: 5, storPerGB: 0.75 },
};
// CPU: cpuMsPerRequest is an AVERAGE ESTIMATE used only for the Paid-plan CPU-ms bill and the daily total. It does NOT show that every
// invocation stays under the Free plan's 10 ms per-invocation limit: that is UNPROVEN and needs per-operation measurement (sign-in, accept,
// correct, publish, fold chunk, deletion chunk, session renewal) at p95 and p99 on the real runtime. Daily quota arithmetic and per-invocation
// feasibility are separate questions; this file only does the former.
// Baseline: the operation counts were first derived from #25 revision 7. #25 is now at revision 8; the classification of which estimates are
// unchanged, changed or need recalculation is in docs/reports/03-architecture-and-cost.md section 6. Nothing here is measured.
const EST = { // per-operation amplification, derived from the #25 design (rev 7 baseline, rev 8 reviewed); unmeasured
  writesPerAccept: 9, writesPerAcceptGroup: 10, readsPerAccept: 6, readsPerReplay: 3,
  readsPerApi: 3, writesPerSession: 1, cpuMsPerRequest: 7, bytesPerSubmissionPeak: 450, bytesPerAccount: 800,
  foldWritesPerRow: 4, foldReadsPerRow: 3, emailPerDau: 0.03, groupShare: 0.3, publicViewsPerDau: 1,
};
const PROFILES = { // per DAU per day; from #12 (low / base / high-stress)
  low: { batches: 2, retry: 1.0, api: 5, sessions: 1 },
  base: { batches: 5, retry: 1.2, api: 10, sessions: 2 },
  high: { batches: 10, retry: 2.0, api: 20, sessions: 3 },
};
const SCALES = [['pilot', 25], ['100', 100], ['1,000', 1000], ['10,000', 10_000], ['100,000', 100_000]];
const DAYS = 30;

export function model(dau, p, busy = 1) {
  const D = dau * busy; const syncReq = D * p.batches * p.retry; const otherReq = D * p.api; const pub = D * EST.publicViewsPerDau;
  const requests = syncReq + otherReq + pub; // static assets are free and excluded
  const accepted = D * p.batches; const replays = D * p.batches * (p.retry - 1);
  const wAccept = accepted * ((1 - EST.groupShare) * EST.writesPerAccept + EST.groupShare * EST.writesPerAcceptGroup);
  const writes = wAccept + D * p.sessions * EST.writesPerSession + (accepted * DAYS * EST.foldWritesPerRow) / DAYS; // fold amortised over the month
  const reads = accepted * EST.readsPerAccept + replays * EST.readsPerReplay + otherReq * EST.readsPerApi + pub + (accepted * DAYS * EST.foldReadsPerRow) / DAYS;
  const registered = dau / 0.2;
  const storageMB = (accepted * DAYS * EST.bytesPerSubmissionPeak + registered * EST.bytesPerAccount) / 1e6;
  return { requests, writes, reads, storageMB, cpuMsDay: requests * EST.cpuMsPerRequest, emails: D * EST.emailPerDau, accepted };
}
export function paidMonthly(m) {
  const P = SRC.paid; const r = m.requests * DAYS; const cpu = m.cpuMsDay * DAYS; const rd = m.reads * DAYS; const wr = m.writes * DAYS;
  const parts = { base: P.base, requests: Math.max(0, r / 1e6 - P.reqIncM) * P.reqPerM, cpu: Math.max(0, cpu - P.cpuIncMs) / 1e6 * P.cpuPerMms,
    d1reads: Math.max(0, rd / 1e6 - P.readsIncM) * P.readsPerM, d1writes: Math.max(0, wr / 1e6 - P.writesIncM) * P.writesPerM, storage: Math.max(0, m.storageMB / 1000 - P.storIncGB) * P.storPerGB };
  return { ...parts, total: Object.values(parts).reduce((a, b) => a + b, 0) };
}
const f = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : n.toFixed(0));
const pct = (n, cap) => `${Math.round((n / cap) * 100)}%`;

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('| DAU | profile | requests/day | D1 writes/day (% of free) | D1 reads/day (% of free) | storage MB (% of 500) | quota/capacity check only (daily requests, reads, writes; cumulative storage; email; busy day 2x, 60% target; CPU per invocation NOT assessed) | Paid est. USD/month (base case parts) |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const [label, dau] of SCALES) for (const [name, p] of Object.entries(PROFILES)) {
    const m = model(dau, p); const b = model(dau, p, 2); const c = paidMonthly(m);
    const hit = []; if (b.requests > 0.6 * SRC.freeReqDay) hit.push('requests'); if (b.writes > 0.6 * SRC.freeWritesDay) hit.push('writes'); if (b.reads > 0.6 * SRC.freeReadsDay) hit.push('reads'); if (m.storageMB > 0.6 * SRC.freeStorageMB) hit.push('storage'); if (b.emails > 60) hit.push('email(100/day free)');
    console.log(`| ${label} | ${name} | ${f(m.requests)} (${pct(m.requests, SRC.freeReqDay)}) | ${f(m.writes)} (${pct(m.writes, SRC.freeWritesDay)}) | ${f(m.reads)} (${pct(m.reads, SRC.freeReadsDay)}) | ${m.storageMB.toFixed(0)} (${pct(m.storageMB, SRC.freeStorageMB)}) | ${hit.length ? 'EXCEEDS 60%: ' + hit.join(', ') : 'within quota/capacity screen'} | ${c.total.toFixed(2)} |`);
  }
  const m = model(100_000, PROFILES.base); const c = paidMonthly(m);
  console.log('\nNote: 7 ms CPU/request is an average estimate; per-invocation CPU headroom against the Free 10 ms limit is UNPROVEN. Row counts are unmeasured estimates.');
  console.log('\nBreakdown, 100,000 DAU base case:', Object.entries(c).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
  const h = paidMonthly(model(100_000, PROFILES.high, 2)); console.log('Breakdown, 100,000 DAU high profile on a 2x busy day (monthly if sustained):', Object.entries(h).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
}
