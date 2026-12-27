# Architecture and provider comparison, and cost and capacity model

> _AI-written (Claude Code, Builder/analyst role, 2026-12-27). **Proposed. Not an Owner decision, not a Checker report, and not an approval.** Nothing here marks any issue Ready or authorises implementation, spend, deployment, provisioning or real data._

## 1. Scope and honesty
Owner decision OD-A (comment on #37): the ADR-001 stack (Workers, static assets, D1, Hono, React, Vite, TypeScript) is accepted **for synthetic non-production implementation only**; not production, not spend. This paper supplies evidence for the later production decision. Nothing was provisioned or purchased.

## 2. Sourced facts (official pages, read 2026-12-27)
| Fact | Source |
|---|---|
| Workers Free: 100,000 requests/day, 10 ms CPU per invocation, 50 subrequests, 128 MB; static asset requests free | https://developers.cloudflare.com/workers/platform/pricing/ and https://developers.cloudflare.com/workers/platform/limits/ |
| Workers Paid: $5/month minimum; 10M requests included then $0.30/M; 30M CPU-ms included then $0.02/M CPU-ms; max 5 min CPU | same pages |
| D1 Free: 5M rows read/day, 100,000 rows written/day, 5 GB total storage; 500 MB max per database; resets 00:00 UTC; exceeding the daily limit makes queries fail until reset or upgrade | https://developers.cloudflare.com/d1/platform/pricing/ and https://developers.cloudflare.com/d1/platform/limits/ |
| D1 Paid: 25B reads then $0.001/M; 50M writes then $1.00/M; 5 GB then $0.75/GB-month; 10 GB per database; no egress charge | D1 pricing and limits pages |
| D1 indexes add one written row per indexed write; rows written count INSERT, UPDATE and DELETE; a batch or transaction counts all its rows | D1 pricing page |
| D1 Time Travel (point-in-time restore): any minute in the last 7 days (Free) or 30 days (Paid), always on, no extra cost; 10 restores per 10 minutes | https://developers.cloudflare.com/d1/reference/time-travel/ |
| Workers rate limit binding: limits are per Cloudflare location and eventually consistent; requests can exceed the limit; period 10 or 60 s | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ |
| Cron Triggers run on UTC time; Paid allows up to 15 min CPU per cron invocation (interval 1 h or more) | https://developers.cloudflare.com/workers/configuration/cron-triggers/ and the Workers pricing page |
| Supabase Free: 50,000 MAU, 500 MB database, 5 GB egress, projects paused after 1 week of inactivity, 2 active projects; Pro from $25/month with 100,000 MAU then $0.00325/MAU, 8 GB disk, daily backups kept 7 days | https://supabase.com/pricing |
| Resend Free: 100 emails/day. Paid plan prices were not extracted; `[verify]` | https://resend.com/pricing |

**Not verified:** D1 data location (the ADR's `eu` jurisdiction claim), D1 transaction/batch isolation semantics under concurrent writers, write throughput of a single database, subprocessors, DPA terms, Better Auth behaviour on D1 within 10 ms CPU, Firebase and any other alternative (their hosts were not allowed in this session). Each of these must be sourced before a production decision (AGENTS.md hard rule 4).

## 3. Provider and architecture assessment
| Topic | Cloudflare Workers + D1 | Supabase (Postgres) | Note |
|---|---|---|---|
| Free-tier fit | Daily hard caps; D1 writes 100,000/day dominate (section 5) | 500 MB DB, pauses after 1 week idle, which is unacceptable for a service with public totals | Neither free plan is assumed suitable |
| Transactions / concurrency | D1 supports transactions via batch; behaviour under concurrency is **unmeasured**; the Global counter is a hot row (#25 TD-09) | Full Postgres transactions and row locks; hot row still serialises | Spike OD-B (local) cannot answer D1 questions |
| Background jobs | Cron Triggers exist but **no scheduler is approved** (OD-C); procedures stay operator-run | pg_cron etc. not evaluated | Month fold and inactivity need a scheduler before launch |
| Rate limiting | Binding is approximate and per location; not a hard abuse control; per-account limits must also live in the data layer | Not evaluated | Matches #25 TD-14 which needs exact per-account caps |
| Backup / restore | Time Travel 7 or 30 days; **restore resurrects deleted accounts**, so the re-purge step is mandatory (tested in the synthetic suite) | Daily backups 7 days on Pro | Backups retain deleted personal data for up to 7 or 30 days: a retention fact for the privacy assessment |
| Monitoring / cost alerts | Usage visible via `meta` and analytics; no hard spend cap was confirmed | not evaluated | `[TBD]` |
| Portability | SQLite-flavoured SQL (D1) is portable to other SQLite/Postgres with work; Workers APIs are not | Standard Postgres | Keep the data layer behind an interface |
| Operational complexity | Few moving parts; limits are tight | A database to operate; pausing on Free | |

## 4. Cost and capacity model
Source of every input is labelled in `cost-model.mjs` (SRC = sourced from the pages above; EST = estimate). Scale points are **daily active users (DAU)**; registered accounts are about 5 times that at 20% DAU. Profiles come from #12 (low, base, high-stress). Decision headroom target from #12: no more than 60% of a free daily quota on a **2x busy day**. Currency is USD as published.

Key ESTIMATES (unmeasured; they drive everything): 9 D1 rows written per accepted submission (10 with a group), 6 rows read, 3 rows read per replayed retry, an average of 7 ms CPU per request (an estimate; see section 7), about 450 bytes per retained submission at month peak, fold cost 4 writes and 3 reads per folded row, 30% of submissions group-attributed.

| DAU | profile | requests/day | D1 writes/day (% of free) | D1 reads/day (% of free) | storage MB (% of 500) | quota/capacity check only (daily requests, reads, writes; cumulative storage; email; busy day 2x, 60% target; CPU per invocation NOT assessed) | Paid est. USD/month (base case parts) |
|---|---|---|---|---|---|---|---|
| pilot | low | 200 (0%) | 690 (1%) | 850 (0%) | 1 (0%) | within quota/capacity screen | 5.00 |
| pilot | base | 425 (0%) | 1.7k (2%) | 2.0k (0%) | 2 (0%) | within quota/capacity screen | 5.00 |
| pilot | high | 1.0k (1%) | 3.4k (3%) | 4.5k (0%) | 3 (1%) | within quota/capacity screen | 5.00 |
| 100 | low | 800 (1%) | 2.8k (3%) | 3.4k (0%) | 3 (1%) | within quota/capacity screen | 5.00 |
| 100 | base | 1.7k (2%) | 6.8k (7%) | 7.9k (0%) | 7 (1%) | within quota/capacity screen | 5.00 |
| 100 | high | 4.1k (4%) | 13.6k (14%) | 18.1k (0%) | 14 (3%) | within quota/capacity screen | 5.00 |
| 1,000 | low | 8.0k (8%) | 27.6k (28%) | 34.0k (1%) | 31 (6%) | within quota/capacity screen | 5.00 |
| 1,000 | base | 17.0k (17%) | 68.5k (69%) | 79.0k (2%) | 72 (14%) | EXCEEDS 60%: writes | 5.00 |
| 1,000 | high | 41.0k (41%) | 136.0k (136%) | 181.0k (4%) | 139 (28%) | EXCEEDS 60%: requests, writes | 5.00 |
| 10,000 | low | 80.0k (80%) | 276.0k (276%) | 340.0k (7%) | 310 (62%) | EXCEEDS 60%: requests, writes, storage, email(100/day free) | 5.00 |
| 10,000 | base | 170.0k (170%) | 685.0k (685%) | 790.0k (16%) | 715 (143%) | EXCEEDS 60%: requests, writes, storage, email(100/day free) | 5.11 |
| 10,000 | high | 410.0k (410%) | 1.4M (1360%) | 1.8M (36%) | 1390 (278%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 6.81 |
| 100,000 | low | 800.0k (800%) | 2.8M (2760%) | 3.4M (68%) | 3100 (620%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 44.76 |
| 100,000 | base | 1.7M (1700%) | 6.8M (6850%) | 7.9M (158%) | 7150 (1430%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 180.95 |
| 100,000 | high | 4.1M (4100%) | 13.6M (13600%) | 18.1M (362%) | 13900 (2780%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 420.19 |

Note: 7 ms CPU/request is an average estimate; per-invocation CPU headroom against the Free 10 ms limit is UNPROVEN. Row counts are unmeasured estimates.

Breakdown, 100,000 DAU base case: base 5.00, requests 12.30, cpu 6.54, d1reads 0.00, d1writes 155.50, storage 1.61, total 180.95
Breakdown, 100,000 DAU high profile on a 2x busy day (monthly if sustained): base 5.00, requests 70.80, cpu 33.84, d1reads 0.00, d1writes 766.00, storage 16.80, total 892.44

### What the model says (and does not)
1. **D1 rows written is the binding quota**, then requests. On a 2x busy day the 60% write target is crossed at roughly 440 DAU (base profile), 220 DAU (high profile) and 1,090 DAU (low profile); the 100% limit is crossed at about twice those figures.
2. **Free tier: no sufficiency claim is made.** The quota/capacity screen (daily quotas plus cumulative storage) suggests the write quota is exceeded above a few hundred DAU if the estimates hold, but even below that point **per-invocation CPU feasibility is unproven** (section 7), so the model does not show that the Free plan is sufficient at any scale, pilot included.
3. **Paid is cheap at 10,000 DAU** (about $5 to $7 a month in the model) because included allowances are large, and **write-dominated at 100,000 DAU** (about $180 a month base, about $890 a month if the high profile is sustained on busy days). The D1 write line is about 86% of that and scales with the unmeasured rows-per-accept figure: halving it roughly halves the total.
4. **Not costed:** email beyond Resend's free 100/day (paid price not extracted), domain, monitoring, legal/privacy assessment fees, support time, any scheduler or email provider (both unapproved), Workers caching charges.
5. **The real risk is not money but write concurrency.** Average accepted submissions per second: pilot about 0.001, 1,000 DAU about 0.06, 10,000 DAU about 0.6, 100,000 DAU about 5.8 (base); peaks are higher (#12 proposes a 5x burst). Whether one D1 database can sustain these through a single hot Global row is unknown and is the first thing the Cloudflare spike must measure (needs separate Owner approval; the local spike cannot answer it). A sharded or batched Global counter is the fallback (#25 TD-09).
6. **Sensitivity:** rows written per accept (6 to 12), indexes, and fold cost move the totals by a factor of about 2. Replace the estimates with measured `rows_written` from the spike before any decision.

## 5. Recommendation (Proposed)
Keep ADR-001 as the working stack for synthetic work. Do not treat the free plan as the production plan. Decide production platform only after (a) a Cloudflare free-plan spike measuring rows written, CPU and write throughput (Owner approval needed), (b) the privacy assessment (OD-D), (c) verified data-location and DPA terms. Keep the data access behind an interface so a Postgres alternative stays open.

## 6. Reconciliation with #25 revision 8 (corrects the earlier revision 7 baseline)
These papers and `cost-model.mjs` were first derived from #25 **revision 7**. #25 is a design task that is now at **revision 8**; it is not complete, its design has not been accepted as a whole by the Owner, and nothing in it has been merged. The Owner **did** accept one product decision inside it, **C-024 (Option 1)**, recorded as draft decision-log row DL-21 (a draft row, not a merged one). Classification of each affected assumption:

| Assumption | Revision 7 | Revision 8 (from #25 and its 2026-12-27 comments) | Classification |
|---|---|---|---|
| Public total after corrections | Monotone published counter; excess tracked | Rounded, batched, privacy-gated view of the current corrected total; a later batch may **decrease** it. Owner decision C-024 Option 1 | **Changed** (product semantics: Owner-approved; technical verification still required) |
| Public-total invariant | `P - floor_step(I) <= corrected` (invalid under rounding) then my proposed `ceil` bound | I8a to I8d: P absent or a multiple of the step; `P = floor_step(I_k)`; `P <= floor_step(G)`; `-dC <= I - P < dG + PUB_STEP` | **Changed.** Proposed by #25; **not independently proven**: needs mathematical review and tests. My `ceil` bound is withdrawn |
| Rounding and cohort thresholds | Window cohort, total cohort, minimum delta (up-only) | Cohort counts accounts with an add **or correction** in the window; delta is symmetric (increases and decreases); no `PUB_MAX_EXCESS` | **Changed**; parameter values remain `[TBD]`, a formal anonymity guarantee is explicitly not claimed, OD-D assessment is a launch gate |
| Cost effect of publication | A cheap counter read | Publication reads the corrected total and verifies I3 at compute time; one extra read per batch, no per-user work | **Unchanged in order of magnitude**; not measured |
| Client-claimed timestamps | Described as a bounded relative age | Stated precisely: only the *claimed* age is bounded; it does not prove when the user counted and can be forged together with `sent_at`; counts are self-reported | **Changed** (wording and risk statement); no cost impact |
| Idempotency-key expiry | Replay after expiry treated as a fresh op (contradicted #34 which said `OP_TOO_OLD`) | Expired key: not recognised; validated as a new op; with consistent clocks rejected `OP_TOO_OLD`; a clock reset or deliberate client can get a second acceptance within the caps (residual risk, tests OF-06 and OF-10). This is a **technical decision in #25**, not a separate Owner decision | **Changed**; storage of keys for `KEY_RETENTION` unchanged, so storage estimates are **unchanged**; behaviour **unverified** until built |
| `MAX_OP_AGE` and inactivity margin (OD-T1) | Margin protected delayed offline clients | Reassessed: the margin protects honest offline clients only; value stays `[TBD]` | **Unresolved** pending measurement of real offline delays |
| Corrections | Simulation `correct()` did not deduct earlier corrections; correction-safety claims were made | Simulation fixed; the earlier claims withdrawn; deterministic tests CT-01 to CT-09 run on the simulation; new TD-06 requirements (reject writes while an account is DELETING; ledger ids never reused) | **Changed** in the design; write amplification per correction is **unchanged** (about the same rows as an accept); correction safety under real concurrency is **not demonstrated** |
| Fold / deletion simulation | Evidence for corrections and aggregation | Re-run at 20,000 seeds with an independent oracle; evidence is for **serial** interleavings only in an in-memory SQLite, not D1 | **Unchanged in what it can show**: it does not demonstrate concurrent safety, D1 behaviour, throughput or Cloudflare capacity |
| Fold write cost (4 writes and 3 reads per folded row) | Estimate | Not changed by revision 8 | **Unresolved**: requires measurement |
| Rows written per accept (9 to 10), reads, bytes per row | Estimate | Revision 8 adds no new per-accept table writes that I could identify, but I did not re-derive row counts from revision 8's schema | **Requires recalculation** once #26 (schema) exists, then measurement |
| Time-zone bound [-12:00, +14:00] | Daily sample scan | Transition-exact check; same extremes (design-time, this container's tzdata) | **Unchanged** |

**What the synthetic model does and does not show.** The reference ledger in PR #43 and the simulations in #25 are serial, in-memory models of the *rules*. They do not demonstrate datastore concurrency, D1 transaction or batch behaviour, write throughput on the Global counter, Worker CPU, or Cloudflare Free-plan capacity, and nothing in this paper infers those from them. PR #43 was updated (head `ef116ca`) to the revision 8 / C-024 publication rule and invariants I8a to I8d; those invariants are proposals evaluated only on that serial model, not independently proven, and that head has had no independent review.

## 7. CPU: per-invocation feasibility is unproven
- The 7 ms figure is an **average estimate** of CPU per request. It feeds only (a) the Paid-plan CPU-millisecond bill and (b) a daily total. It is **not** evidence that every invocation stays within the Workers Free limit of 10 ms CPU per invocation: tails matter, and the single earlier trial reading of 23 ms for a sign-in (one unrepeated reading, recorded in ADR-001 and in #25 TD-19) is evidence against assuming headroom.
- **Daily quota arithmetic and per-invocation feasibility are separate.** A day's totals can sit under 100,000 requests while an individual sign-in, accept or fold chunk still exceeds 10 ms and is terminated.
- **Operations that need measurement** (p50, p95, p99, sample size, on the real runtime, synthetic data only): sign-in and session verification (including any auth library), accept ADD with and without group, replay, correction, correct-and-fold interplay, public-total publication batch, fold chunk, deletion chunk, month-state transitions, JSON serialisation of totals. Cloudflare's own documentation says Free-plan CPU is 10 ms per invocation and Paid allows much more (see section 2 sources).
- **Consequence for the recommendation:** no statement in these papers should be read as "the Free plan is sufficient". That conclusion needs per-operation measurement (which needs the separate Cloudflare spike approval, D-14), and the model assumes no purchase.
