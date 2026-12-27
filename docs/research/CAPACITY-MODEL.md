# Usage and free-tier capacity model (issue #12)

**Status: Proposed engineering evidence. Not a forecast, not Owner-approved capacity, not a capacity claim.** Written by the Builder (Claude Code). A first independent Checker review of an earlier head (`37fadaf`) found no blockers and two major prose/completeness findings, addressed in this revision; no Checker verdict covers the current head. It buys, provisions and activates nothing, authorises no load test, plan change or spend, and uses no real data.

**Dependencies (both unmerged at the time of writing):** the **Documented** provider limits come from the provider-limits report `docs/research/PROVIDER-LIMITS.md` in open PR #63 (branch `claude/e0-11-provider-limits`; the file is only proposed in that PR, **not on `main`**), and the per-operation row estimates come from `docs/research/COUNT-WRITE-INTEGRITY.md` in open PR #64 (branch `claude/e0-14-count-write-integrity`; not on `main`). Recommended merge order: #63 and #64 before this PR, so the references resolve on `main`. If this PR merges first, those references are dangling until the others merge.

**Owner decisions this model must not contradict (issue #37):** first release adult-only (18+); no email provider or scheduler approved (OD-C); ADR-001 stack accepted for synthetic non-production use only (OD-A), local synthetic spike only (OD-B); backup retention working target **7 days** and RPO 15 min / RTO 4 h as provisional design targets (O-5; the earlier 30-day figure is superseded because 30-day Time Travel needs a paid plan, which is not approved); deletion journal in a second D1 database, design and local testing only (O-9 / Q6); idempotency-key expiry and the reduced post-fold record are Owner decisions O-3 / O-8 and are not modelled. A later batch may decrease a public total after a correction (C-024). Backup storage is not part of the 500 MB figure below and the model does not size Time Travel.

Everything below is arithmetic on **assumptions**. Nothing in it was measured on Cloudflare. Each number carries a label: **Documented** (provider page, see PR #63's provider-limits report, access date 2026-12-27), **Proposal** (taken from #12 as a planning assumption), **Estimate** (Builder assumption, replaceable) or **Unknown**.

## 1. How to reproduce

```
node docs/research/capacity-model/report.mjs      # regenerates every table in section 5
node --test docs/research/capacity-model/model.test.mjs
```

The model is `docs/research/capacity-model/model.mjs`. Changing an input there and re-running regenerates the tables. The tests check a hand-computed case (1,000 accounts, base profile) and the retry, busy-day and scaling rules.

## 2. Inputs

### 2.1 Usage profiles (Proposal; from #12, not Owner-approved forecasts)

| Input | Low | Base | High |
|---|---:|---:|---:|
| DAU as % of registered | 10% | 20% | 30% |
| Count increments per DAU per day | 20 | 50 | 100 |
| App sessions per DAU per day | 1 | 2 | 3 |
| Count-sync batches per DAU per day | 2 | 5 | 10 |
| API requests per DAU per day, excluding count-sync | 5 | 10 | 20 |
| Retry multiplier on count-sync requests | 1.0 | 1.2 | 2.0 |
| Peak simultaneous sessions as % of DAU | 1% | 3% | 10% |

Scale points: 100, 500, 1,000 and 5,000 registered accounts. Busy day multiplier 2x and burst multiplier 5x (both Proposal in #12; see section 6 on realism). Headroom target 60% of each daily quota (Proposal).

Sessions per DAU is shown as a column (DAU x sessions per DAU x day multiplier) but does not itself drive any quota: the model charges requests, and a session's requests are inside the "API requests per DAU" input and the session-check reads. Sign-in (auth) requests are shown in their own column. The auth library, its session reads/writes and its CPU are **Unknown**; the 23 ms "retired trial" sign-in CPU reading has no raw evidence and is **Unknown (unevidenced)**, not an input to this model.

### 2.2 Provider limits used (Documented, Free plan)

Workers 100,000 requests/day; D1 5,000,000 rows read/day and 100,000 rows written/day; D1 500 MB per database; Resend 100 emails/day (no provider is approved). Static asset requests are not counted against the Worker request quota. See the provider-limits report in PR #63 for sources.

### 2.3 Technical parameters (all Estimate or Unknown; the largest source of uncertainty)

| Parameter | Value | Label | Basis |
|---|---:|---|---|
| Rows written per new count batch | 5 | Estimate | PR #64 design: about 4 to 5 incl. index rows. Local SQLite, not D1 |
| Rows written per duplicate retry | 0 | Estimate | Duplicate hits `ON CONFLICT DO NOTHING`; how D1 counts skipped conflicts and rolled-back batches is **Unknown** |
| Rows read per count batch | 3 (+1 session read) = 4 | Estimate | Idempotency lookup and totals. PR #64's per-operation estimate is 4 to 6 reads for a new batch, so 4 is its low end; a sensitivity row shows 5 |
| Rows read per other API call | 10 (+1 session read) | Estimate | Indexed reads |
| Fresh sign-ins per DAU per day | 0.3 | Estimate | Sign-in method is not chosen |
| Requests / rows written per sign-in | 3 / 4 | Estimate | Auth library behaviour is Unknown |
| New accounts per day | 2% of registered | Estimate | Launch-period assumption; too high for steady state |
| Verification email per new account | 1 | Estimate | Only if an email-verification design is chosen |
| Email per sign-in | 0 (variant 1) | Estimate | 1 for an emailed-link design |
| Bytes per stored entry incl. indexes | 200 | Estimate | PR #63 report section 7 |
| Retention of individual entries | 180 days | Estimate | Placeholder; retention is an Owner and adviser decision (#15, Epic 1). Not the 7-day backup retention target |
| Share of a day's requests in the busiest hour | 15% | Estimate | |
| Abuse traffic | 20,000 unauthenticated, non-writing requests/day | Estimate | Separate scenario |
| Worker CPU per request | not modelled | **Unknown** | Needs measurement; see section 7 |
| D1 write duration | not modelled | **Unknown** | Single-threaded per database, throughput bounded by duration (PR #63 section 9) |

## 3. Formulas

- DAU = registered x DAU%.
- Increments/day = DAU x increments per DAU. An increment is **not** a row or a request.
- Unique batches = DAU x batches per DAU. Count-sync requests = unique batches x retry multiplier. Retries repeat the same idempotency key, so they add requests and reads but (Estimate) no rows written.
- Other API requests = DAU x API per DAU. Auth requests = DAU x sign-ins per DAU x requests per sign-in, itemised separately from the two above.
- Total Worker requests = count-sync + other + auth.
- Rows read = count-sync requests x (3 + 1) + other requests x (10 + 1).
- Rows written = unique batches x 5 + duplicate requests x 0 + sign-ins x 4.
- Email = registered x 2% x 1 + sign-ins x (email per sign-in).
- Storage = DAU x batches per DAU x 200 B x retention days (steady state at the normal-day rate), **entry rows only**: aggregates, audit/security rows, account and session rows and index overhead beyond the 200 B placeholder are not added; the busy day is not applied to storage.
- Reconciliation reads = unique batches x retention days (about N rows for one full reconciliation, PR #64), shown as a share of the daily read quota.
- Peak concurrent sessions = DAU x peak %. Peak-hour request rate = daily requests x 15% / 3,600. Burst = 5 x peak-hour rate.
- Busy day: multiply DAU-driven activity by 2. New-account email is not multiplied.

## 4. Reading the results

Tables are in section 5. The model does not include corrections (PR #64: about 5 writes and 6 + 2k reads each; corrections are expected to be rare and must occur before month-end per the Owner's rule, but their volume is Unknown), offline-sync queues beyond the retry multiplier, the deletion journal, monthly fold or backup/restore activity. "OVER" means above 100% of a quota; ">60%" means above the proposed headroom target.

## 5. Results (generated; every cell is an Estimate-based calculation, not a measurement)

### Normal day

| Registered | Profile | DAU | Sessions | Increments | Unique batches | Auth req | Worker req | D1 rows read | D1 rows written | Email | Peak concurrent | Req % | Writes % | Reads % | Email % | Dominant |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 100 | low | 10 | 10 | 200 | 20 | 9 | 79 | 630 | 112 | 2 | 0 | 0% | 0% | 0% | 2% | Email |
| 100 | base | 20 | 40 | 1,000 | 100 | 18 | 338 | 2,680 | 524 | 2 | 1 | 0% | 1% | 0% | 2% | Email |
| 100 | high | 30 | 90 | 3,000 | 300 | 27 | 1,227 | 9,000 | 1,536 | 2 | 3 | 1% | 2% | 0% | 2% | Email |
| 500 | low | 50 | 50 | 1,000 | 100 | 45 | 395 | 3,150 | 560 | 10 | 1 | 0% | 1% | 0% | 10% | Email |
| 500 | base | 100 | 200 | 5,000 | 500 | 90 | 1,690 | 13,400 | 2,620 | 10 | 3 | 2% | 3% | 0% | 10% | Email |
| 500 | high | 150 | 450 | 15,000 | 1,500 | 135 | 6,135 | 45,000 | 7,680 | 10 | 15 | 6% | 8% | 1% | 10% | Email |
| 1,000 | low | 100 | 100 | 2,000 | 200 | 90 | 790 | 6,300 | 1,120 | 20 | 1 | 1% | 1% | 0% | 20% | Email |
| 1,000 | base | 200 | 400 | 10,000 | 1,000 | 180 | 3,380 | 26,800 | 5,240 | 20 | 6 | 3% | 5% | 1% | 20% | Email |
| 1,000 | high | 300 | 900 | 30,000 | 3,000 | 270 | 12,270 | 90,000 | 15,360 | 20 | 30 | 12% | 15% | 2% | 20% | Email |
| 5,000 | low | 500 | 500 | 10,000 | 1,000 | 450 | 3,950 | 31,500 | 5,600 | 100 | 5 | 4% | 6% | 1% | 100% >60% | Email |
| 5,000 | base | 1,000 | 2,000 | 50,000 | 5,000 | 900 | 16,900 | 134,000 | 26,200 | 100 | 30 | 17% | 26% | 3% | 100% >60% | Email |
| 5,000 | high | 1,500 | 4,500 | 150,000 | 15,000 | 1,350 | 61,350 | 450,000 | 76,800 | 100 | 150 | 61% >60% | 77% >60% | 9% | 100% >60% | Email |

### 2x busy day

| Registered | Profile | DAU | Sessions | Increments | Unique batches | Auth req | Worker req | D1 rows read | D1 rows written | Email | Peak concurrent | Req % | Writes % | Reads % | Email % | Dominant |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 100 | low | 10 | 20 | 400 | 40 | 18 | 158 | 1,260 | 224 | 2 | 0 | 0% | 0% | 0% | 2% | Email |
| 100 | base | 20 | 80 | 2,000 | 200 | 36 | 676 | 5,360 | 1,048 | 2 | 1 | 1% | 1% | 0% | 2% | Email |
| 100 | high | 30 | 180 | 6,000 | 600 | 54 | 2,454 | 18,000 | 3,072 | 2 | 3 | 2% | 3% | 0% | 2% | D1 writes |
| 500 | low | 50 | 100 | 2,000 | 200 | 90 | 790 | 6,300 | 1,120 | 10 | 1 | 1% | 1% | 0% | 10% | Email |
| 500 | base | 100 | 400 | 10,000 | 1,000 | 180 | 3,380 | 26,800 | 5,240 | 10 | 3 | 3% | 5% | 1% | 10% | Email |
| 500 | high | 150 | 900 | 30,000 | 3,000 | 270 | 12,270 | 90,000 | 15,360 | 10 | 15 | 12% | 15% | 2% | 10% | D1 writes |
| 1,000 | low | 100 | 200 | 4,000 | 400 | 180 | 1,580 | 12,600 | 2,240 | 20 | 1 | 2% | 2% | 0% | 20% | Email |
| 1,000 | base | 200 | 800 | 20,000 | 2,000 | 360 | 6,760 | 53,600 | 10,480 | 20 | 6 | 7% | 10% | 1% | 20% | Email |
| 1,000 | high | 300 | 1,800 | 60,000 | 6,000 | 540 | 24,540 | 180,000 | 30,720 | 20 | 30 | 25% | 31% | 4% | 20% | D1 writes |
| 5,000 | low | 500 | 1,000 | 20,000 | 2,000 | 900 | 7,900 | 63,000 | 11,200 | 100 | 5 | 8% | 11% | 1% | 100% >60% | Email |
| 5,000 | base | 1,000 | 4,000 | 100,000 | 10,000 | 1,800 | 33,800 | 268,000 | 52,400 | 100 | 30 | 34% | 52% | 5% | 100% >60% | Email |
| 5,000 | high | 1,500 | 9,000 | 300,000 | 30,000 | 2,700 | 122,700 | 900,000 | 153,600 | 100 | 150 | 123% OVER | 154% OVER | 18% | 100% >60% | D1 writes |

### Largest registered-account count that keeps counted quotas at or under 60% (these estimates)

"Without email" assumes a sign-in design that sends no mail (no provider is approved). "With email" assumes one verification email per new account at the assumed 2% new accounts per day, against the Resend Free cap of 100 per day. Storage is included in both (180-day retention placeholder).

| Profile | Without email: normal day | Without email: 2x busy day | With email: normal day | With email: 2x busy day |
|---|---:|---:|---:|---:|
| low | 43,690 | 26,785 | 2,999 | 2,999 |
| base | 8,738 | 5,725 | 2,999 | 2,999 |
| high | 2,912 | 1,953 | 2,912 | 1,953 |

### Peak and burst arrival rate (normal day)

| Registered | Profile | Peak-hour req/s | Burst (5x) req/s | Peak-hour D1 write txn/s (approx.) |
|---:|---|---:|---:|---:|
| 100 | low | 0.00 | 0.02 | 0.001 |
| 100 | base | 0.01 | 0.07 | 0.004 |
| 100 | high | 0.05 | 0.26 | 0.013 |
| 500 | low | 0.02 | 0.08 | 0.004 |
| 500 | base | 0.07 | 0.35 | 0.021 |
| 500 | high | 0.26 | 1.28 | 0.063 |
| 1,000 | low | 0.03 | 0.16 | 0.008 |
| 1,000 | base | 0.14 | 0.70 | 0.042 |
| 1,000 | high | 0.51 | 2.56 | 0.125 |
| 5,000 | low | 0.16 | 0.82 | 0.042 |
| 5,000 | base | 0.70 | 3.52 | 0.208 |
| 5,000 | high | 2.56 | 12.78 | 0.625 |

### Reconciliation read cost (one full reconciliation reads about N rows, N = entries kept for the retention placeholder; PR #64; estimate)

| Registered | Profile | Entries kept N (normal day rate) | One full reconciliation, % of 5M daily reads |
|---:|---|---:|---:|
| 100 | low | 3,600 | 0% |
| 100 | base | 18,000 | 0% |
| 100 | high | 54,000 | 1% |
| 500 | low | 18,000 | 0% |
| 500 | base | 90,000 | 2% |
| 500 | high | 270,000 | 5% |
| 1,000 | low | 36,000 | 1% |
| 1,000 | base | 180,000 | 4% |
| 1,000 | high | 540,000 | 11% |
| 5,000 | low | 180,000 | 4% |
| 5,000 | base | 900,000 | 18% |
| 5,000 | high | 2,700,000 | 54% |

### Storage after retention (entry rows only, normal-day rate sustained for 180 days, all three profiles; estimate)

| Registered | Profile | Storage MB | % of 500 MB |
|---:|---|---:|---:|
| 100 | low | 0.7 | 0% |
| 100 | base | 3.4 | 1% |
| 100 | high | 10.3 | 2% |
| 500 | low | 3.4 | 1% |
| 500 | base | 17.2 | 3% |
| 500 | high | 51.5 | 10% |
| 1,000 | low | 6.9 | 1% |
| 1,000 | base | 34.3 | 7% |
| 1,000 | high | 103.0 | 21% |
| 5,000 | low | 34.3 | 7% |
| 5,000 | base | 171.7 | 34% |
| 5,000 | high | 515.0 | 103% |

### Sensitivity (base profile, normal day): share of the tightest quota, excluding email and storage, and email shown separately

| Input changed | 1,000: tightest quota | 1,000: email | 5,000: tightest quota | 5,000: email |
|---|---:|---:|---:|---:|
| none (reference) | 5% | 20% | 26% | 100% |
| rows read per count batch 3 -> 5 (PR #64 range is 4 to 6 incl. session read) | 5% | 20% | 26% | 100% |
| rows written per new batch 5 -> 3 | 3% | 20% | 17% | 100% |
| rows written per new batch 5 -> 8 | 8% | 20% | 41% | 100% |
| sign-ins per DAU-day 0.3 -> 1.0 | 6% | 20% | 29% | 100% |
| rows read per other API call 10 -> 50 | 5% | 20% | 26% | 100% |
| emailed-link sign-in (1 email per sign-in) | 5% | 80% | 26% | 400% |
| new accounts per day 2% -> 0.5% | 5% | 5% | 26% | 25% |
| batches per DAU-day 5 -> 1 (client coalescing) | 2% | 20% | 12% | 100% |
| high profile (reference for comparison) | 15% | 20% | 77% | 100% |

### Abuse scenario (separate from product use)

Assumed 20,000 unauthenticated, non-writing requests per day (estimate). They consume the shared Worker request quota only (20% of 100,000).

| Registered | Profile | Product req % (normal) | Product + abuse req % (normal) | Product + abuse req % (2x busy day) |
|---:|---|---:|---:|---:|
| 100 | low | 0% | 20% | 20% |
| 100 | base | 0% | 20% | 21% |
| 100 | high | 1% | 21% | 22% |
| 500 | low | 0% | 20% | 21% |
| 500 | base | 2% | 22% | 23% |
| 500 | high | 6% | 26% | 32% |
| 1,000 | low | 1% | 21% | 22% |
| 1,000 | base | 3% | 23% | 27% |
| 1,000 | high | 12% | 32% | 45% |
| 5,000 | low | 4% | 24% | 28% |
| 5,000 | base | 17% | 37% | 54% |
| 5,000 | high | 61% | 81% | 143% |


## 6. What the model says, and how far to trust it

1. **At 100 to 1,000 registered accounts every daily Worker and D1 quota stays far below 60%** in all three profiles on a normal day and on a 2x busy day (tightest: high profile at 1,000 accounts, about 15% of D1 writes on a normal day and 31% on a 2x busy day). This holds across the sensitivity cases tried, which include writing 8 rows per batch instead of 5. One full reconciliation read at 1,000 accounts is at most about 11% of the daily read quota (high profile, 180-day retention).
2. **D1 rows written is the tightest of the Worker and D1 quotas**, then Worker requests; reads are not close **for the count path**, but see item 9 for reconciliation. This agrees with the arithmetic in the provider-limits report. Reducing batches per user (client-side coalescing) is the strongest lever on writes. Note: because the 5,000-account base profile sends 100 emails a day against a Resend Free cap of 100, the email design is at exactly 100% of that cap, leaving zero headroom, not merely "reaching" it.
3. **At 5,000 registered accounts the high profile exceeds the 60% target** on requests (61%) and writes (77%) on a normal day and goes **over** on a 2x busy day. Options for the Owner, not decisions: reduce batches per user, accept a lower profile, or consider a paid plan. Nothing is upgraded here.
4. **Email is the first wall if an email-verification or emailed-link design is chosen and the 2% new-accounts-per-day launch assumption holds.** At 5,000 accounts that alone reaches exactly 100% of the 100 per day Resend Free cap (zero headroom, and above the 60% target); an emailed-link sign-in design makes it worse (sensitivity table). If no mail is sent, email drops out. No provider is approved (OD-C in #37), so this is a design input, not a finding about a provider.
5. **Storage is a retention question, not a daily quota.** At 5,000 accounts in the high profile with 180-day retention the estimate passes 500 MB. Retention is not decided.
6. **Abuse** consumes only the Worker request quota in the scenario modelled. 20,000 requests/day adds 20 points of the 100,000 quota; abuse that writes, or that is much larger, is not modelled. Rate limits are a separate design task (E0-G, #73).
7. **Multipliers.** The 2x busy day is plausible for a religious-calendar service and is treated as **conservative for ordinary days and speculative for Ramadan nights**, when a much sharper peak is plausible but unevidenced. The 5x burst is **speculative**: with these inputs it gives under 13 requests per second at 5,000 accounts, which is far below any documented limit, but burst behaviour of the single-threaded database under real durations is Unknown.
8. **Storage and the sign-in-free maximum.** The storage table covers entry rows only. The "without email, normal day" maximum of 43,690 accounts for the low profile is bounded by **storage on the 180-day placeholder retention** (60% of 500 MB at 7,200 bytes per account), not by a daily quota; it is a retention artefact, not a capacity claim.
9. **Reconciliation.** A full reconciliation reads about N rows (PR #64). Under the 180-day placeholder, 5,000 accounts in the high profile hold about 2.7 million entries, so one full scan is about 54% of the Free daily read quota (18% for the base profile). At 1,000 accounts it is at most about 11%. Reconciliation therefore needs an incremental or off-peak design before the largest scale points; this is a design input, not a decision.
10. **What most affects the result:** batches per user per day, rows written per batch (including how D1 counts index, trigger and conflict rows), the retry multiplier, whether the sign-in design sends email, and retention. Per-increment cost does not matter if increments are batched.

## 7. Not established (Unknown) and what would establish it

| Unknown | Way to resolve | Authorised now? |
|---|---|---|
| Worker CPU per request (p95 target under 7 ms, p99 under 9 ms) | Measure CPU separately from wall-clock; local runs are not representative of Cloudflare CPU; remote needs Owner approval (#37 OD-B limits spikes to local) | Local only |
| Rows written/read as D1 counts them | A Cloudflare-side test on a throwaway database | **No.** Owner approval required |
| Auth library cost and behaviour | Local measurement, then Owner-approved remote check | Local only |
| Real DAU%, sessions, batches | None before launch; revise from observed synthetic or real-user testing | n/a |
| Behaviour at quota exhaustion in a batch | PR #64 documents the safe-degradation design; D1 behaviour is untested | No remote |

## 8. Recommended planning profile (advice; Owner approval remains required)

For planning the first real-user testing and the first launch window, use **the base profile at 1,000 registered accounts as the working case and the high profile at 1,000 as the stress case**. Both sit well inside the 60% headroom target on normal and 2x busy days under these estimates. **5,000 accounts is not supported by this model at the high profile** without design changes or a paid plan, and at the base profile with an email-verification design it already sits at 100% of the Resend Free daily cap (maximum 2,999 accounts at 60% under the 2% new-accounts assumption), so it is not supported there either unless no mail is sent, and the Ramadan 2027 case in #17 should be tested against it, not assumed. This is a planning recommendation, not approved capacity, and it does not authorise any load test, paid service or production activity.

Safe degraded mode, restated from #12: when a quota is exhausted the count API must return a clear, retryable error and never report success for an unrecorded count (see PR #64 for the design and local evidence).

## 9. Limits

Spreadsheet-style estimates only. No load test, no Cloudflare resource, no measurement of CPU or D1 row counts. Estimates change when #13's local run and #14's schema produce numbers. Provider limits were re-checked against the official Cloudflare and Resend pages on 2026-12-27 (Workers 100,000 requests/day and 10 ms CPU; D1 Free 5M rows read/day, 100,000 rows written/day, 500 MB per database; Resend Free 100/day and 3,000/month); other hosts were not needed. The tables above must be regenerated, not edited by hand.
