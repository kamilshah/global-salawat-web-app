import { SCALES, PROFILES, TECH, LIMITS, model, dominant, maxScale, worstShare } from './model.mjs';
const f = (n) => Math.round(n).toLocaleString('en-GB');
const pc = (x) => (x * 100).toFixed(0) + '%';
const mark = (x) => (x > 1 ? ' OVER' : x > TECH.headroomTarget ? ' >60%' : '');
const out = [];
for (const [day, mult] of [['Normal day', 1], ['2x busy day', 2]]) {
  out.push(`### ${day}\n`);
  out.push('| Registered | Profile | DAU | Sessions | Increments | Unique batches | Auth req | Worker req | D1 rows read | D1 rows written | Email | Peak concurrent | Req % | Writes % | Reads % | Email % | Dominant |');
  out.push('|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const n of SCALES) for (const [name, p] of Object.entries(PROFILES)) {
    const m = model(n, p, TECH, mult), d = dominant(m);
    out.push(`| ${f(n)} | ${name} | ${f(m.dau)} | ${f(m.sessions)} | ${f(m.increments)} | ${f(m.uniqueBatches)} | ${f(m.authReq)} | ${f(m.totalReq)} | ${f(m.reads)} | ${f(m.writes)} | ${f(m.email)} | ${f(m.peakConc)} | ${pc(m.pctReq)}${mark(m.pctReq)} | ${pc(m.pctWrites)}${mark(m.pctWrites)} | ${pc(m.pctReads)}${mark(m.pctReads)} | ${pc(m.pctEmail)}${mark(m.pctEmail)} | ${d[0]} |`);
  }
  out.push('');
}
out.push('### Largest registered-account count that keeps counted quotas at or under 60% (these estimates)\n');
out.push('"Without email" assumes a sign-in design that sends no mail (no provider is approved). "With email" assumes one verification email per new account at the assumed 2% new accounts per day, against the Resend Free cap of 100 per day. Storage is included in both (180-day retention placeholder).\n');
out.push('| Profile | Without email: normal day | Without email: 2x busy day | With email: normal day | With email: 2x busy day |');
out.push('|---|---:|---:|---:|---:|');
for (const [name, p] of Object.entries(PROFILES)) out.push(`| ${name} | ${f(maxScale(p, TECH, 1, 0.6, { email: false }))} | ${f(maxScale(p, TECH, 2, 0.6, { email: false }))} | ${f(maxScale(p, TECH, 1))} | ${f(maxScale(p, TECH, 2))} |`);
out.push('');
out.push('### Peak and burst arrival rate (normal day)\n');
out.push('| Registered | Profile | Peak-hour req/s | Burst (5x) req/s | Peak-hour D1 write txn/s (approx.) |');
out.push('|---:|---|---:|---:|---:|');
for (const n of SCALES) for (const [name, p] of Object.entries(PROFILES)) {
  const m = model(n, p); const wtx = m.uniqueBatches * TECH.peakHourShare / 3600;
  out.push(`| ${f(n)} | ${name} | ${m.peakRps.toFixed(2)} | ${m.burstRps.toFixed(2)} | ${wtx.toFixed(3)} |`);
}
out.push('');
out.push('### Reconciliation read cost (one full reconciliation reads about N rows, N = entries kept for the retention placeholder; PR #64; estimate)\n');
out.push('| Registered | Profile | Entries kept N (normal day rate) | One full reconciliation, % of 5M daily reads |');
out.push('|---:|---|---:|---:|');
for (const n of SCALES) for (const [name, p] of Object.entries(PROFILES)) { const m = model(n, p); out.push(`| ${f(n)} | ${name} | ${f(m.reconReads)} | ${pc(m.pctRecon)}${mark(m.pctRecon)} |`); }
out.push('');
out.push('### Storage after retention (entry rows only, normal-day rate sustained for ' + TECH.retentionDays + ' days, all three profiles; estimate)\n');
out.push('| Registered | Profile | Storage MB | % of 500 MB |');
out.push('|---:|---|---:|---:|');
for (const n of SCALES) for (const [name, p] of Object.entries(PROFILES)) {
  const m = model(n, p); out.push(`| ${f(n)} | ${name} | ${(m.storageBytes / 1048576).toFixed(1)} | ${pc(m.pctStorage)} |`);
}
out.push('');
// Sensitivity: base profile at 1,000 and 5,000, one parameter at a time.
out.push('### Sensitivity (base profile, normal day): share of the tightest quota, excluding email and storage, and email shown separately\n');
out.push('| Input changed | 1,000: tightest quota | 1,000: email | 5,000: tightest quota | 5,000: email |');
out.push('|---|---:|---:|---:|---:|');
const row = (label, t, p = PROFILES.base) => { const cells = [1000, 5000].flatMap(n => { const m = model(n, p, t); return [pc(worstShare(m, { email: false, storage: false })), pc(m.pctEmail)]; }); out.push(`| ${label} | ${cells.join(' | ')} |`); };
const variants = [
  ['none (reference)', {}],
  ['rows read per count batch 3 -> 5 (PR #64 range is 4 to 6 incl. session read)', { rowsReadPerBatch: 5 }],
  ['rows written per new batch 5 -> 3', { rowsWrittenPerNewBatch: 3 }],
  ['rows written per new batch 5 -> 8', { rowsWrittenPerNewBatch: 8 }],
  ['sign-ins per DAU-day 0.3 -> 1.0', { signInsPerDauDay: 1.0 }],
  ['rows read per other API call 10 -> 50', { rowsReadPerOtherApi: 50 }],
  ['emailed-link sign-in (1 email per sign-in)', { emailsPerSignIn: 1 }],
  ['new accounts per day 2% -> 0.5%', { newAccountsPerDayPct: 0.005 }],
];
for (const [label, o] of variants) row(label, { ...TECH, ...o });
row('batches per DAU-day 5 -> 1 (client coalescing)', TECH, { ...PROFILES.base, batchesPerDau: 1 });
row('high profile (reference for comparison)', TECH, PROFILES.high);
out.push('');
// Abuse
out.push('### Abuse scenario (separate from product use)\n');
out.push(`Assumed ${f(TECH.abuseRequestsPerDay)} unauthenticated, non-writing requests per day (estimate). They consume the shared Worker request quota only (${pc(TECH.abuseRequestsPerDay / LIMITS.workerReqPerDay)} of 100,000).\n`);
out.push('| Registered | Profile | Product req % (normal) | Product + abuse req % (normal) | Product + abuse req % (2x busy day) |');
out.push('|---:|---|---:|---:|---:|');
for (const n of SCALES) for (const [name, p] of Object.entries(PROFILES)) { const m = model(n, p); out.push(`| ${f(n)} | ${name} | ${pc(m.pctReq)} | ${pc(m.pctReq + TECH.abuseRequestsPerDay / LIMITS.workerReqPerDay)} | ${pc(model(n, p, TECH, 2).pctReq + TECH.abuseRequestsPerDay / LIMITS.workerReqPerDay)} |`); }
console.log(out.join('\n'));
