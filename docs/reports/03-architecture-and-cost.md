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

Key ESTIMATES (unmeasured; they drive everything): 9 D1 rows written per accepted submission (10 with a group), 6 rows read, 3 rows read per replayed retry, 7 ms CPU per request, about 450 bytes per retained submission at month peak, fold cost 4 writes and 3 reads per folded row, 30% of submissions group-attributed.

| DAU | profile | requests/day | D1 writes/day (% of free) | D1 reads/day (% of free) | storage MB (% of 500) | free-tier verdict (busy day 2x, 60% target) | Paid est. USD/month (base case parts) |
|---|---|---|---|---|---|---|---|
| pilot | low | 200 (0%) | 690 (1%) | 850 (0%) | 1 (0%) | within | 5.00 |
| pilot | base | 425 (0%) | 1.7k (2%) | 2.0k (0%) | 2 (0%) | within | 5.00 |
| pilot | high | 1.0k (1%) | 3.4k (3%) | 4.5k (0%) | 3 (1%) | within | 5.00 |
| 100 | low | 800 (1%) | 2.8k (3%) | 3.4k (0%) | 3 (1%) | within | 5.00 |
| 100 | base | 1.7k (2%) | 6.8k (7%) | 7.9k (0%) | 7 (1%) | within | 5.00 |
| 100 | high | 4.1k (4%) | 13.6k (14%) | 18.1k (0%) | 14 (3%) | within | 5.00 |
| 1,000 | low | 8.0k (8%) | 27.6k (28%) | 34.0k (1%) | 31 (6%) | within | 5.00 |
| 1,000 | base | 17.0k (17%) | 68.5k (69%) | 79.0k (2%) | 72 (14%) | EXCEEDS 60%: writes | 5.00 |
| 1,000 | high | 41.0k (41%) | 136.0k (136%) | 181.0k (4%) | 139 (28%) | EXCEEDS 60%: requests, writes | 5.00 |
| 10,000 | low | 80.0k (80%) | 276.0k (276%) | 340.0k (7%) | 310 (62%) | EXCEEDS 60%: requests, writes, storage, email(100/day free) | 5.00 |
| 10,000 | base | 170.0k (170%) | 685.0k (685%) | 790.0k (16%) | 715 (143%) | EXCEEDS 60%: requests, writes, storage, email(100/day free) | 5.11 |
| 10,000 | high | 410.0k (410%) | 1.4M (1360%) | 1.8M (36%) | 1390 (278%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 6.81 |
| 100,000 | low | 800.0k (800%) | 2.8M (2760%) | 3.4M (68%) | 3100 (620%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 44.76 |
| 100,000 | base | 1.7M (1700%) | 6.8M (6850%) | 7.9M (158%) | 7150 (1430%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 180.95 |
| 100,000 | high | 4.1M (4100%) | 13.6M (13600%) | 18.1M (362%) | 13900 (2780%) | EXCEEDS 60%: requests, writes, reads, storage, email(100/day free) | 420.19 |

Breakdown, 100,000 DAU base case: base 5.00, requests 12.30, cpu 6.54, d1reads 0.00, d1writes 155.50, storage 1.61, total 180.95
Breakdown, 100,000 DAU high profile on a 2x busy day (monthly if sustained): base 5.00, requests 70.80, cpu 33.84, d1reads 0.00, d1writes 766.00, storage 16.80, total 892.44


### What the model says (and does not)
1. **D1 rows written is the binding quota**, then requests. On a 2x busy day the 60% write target is crossed at roughly 440 DAU (base profile), 220 DAU (high profile) and 1,090 DAU (low profile); the 100% limit is crossed at about twice those figures.
2. **Free tier is plausible only for a pilot and a few hundred DAU.** If the estimates hold it is not suitable for a Ramadan peak of 1,000 DAU or more under the base profile.
3. **Paid is cheap at 10,000 DAU** (about $5 to $7 a month in the model) because included allowances are large, and **write-dominated at 100,000 DAU** (about $180 a month base, about $890 a month if the high profile is sustained on busy days). The D1 write line is about 86% of that and scales with the unmeasured rows-per-accept figure: halving it roughly halves the total.
4. **Not costed:** email beyond Resend's free 100/day (paid price not extracted), domain, monitoring, legal/privacy assessment fees, support time, any scheduler or email provider (both unapproved), Workers caching charges.
5. **The real risk is not money but write concurrency.** Average accepted submissions per second: pilot about 0.001, 1,000 DAU about 0.06, 10,000 DAU about 0.6, 100,000 DAU about 5.8 (base); peaks are higher (#12 proposes a 5x burst). Whether one D1 database can sustain these through a single hot Global row is unknown and is the first thing the Cloudflare spike must measure (needs separate Owner approval; the local spike cannot answer it). A sharded or batched Global counter is the fallback (#25 TD-09).
6. **Sensitivity:** rows written per accept (6 to 12), indexes, and fold cost move the totals by a factor of about 2. Replace the estimates with measured `rows_written` from the spike before any decision.

## 5. Recommendation (Proposed)
Keep ADR-001 as the working stack for synthetic work. Do not treat the free plan as the production plan. Decide production platform only after (a) a Cloudflare free-plan spike measuring rows written, CPU and write throughput (Owner approval needed), (b) the privacy assessment (OD-D), (c) verified data-location and DPA terms. Keep the data access behind an interface so a Postgres alternative stays open.
