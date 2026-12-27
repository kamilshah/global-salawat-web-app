# Epic 0 / Issue #11 — Provider limits and architecture assumptions (research report)

> **Status: Proposed. PARTIAL research evidence for issue #11 (see the coverage table below), not a decision and not the completion of #11.** Written by the Builder (Claude Code). Not Owner-approved. No independent Checker verdict covers the current head. Nothing here activates, provisions or purchases anything.
>
> **What the Builder re-verified on 2026-12-27:** the raw text of these official pages was fetched directly (HTTP 200) and the figures compared with this report: Workers limits and pricing; D1 pricing, limits, Worker API, retry-queries, data-location and Time Travel; Resend pricing and account-quotas pages. Figures in those areas below were confirmed (Workers Free 100,000 requests/day, 10 ms CPU, 50 subrequests, 128 MB; D1 Free 5M rows read/day, 100,000 rows written/day, 500 MB per database, 10 databases; Time Travel 7 days Free / 30 days Paid, 10 restores per 10 minutes; `batch()` atomic; Resend Free 100/day and 3,000/month, quota stop returns 429). All other figures (Better Auth GitHub docs, Resend legal pages, Cloudflare DPA, R2/Queues/KV/Turnstile pricing, npm metadata) are as reported by the research pass and a previous independent Checker pass on an earlier head, and were **not** re-checked by the Builder for this head.
>
> **Owner decisions this report must stay consistent with (issue #37):** first release adult-only (18+); ADR-001 stack accepted for synthetic non-production use only (OD-A); local synthetic spike only (OD-B); no email provider or scheduler approved (OD-C); legal and privacy assessments gate any real data (OD-D); working backup/restore design targets RPO 15 min, RTO 4 h and backup retention **7 days** (O-5; the earlier 30-day figure is superseded because 30-day Time Travel needs a paid plan, which is spend and not approved); deletion journal in a second D1 database, design and local testing only (O-9 / Q6). These are design targets, not feasibility evidence and not permission to provision.

## Coverage of issue #11 acceptance criteria (Builder's reading; unverified by a Checker)

| #11 area | Coverage in this report |
|---|---|
| Provider limits and plan facts for Workers, D1, static assets (with source and access date) | **Met** (sections 2.1, 2.2, 9) |
| Auth library and email provider candidates (unapproved) | **Partial** (sections 3, 4; several items Unknown) |
| Versions and licences | **Met** (section 5; compatibility not tested) |
| Free-tier saturation arithmetic | **Met as arithmetic** (section 7); depends on estimates A8–A10 |
| Time Travel / restore facts against the 7-day retention and RPO/RTO design targets | **Met as to what the provider documents** (section 10); feasibility for this schema is not shown |
| WhatsApp confirmation (user-initiated share links only, no WhatsApp API, no spend) and third-party / integration inventory | **Not covered** |
| Whole-lifecycle sign-in, session and recovery CPU and request assessment | **Not covered** (only the scrypt question, Unknown) |
| User-facing degraded-mode / quota-exhaustion behaviour and offline-pending analysis | **Not covered** (hard-stop facts only; see PR #79 and #64 for the model and design) |
| Cost and limits modelled on the #12 scenarios | **Not in this report** (see PR #79) |
| Pages vs Workers static assets recommendation | **Partial** (trade-off row only, no recommendation) |
| Preferred-architecture recommendation with conditions and unproven items | **Not covered** |

Access date for every source: **2026-12-27**. Research only: nothing was activated, provisioned, purchased, committed or posted; no real data used. Fetched web content treated as data. Page text was read through the WebFetch tool (an intermediary model summarises each page), so figures are tightly paraphrased, not verbatim page copies; re-check against the live URL before any Owner decision relies on a number.

**Pages that could NOT be opened:** `www.better-auth.com` (DNS/proxy refused, so Better Auth docs site is unreachable; Better Auth facts below come from its GitHub raw docs and npm metadata instead). `api.github.com` repo metadata for better-auth returned "GitHub access not enabled for this session" (licence taken from npm field + raw LICENSE.md). No Cloudflare, Resend or npm page was blocked. `cloudflare.com/gdpr/subprocessors/` opened, but names live on two linked sub-pages I did not open. https://developers.cloudflare.com/d1/platform/import-export-data/ returned 404 (the working URL is `/d1/best-practices/import-export-data/`).

## 1. Summary

**Solid (documented; the Workers, D1 and Resend rows were re-read by the Builder on 2026-12-27, see the banner):**
- Workers Free: 100,000 requests/day, 10 ms CPU per request, 50 subrequests, 128 MB. Static asset requests are free and unlimited on both plans; only Worker invocations count.
- D1 Free: 5M rows read/day, 100k rows written/day, 5 GB account storage, 500 MB per DB, 10 DBs. Daily limits cause query errors (hard stop, no overage) on Free.
- D1 `batch()` is one atomic SQLite transaction. D1 rejects BEGIN/COMMIT at execution (via `prepare()`, `exec()` or `batch()`); there are no interactive transactions.
- Time Travel is always on: 7 days (Free) / 30 days (Paid); restore overwrites in place and is itself reversible.
- Paid: Workers $5/month minimum account fee; D1 included allowances are very large (25B reads / 50M writes per month).
- Better Auth 1.7.32, MIT; its own docs have a Cloudflare guide and a D1 example. Resend Free: 100/day, 3,000/month.

**Unknown / not verifiable here:**
- Whether Better Auth password hashing (scrypt) fits the **10 ms Free CPU limit**: no documented number found. Treat as high risk until measured locally (synthetic test) or on a Paid plan.
- Resend: whether auth/verification emails are permitted on Free (AUP page silent; only "password reset emails" appear as an example of transactional email on a dashboard page). Resend hosting region of data: DPA names no region.
- Whether D1 location hints can be changed after creation; whether D1/Workers are covered by Cloudflare's data-localisation features (DLS is Enterprise-only and the page doesn't mention Workers/D1).
- Cloudflare DPA applicability to Free-plan accounts (DPA text names Self-Serve agreement; Free plan not addressed explicitly).

**What changes the MVP (technical recommendations for Owner decision, not approvals):**
1. The Free-plan 10 ms CPU limit plus 100k Worker requests/day and 100k D1 writes/day are the binding constraints; sustained global counting traffic would hit D1 writes first (section 6). Counting writes should be designed to be coalesced (batched/aggregated) and idempotent.
2. A hard stop at Free exhaustion (D1 errors; Workers error 1027 or 429 on `run_worker_first` routes) means "safe degradation" must be designed for, not assumed.
3. EU/UK data residency can only be pinned on D1 via a jurisdiction (`eu`) at creation, not changed afterwards. Decide before creating the DB (Owner decision; not done here).
4. Paid Workers ($5/month) is likely to be needed for any non-trivial launch (CPU limit, request cap). Needs Owner/budget decision.

## 2. Component tables

### 2.1 Workers

| Product | Plan | Limit/claim | Type | Source | Access | Consequence for Global Salawat |
|---|---|---|---|---|---|---|
| Workers | Free | 100,000 requests/day, resets 00:00 UTC | documented limit | https://developers.cloudflare.com/workers/platform/limits/ | 2026-12-27 | Cap on API calls; one count submit = ≥1 request |
| Workers | Paid | No request limit; 10M req/month included then $0.30/million | pricing | https://developers.cloudflare.com/workers/platform/pricing/ | 2026-12-27 | Cost scales linearly; negligible vs. $5 floor at MVP size |
| Workers | Free | CPU 10 ms per HTTP request (not configurable); exceeded → Error 1102 | documented limit | limits page | 2026-12-27 | Password hashing, JSON validation must stay small |
| Workers | Paid | CPU default 30 s, configurable to 5 min via `limits.cpu_ms`; 30M CPU-ms/month included then $0.02/million CPU-ms | documented limit + pricing | limits + pricing pages | 2026-12-27 | Removes the CPU risk; redeploy needed after upgrading |
| Workers | Both | Waiting on network/DB does not count as CPU; wall-clock unlimited while client connected | documented limit | limits page | 2026-12-27 | D1 latency not a CPU concern |
| Workers | Both | Memory 128 MB per isolate | documented limit | limits page | 2026-12-27 | Fine |
| Workers | Free / Paid | Subrequests 50 / 10,000 per invocation; 6 simultaneous open connections | documented limit | limits page | 2026-12-27 | D1 queries count separately (see D1) |
| Workers | Free / Paid | 100 / 500 Workers per account; Worker size 64 MiB; startup 1 s | documented limit | limits page | 2026-12-27 | No issue |
| Workers | Both | Request body: 100 MB for zone Free/Pro (depends on zone plan); over → HTTP 413 | documented limit | limits page | 2026-12-27 | Irrelevant (tiny payloads) |
| Workers | Free | Over daily requests: Error 1027; routes may fail open (bypass Worker) or closed | documented limit | limits page | 2026-12-27 | Hard stop; define fail-open/closed per route |
| Workers | Paid | Optional spending limit can block new invocations at a threshold | documented limit | pricing page | 2026-12-27 | Gives a budget guardrail (setup is an Owner/billing action) |
| Workers | Both | Log cap 256 KB per request | documented limit | limits page | 2026-12-27 | Do not log personal data; keep logs small |
| Static Assets | Both | Requests for static assets are "free and unlimited"; only Worker-invoking requests billed | pricing | https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ | 2026-12-27 | SPA shell is not counted against 100k/day |
| Static Assets | Free / Paid | 20,000 / 100,000 files per version; 25 MiB per file | documented limit | limits page | 2026-12-27 | Fine |
| Static Assets | Free | Paths matching `run_worker_first` always invoke Worker; past free limit they return 429 instead of falling back to assets. Negative patterns (`!/…`) serve assets without invoking Worker | documented limit | billing-and-limitations page | 2026-12-27 | Use asset-first default plus `run_worker_first` only for `/api/*` |
| Static Assets | Both | Default is asset-first: Worker runs only when no asset matches; SPA navigation can serve `/index.html` without invoking Worker | documented limit | https://developers.cloudflare.com/workers/static-assets/routing/worker-script/ | 2026-12-27 | Cheap; but see caching row |
| Static Assets | n/a | Cache behaviour of assets is **not** described on pages read | unknown | pages above | 2026-12-27 | Never put per-user/private data in assets or cacheable API responses; set `Cache-Control: private, no-store` on authenticated API responses (design rule, not provider claim) |
| Workers vs Pages | n/a | Migration guide does not say Pages is deprecated; presents Workers as destination, lists Workers-only features (Vite plugin, Cron Triggers, Queue consumers, gradual deployments). Pages advantage: custom domains outside Cloudflare-managed zones | documented (guidance) | https://developers.cloudflare.com/workers/static-assets/migrate-from-pages/ | 2026-12-27 | Workers + Static Assets is consistent with project direction. Custom domain must be on a Cloudflare-managed zone (DNS change is an Owner action) |
| Static Assets | Both | Range requests answered `200` full file (no `206`) | documented limit | billing-and-limitations | 2026-12-27 | Only matters for audio/video (none planned) |

### 2.2 D1

| Product | Plan | Limit/claim | Type | Source | Access | Consequence |
|---|---|---|---|---|---|---|
| D1 | Free | 5M rows read/day; 100k rows written/day; 5 GB total storage; 10 databases; reset 00:00 UTC | pricing/limit | https://developers.cloudflare.com/d1/platform/pricing/ | 2026-12-27 | Writes are the scarce resource (section 6) |
| D1 | Paid | 25B rows read/month, 50M rows written/month included; then $0.001/M reads, $1.00/M writes; 5 GB included then $0.75/GB-month; first 100,000 DBs included | pricing | pricing page | 2026-12-27 | Even Paid overage on writes is cheap relative to MVP volume |
| D1 | Free / Paid | Max DB size 500 MB / 10 GB; account storage 5 GB / 1 TB | documented limit | https://developers.cloudflare.com/d1/platform/limits/ | 2026-12-27 | 500 MB DB cap on Free; per-event rows would fill it (sec. 6) |
| D1 | Both | Rows read = rows scanned, not returned; unindexed filters read more | documented | pricing page | 2026-12-27 | Index every lookup column used by counting/idempotency |
| D1 | Both | Rows written: each INSERT/UPDATE/DELETE row counts; a write touching an indexed column adds one extra row written per index | documented | pricing page | 2026-12-27 | Each index multiplies write cost |
| D1 | Both | Row width does not matter for billing; DDL may add reads and writes; dashboard/CLI queries to remote DB are billable | documented | pricing page | 2026-12-27 | Migrations also consume quota |
| D1 | Both | Failed statements / rolled-back batches: **billing treatment not stated on pages read** | unknown | pricing page | 2026-12-27 | Assume failed work may still count; verify with synthetic load on a throwaway DB only if Owner authorises |
| D1 | Free | On hitting daily read/write limit queries fail with "daily limit exceeded"; at storage limit must delete data before inserts/DDL | documented limit | pricing page | 2026-12-27 | Hard stop → counting API must return a clear retryable error and never report success |
| D1 | Both | Queries per Worker invocation 1,000 (Free) / 10,000 default (Paid); a `batch()` counts as one query | documented limit | limits page | 2026-12-27 | Use batch |
| D1 | Both | Max row/string/BLOB 2 MB; statement 100 KB; 100 bound params; query duration 30 s; result 50 MB (from 2026-11-04) | documented limit | limits page | 2026-12-27 | Fine |
| D1 | Both | `batch()` runs statements in order in one SQLite transaction; any failure or failed commit → none applied. UPDATE matching 0 rows does NOT roll back | documented | https://developers.cloudflare.com/d1/worker-api/d1-database/ | 2026-12-27 | Atomic count+idempotency-key+aggregate write is possible in one batch, but guard "0 rows updated" explicitly (e.g. CHECK constraints / unique key) |
| D1 | Both | No interactive transactions: BEGIN/COMMIT rejected when executed (statements prepared or run through `exec()` / `batch()`; the page states rejection occurs at execution time); no read-modify-write across round trips | documented | d1-database page | 2026-12-27 | Do read-modify-write in a single SQL statement (`UPDATE … SET n = n + ?`) or rely on unique constraints; no app-level locks |
| D1 | Both | Client binding has no per-query timeout/AbortSignal; interrupted requests may leave unknown outcome | documented | d1-database page | 2026-12-27 | Idempotency key mandatory for retries (outcome of a dropped request is unknowable to client) |
| D1 | Both | Read replication (opt-in, via Sessions API on the Worker binding only): sequential consistency, replicas async/lagging, writes forwarded to primary; no extra charge. Without Sessions API all queries go to primary | documented | https://developers.cloudflare.com/d1/best-practices/read-replication/ | 2026-12-27 | Default = single primary, strongly consistent; do not enable replication for counters without a design for lag/bookmarks |
| D1 | Free / Paid | Time Travel: restore to any minute within 7 days / 30 days; always on; no extra cost; restore overwrites DB in place ("destructive"), cancels in-flight queries, returns a pre-restore bookmark so it can be undone | documented | https://developers.cloudflare.com/d1/reference/time-travel/ | 2026-12-27 | Restore rolls back **all** counts after the point and would also roll back a deletion record kept in the same database, so the deletion journal belongs in a second D1 database (O-9 / Q6, design and local test only). Needs reconciliation procedure and Owner-level runbook |
| D1 | Both | Export: `wrangler d1 export --remote` or REST `/export`; a running export blocks other DB requests; virtual tables (FTS5) unsupported; no max export size stated | documented | https://developers.cloudflare.com/d1/best-practices/import-export-data/ | 2026-12-27 | Off-platform backups are not approved (#37 Q6: R2 unapproved); the working retention target is 7 days, which Free Time Travel covers. Avoid FTS5 virtual tables or plan workaround; export would briefly block counting |
| D1 | Both | Location hints (`wnam,enam,weur,eeur,apac,oc`) are best-effort, not guaranteed; `sam,afr,me` unsupported. Jurisdictions `eu`, `fedramp`, `us` constrain where DB runs/persists, only settable at creation; jurisdiction overrides hint. Workers can still access the DB from anywhere | documented | https://developers.cloudflare.com/d1/configuration/data-location/ | 2026-12-27 | If residency matters, `eu` jurisdiction must be chosen at creation (Owner decision); no guarantee for Worker execution location |
| D1 | n/a | SLA / uptime commitment for Free or Paid D1 | unknown (not on pages read) | — | 2026-12-27 | Do not promise availability figures publicly |

### 2.3 Auxiliary Cloudflare products (one row each)

| Product | Plan | Limit/claim | Type | Source | Access | Relevance |
|---|---|---|---|---|---|---|
| R2 | Free | 10 GB-month, 1M Class A, 10M Class B per month; egress free. Paid Standard $0.0185/GB-mo, $4.50/M Class A, $0.36/M Class B | pricing | https://developers.cloudflare.com/r2/pricing/ | 2026-12-27 | Not needed for MVP counting; a possible later destination for off-platform exports, but R2 is a new service and **not approved (#37 Q6)**; billing-profile requirement unknown here |
| Queues | Free | 10,000 operations/day, 24 h retention; Paid 1M ops/month then $0.40/M, retention 4–14 days | pricing | https://developers.cloudflare.com/queues/platform/pricing/ | 2026-12-27 | Optional for async aggregation; adds new infrastructure — **not approved (#37 OD-C / Q6)** |
| KV | Free | 100k reads/day, 1,000 writes/day, 1 GB; eventually consistent (~60 s or more); no atomic ops | documented limit | https://developers.cloudflare.com/kv/platform/limits/ ; https://developers.cloudflare.com/kv/concepts/how-kv-works/ | 2026-12-27 | Unsuitable for counters/idempotency; Better Auth's own docs say KV cannot satisfy `secondaryStorage` |
| Cron Triggers | Free / Paid | 5 / 1,000 per account; 10 ms CPU on Free; UTC; config propagation up to 15 min; "can be missed until propagation completes" | documented limit | https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/workers/configuration/cron-triggers/ | 2026-12-27 | Possible for reconciliation jobs, but **no scheduler is approved (OD-C, #37)**; delivery guarantee (at-least-once vs at-most-once) **unknown** → make jobs idempotent |
| Turnstile | Free | Free; up to 20 widgets, 10 hostnames/widget, 7-day analytics; unlimited challenges; siteverify rate not stated; says it does not access form entries | documented limit | https://developers.cloudflare.com/turnstile/plans/ ; https://developers.cloudflare.com/turnstile/ | 2026-12-27 | Candidate anti-abuse for signup; **not approved**; privacy addendum not read. First release is adult-only (18+) and stores nothing about age beyond that confirmation was given and when; any third-party challenge on sign-up is a privacy/legal question (OD-D) |

### 2.4 Data location and contractual (Cloudflare)

| Product | Plan | Claim | Type | Source | Access | Consequence |
|---|---|---|---|---|---|---|
| Cloudflare DPA | Self-serve | DPA v6.4 effective 2026-04-03: Cloudflare as processor; EU SCCs (Modules 2/3), UK Addendum, Swiss adjustments, EU-US DPF; breach notice "without undue delay"; subprocessor changes listed ≥30 days before use, customer may object within 10 days | contractual | https://www.cloudflare.com/cloudflare-customer-dpa/ | 2026-12-27 | Contractual basis exists in principle; legal and privacy review is an external gate (OD-D, #37) |
| Cloudflare DPA | Free | Preamble names Self-Serve Subscription Agreement as a possible Main Agreement; Free plan not addressed explicitly | unknown | same | 2026-12-27 | Confirm acceptance mechanism with qualified legal reviewer |
| Cloudflare DPA | All | **No data residency/localisation commitment** in DPA text; processing may occur outside EEA/CH/UK under SCCs | contractual | same | 2026-12-27 | Do not claim "data stays in EU" based on the DPA |
| Subprocessors | n/a | Index page links two lists (services, professional services); names/locations/date not on index page | unknown (names not read) | https://www.cloudflare.com/gdpr/subprocessors/ | 2026-12-27 | Open linked lists before privacy notice is drafted |
| Data Localization Suite | Enterprise | Enterprise-only add-on (Geo Key Manager, Customer Metadata Boundary, Regional Services); page does not mention Workers or D1 | documented (marketing/product page) | https://developers.cloudflare.com/data-localization/ | 2026-12-27 | Not available on self-serve; D1 jurisdiction is the only documented self-serve pin found |

## 3. Better Auth (unapproved candidate)

| Product | Plan | Claim | Type | Source | Access | Consequence |
|---|---|---|---|---|---|---|
| better-auth | n/a | Latest 1.7.32, published 2026-12-23T23:28Z; licence field MIT; LICENSE.md "MIT License, Copyright 2024–present Bereket Engida"; `beta` tag 1.8.0-beta.13 | documented | https://registry.npmjs.org/better-auth ; https://raw.githubusercontent.com/better-auth/better-auth/main/LICENSE.md | 2026-12-27 | Permissive licence; fast release cadence = upgrade/maintenance load |
| better-auth | n/a | Dependencies include kysely (D1 via built-in Kysely adapter), jose, @noble/hashes, zod | documented | npm registry metadata | 2026-12-27 | Dependency surface larger than a minimal session library; supply-chain review needed |
| better-auth | CF Workers | Official Cloudflare guide: needs Node.js compat (default from compat date 2026-08-04, else `nodejs_compat`); secrets via `process.env` or `env`; rate limiting needs `CF-Connecting-IP` header else one shared bucket per path; `waitUntil` for background tasks; no pooled TCP DB drivers | documented | https://raw.githubusercontent.com/better-auth/better-auth/main/docs/content/docs/guides/cloudflare.mdx | 2026-12-27 | Supported pattern exists. Misconfiguring IP header silently breaks rate limiting |
| better-auth | D1 | `database: env.DB` shown; `getMigrations` works with built-in Kysely adapter incl. D1; D1 CLI can't reach DB so migrations run from a Worker endpoint (must be protected) | documented | .../docs/concepts/database.mdx (raw GitHub) | 2026-12-27 | Migration endpoint is a security risk if left exposed; prefer `wrangler d1 migrations` with generated SQL (technical recommendation) |
| better-auth | KV | Docs state Workers KV cannot meet `secondaryStorage` contract | documented | cloudflare.mdx | 2026-12-27 | Sessions/rate-limit counters stay in D1 → extra D1 reads/writes per authenticated request |
| better-auth | Default | Password hashing: scrypt (`node:crypto` on Node-like runtimes; pure-JS `@noble/hashes` fallback for unsupported runtimes); cookie cache for sessions optional (revoked sessions may live until `maxAge`) | documented | `packages/better-auth/src/crypto/password.ts`, email-password.mdx, session-management.mdx (raw GitHub) | 2026-12-27 | CPU cost of scrypt on Workers is **not documented**; with 10 ms Free CPU it is a likely failure → Unknown, must be measured |
| better-auth | n/a | Docs site www.better-auth.com not reachable; GitHub `docs/` used instead (may be ahead of or behind published site) | unknown | — | 2026-12-27 | Re-verify on official site |
| Alternative | n/a | Not assessed: no allowed source supports a comparison. Passwordless (email OTP/magic link) removes scrypt but raises email volume (Resend limits) | unknown | — | 2026-12-27 | Design trade-off for Owner |

## 4. Resend (unapproved candidate)

| Product | Plan | Claim | Type | Source | Access | Consequence |
|---|---|---|---|---|---|---|
| Resend | Free | $0; 3,000 emails/month; 100/day; 3 verified domains; 30-day data retention | pricing/limit | https://resend.com/pricing ; https://resend.com/docs/knowledge-base/account-quotas-and-limits | 2026-12-27 | ≤100 auth emails/day (sec. 7) |
| Resend | Pro | $20/month for 50,000 (the pricing page also lists a $90/month tier for 100,000; plan name not confirmed here); no daily limit; overage $0.90/1,000 (opt-in); 10 domains | pricing | resend.com/pricing | 2026-12-27 | Next step if the daily cap were hit; **no email provider is approved (OD-C) and a paid plan is spend, not approved** |
| Resend | All | API rate limit 10 requests/s per team (shared across keys); batch up to 100 emails per call; bounce rate must stay <4%, spam <0.08% | documented limit | quotas page | 2026-12-27 | Verification-email bursts need queuing/backoff |
| Resend | Free | Email data retention 30 days (non-Enterprise) | documented | quotas page | 2026-12-27 | Emails with tokens stored 30 days at provider (the first release is adult-only, 18+; verification-email content must not include age data); use short-lived single-use tokens |
| Resend | Free | Whether auth/verification/password-reset mail is permitted: AUP silent ("All mail must be sent to recipients who have explicitly opted in"; same rules every plan); dashboard docs list "password reset emails" as example transactional use | unknown / weak | https://resend.com/legal/acceptable-use ; https://resend.com/docs/dashboard/emails/introduction | 2026-12-27 | Reasonable to expect allowed but not confirmed: obtain written confirmation if chosen |
| Resend | n/a | DPA (updated 2025-12-31): Resend processor; EU SCCs, UK Addendum, DPF; primary processing in the United States; no named hosting region; deletion within 90 days after termination; 14 days' notice of new subprocessors | contractual | https://resend.com/legal/dpa | 2026-12-27 | Email addresses of participants go to a US processor: privacy-notice and legal-review item |
| Resend | n/a | Subprocessor list (updated 2026-12-09, all USA): AWS, Anthropic, Cloudflare, Google, Supabase, Vercel and others (22 entries) | contractual | https://resend.com/legal/subprocessors | 2026-12-27 | Long chain, includes AI vendor for "artificial intelligence" (purpose unclear): ask what customer data it touches |
| Resend | Free | "Multi-region is included" (pricing page; regions not named); DPA names none | marketing/unknown | pricing + DPA | 2026-12-27 | Do not claim EU email processing |
| Resend | n/a | npm SDK `resend` 6.51.2, MIT (not needed: plain HTTPS `fetch` suffices from a Worker) | documented | https://registry.npmjs.org/resend | 2026-12-27 | Avoid extra dependency |
| Alternative | n/a | Provider-neutral alternative not named: no allowed source supports a comparison | unknown | — | 2026-12-27 | Keep email behind a thin interface (technical recommendation) |

## 5. Versions and licences (npm registry, latest dist-tag)

| Package | Version | Licence field | Published | Source | Note |
|---|---|---|---|---|---|
| react | 19.3.1 | MIT | 2026-10-14 | https://registry.npmjs.org/react | |
| vite | 8.4.6 | MIT | 2026-12-24 | https://registry.npmjs.org/vite | `previous` tag 6.4.6; beta 8.5.0-beta.0 |
| hono | 5.0.6 | MIT | 2026-12-26 | https://registry.npmjs.org/hono | `latest-4` tag 4.13.28; v5 line only days old (5.0.0-rc.1 `next` tag existed) → major-version risk; Owner/Builder to pin deliberately |
| typescript | 7.1.2 | Apache-2.0 | 2026-12-17 | https://registry.npmjs.org/typescript | major 7 line; verify toolchain compatibility (Vite, Wrangler) |
| @cloudflare/workers-types | 5.20261223.1 | MIT OR Apache-2.0 | 2026-12-24 | https://registry.npmjs.org/@cloudflare/workers-types | |
| wrangler | 4.177.0 | MIT OR Apache-2.0 | 2026-12-22 | https://registry.npmjs.org/wrangler | Needs ≥4.34.0 for >20k static files |
| better-auth | 1.7.32 | MIT | 2026-12-23 | https://registry.npmjs.org/better-auth | see sec. 3 |
| resend (SDK, optional) | 6.51.2 | MIT | 2026-12-23 | https://registry.npmjs.org/resend | |

Compatibility between these exact versions was **not tested** (no installs performed).

## 6. Assumptions register

| # | Assumption | Status |
|---|---|---|
| A1 | Static asset requests do not consume the 100k/day Worker request quota | **Verified** (billing page) |
| A2 | D1 `batch()` is atomic | **Verified** |
| A3 | No interactive transactions in D1 | **Verified** (pages say BEGIN/COMMIT rejected) |
| A4 | Free-plan exhaustion is a hard stop for D1 and Workers | **Verified** for D1 and Workers requests (Error 1027); Free Workers fail-open/closed depends on route config |
| A5 | Time Travel 7 days on Free, always on | **Verified** (re-read 2026-12-27). 30 days needs Paid: not approved |
| A6 | Better Auth runs on Workers + D1 | **Verified** as documented (not tested) |
| A7 | scrypt hashing fits in 10 ms CPU | **Unknown** (likely false; needs local/synthetic measure) |
| A8 | One counted submission costs 3–5 D1 rows written (event/idempotency row + aggregate update + index rows) | **Estimated** (design-dependent) |
| A9 | Each auth'd request costs ≥1 session read (and sometimes a write) in D1 | **Estimated** (Better Auth behaviour not measured) |
| A10 | ≤1 verification/reset email per new account plus occasional resets | **Estimated** |
| A11 | Resend permits auth emails on Free | **Unknown** |
| A12 | Failed/rolled-back D1 statements are not billed | **Unknown** |
| A13 | D1 jurisdiction `eu` should be used | **Decision required** (Owner; irreversible after creation) |
| A14 | Paid plan ($5/month) acceptable | **Decision required** (Owner, billing; not approved) |
| A15 | Better Auth and Resend adoption | **Decision required** (unapproved candidates) |
| A16 | Cron Triggers deliver at-least-once | **Unknown** (design as idempotent either way) |
| A17 | Cloudflare DPA applies to Free accounts | **Unknown** (legal gate) |
| A18 | Workers/D1 data localisation beyond D1 jurisdiction | **Unknown**; DLS Enterprise only |

## 7. Free-tier saturation points (arithmetic from documented numbers)

Documented inputs: Workers 100,000 req/day; D1 writes 100,000 rows/day; D1 reads 5,000,000 rows/day; DB 500 MB; Resend 100/day and 3,000/month.
Estimates (labelled A8–A10, not facts): W = rows written per count submission; R = rows read per Worker request.

1. **D1 writes (probably the first wall).** Max submissions/day = 100,000 / W.
   - W=3 (insert event + update aggregate + idempotency row, no extra indexes): 33,333/day.
   - W=5 (two secondary indexes add 2): 20,000/day.
   - Auth writes (sessions, verification rows) share this 100k. So a design writing one row per tap would saturate at only 20–33k submissions/day, a few thousand active users. A design that lets clients batch counts (e.g. one submission = N counts, aggregate row updated once) reduces W per count proportionally.
2. **Workers requests.** 100,000/day ÷ (requests per active user per day). If a user makes 5 API calls/day (session check, submit, totals read, etc.), the cap is 20,000 active users/day; at 20 calls/day, 5,000. Static asset loads are free, so only `/api/*` counts. If W≥3, D1 writes saturate before Workers requests unless users mostly read.
3. **D1 reads.** 5,000,000 / R. R=20 rows (indexed queries): 250,000 requests/day, which exceeds the 100k Worker cap, so reads are not the binding limit if queries are indexed. One unindexed scan of a 100,000-row table = 100,000 rows read, 50 such scans exhaust the day: indexes are mandatory.
4. **Storage.** 500 MB per DB. If each stored event row ≈ 200 bytes including index overhead (Estimated), 500 MB ÷ 200 B = 2.5M rows. At 20,000 event rows/day that fills in ~125 days. Aggregating-only (no per-event rows) avoids this; note per-event rows are also a privacy trade-off. (Row size does not affect billing, only storage.)
5. **Resend Free.** 100 emails/day = at most 100 new verifications+resets per day; monthly 3,000 ÷ 30 = 100/day (the two caps coincide). Spike of e.g. 500 signups on one day would fail for 400 users (documented hard daily cap; behaviour on exceed e.g. error code not read).
6. **CPU.** 10 ms/request on Free. scrypt cost unknown (A7). If it exceeds 10 ms → Error 1102 for every login: the first practical blocker, independent of volume.

**When paid or new infrastructure may become necessary (technical recommendations for Owner decision; nothing approved):**
- Workers Paid ($5/month minimum) would need an Owner spend decision if: any password-hash/CPU-heavy work exceeds 10 ms; traffic approaches ~50% of 100k req/day or ~50% of 100k D1 writes/day (this ~50% trigger is a Builder indicator here; the proposed planning headroom in PR #79 / issue #12 is 60% of a quota, a different and still Proposed figure); or a spending-limit guardrail is wanted. Paid D1 allowances (50M writes/month ≈ 1.67M/day average) give ~16× the Free daily write cap (arithmetic: 50,000,000/30 = 1,666,667 vs 100,000).
- Paid cost sanity check: 10M requests included; at 30M requests in a month overage ≈ 20 × $0.30 = $6, so Workers cost is small. D1 writes: 100M rows in a month = 50M over × $1.00/M = $50 overage (documented rates; volume hypothetical).
- Resend Pro ($20/month) if verification emails regularly exceed 100/day.
- New infrastructure not required by documented limits for the MVP: Durable Objects/Queues only if a single-row hot counter proves a contention bottleneck (D1 is documented as single-threaded per database with throughput bounded by query duration, see section 9; actual write durations are Unknown).

## 8. Unknowns and how to verify them

| Unknown | How to verify (no purchase/activation) |
|---|---|
| scrypt CPU on Workers Free | Local synthetic benchmark with `wrangler dev`/Miniflare is not representative of production CPU; production measurement needs an Owner-authorised throwaway deployment. Alternative: design passwordless / WebCrypto PBKDF2 (documented platform primitive, not checked here) |
| D1 per-DB write throughput / contention | Partly resolved in section 9 (single-threaded, throughput bounded by query duration; no absolute figure). Real write durations remain Unknown: load-test locally with synthetic data (local SQLite ≠ D1) |
| Billing of failed/rolled-back statements | Check D1 pricing FAQ/community; or small synthetic test after Owner authorises a throwaway DB |
| Resend auth-email permission, data region, "AI" subprocessor use | Written query to Resend support (Owner/contact action) |
| Cloudflare DPA for Free accounts; subprocessor names | Open the two linked subprocessor lists; legal reviewer to confirm |
| Location hint changeability | Read D1 API/Wrangler reference for a "update database" parameter |
| better-auth docs site content vs GitHub `docs/` | Ask for `www.better-auth.com` allow-listing and re-check |
| Cron trigger delivery semantics | Read Workers scheduled handler docs (not opened) |
| Version compatibility (Vite 8, TS 7, Hono 5, Better Auth 1.7) | Local install and build in an unprovisioned scratch project (Builder task; I did not run it) |
| Turnstile privacy addendum, siteverify rate | Open Turnstile privacy addendum page |
| Pages vs Workers custom domain constraint | Owner confirms domain is/will be on a Cloudflare-managed zone (DNS change not done here) |

## 9. Delta: facts folded in from PR #61 (added after Checker review of the first head began)

**Owner instruction (recorded on PR #63, comment 8128143328):** this report is the single provider-limits source for #11; PR #61 is not carried forward. Facts below were unique to #61. Rows marked *re-read* were re-read by the Builder on 2026-12-27 from the raw page text (the Builder also re-read the Workers pricing and Resend quota pages for the rows previously marked *per #61*, which are now confirmed). A Checker verdict on the earlier head does not cover this section.

| Product | Claim | Label | Source | Consequence |
|---|---|---|---|---|
| D1 | Each database is single-threaded and processes queries one at a time. Maximum throughput depends on query duration: 1 ms average gives at most 1,000 queries/s, 100 ms gives 10; many small requests hit the limit earlier; `batch()` pays per-request overhead once. Excess concurrency is queued and a full queue returns an "overloaded" error. Queue size and the error's status code are not stated on the page | Documented (*re-read*; page modified 2026-12-23) | https://developers.cloudflare.com/d1/platform/limits/ | Replaces the "throughput not documented" unknown in sections 7 and 8 with a documented bound. No absolute writes/s figure exists; actual write durations are Unknown. Design client behaviour for "overloaded" and reuse the same idempotency key on retry |
| D1 | A write may commit even if the client times out or aborts a REST request; a dropped connection or 5xx can leave the outcome unknown | Documented (*re-read*; page modified 2026-11-30) | https://developers.cloudflare.com/d1/best-practices/retry-queries/ | Retry is the ordinary path, not the exception |
| D1 | Generate one `idempotency_key` per logical write; store it in a `UNIQUE` column; keep it "for as long as you accept retries" (no number of days given); example uses `ON CONFLICT ... DO NOTHING` inside `batch()` | Documented (*re-read*) | same | Key retention interacts with retention and deletion rules (Epic 1 O-8, O-9); not set here |
| D1 | Read-only queries are retried automatically up to two more times on retryable errors | Documented (*re-read*) | same | Applies to reads only |
| D1 | D1 REST API does not support `Idempotency-Key` on `/query` or `/raw` | Documented (*re-read*) | same | Idempotency must be in the schema, not the transport |
| D1 | Time Travel restore limit: 10 restores per 10 minutes per database (on the Limits page, not the Time Travel page); requires a database on the production storage backend; in-flight queries and transactions are cancelled during a restore | Documented (*re-read*) | limits page; https://developers.cloudflare.com/d1/reference/time-travel/ (modified 2026-12-08) | Restore runbook must not assume repeated rapid restores |
| Workers | Duration (wall clock) is not billed on Free; CPU time is the Free-plan constraint | Documented (*re-read*; Workers pricing page: no charge for duration on Free, CPU time 10 ms) | https://developers.cloudflare.com/workers/platform/pricing/ | Consistent with section 2.1 |
| Resend | Free quota stop returns HTTP 429 and the email is not queued or retried; quota counts sent and received mail; BCC recipients count separately; paid overage is off until an admin enables it | Documented (*re-read*; Resend account-quotas page; paid plans can turn on overage, it is not on by default) | https://resend.com/docs/knowledge-base/account-quotas-and-limits | Sign-in email design needs a defined failure path; no provider is approved (OD-C, #37) |
| Auth CPU | A retired trial reportedly measured 23 ms for sign-in CPU. Single measurement, no raw evidence (per the ADR-001 banner as cited by #61) | Unknown (unevidenced) | ADR-001 on `main` | Do not treat as a measurement. Measure CPU separately from wall-clock in #13's local run (local numbers are not Cloudflare numbers) |
| Data location | Worker-side location: D1 page points to Regional Services; not established here | Unknown | https://developers.cloudflare.com/d1/configuration/data-location/ | Legal and privacy question (#15, OD-D) |

Not taken from #61: its derived illustration W = 4 gives 25,000 counts/day. It is consistent with the W = 3 to 5 range in section 7 and remains an estimate.

## 10. Fit with the Owner's backup design targets (documented provider facts only)

- Free-plan Time Travel restores to any minute within **7 days**, which matches the Owner's working backup-retention target of 7 days (#37 O-5; comment 8123301463, confirmed 8127957049). 30 days needs a Paid plan, which is spend and is not approved, so the earlier 30-day figure is not used. The restore capability is documented on the Free plan; this does not prove that a restore works for this schema, nor that RPO 15 min / RTO 4 h are achievable (both remain provisional design targets, untested).
- A restore overwrites the database in place and rolls back everything after the chosen minute, including any deletion record held in that database. A second D1 database for the deletion journal is within the Free plan's 10-database limit (documented, section 2.2) and is approved for design and local testing only (O-9 / Q6); the resurrection risk is **not** accepted until it is implemented, tested and independently reviewed.
- Idempotency keys must be kept "for as long as retries are accepted" (retry-queries page; no figure given). The expiry and the reduced record kept after a monthly fold are Owner decisions O-3 / O-8; this report sets no figure.
- Rapid repeated restores are limited (10 per 10 minutes per database).

*All "technical recommendations" above are inputs for Owner decision only. This report approves nothing, authorises no purchase, provisioning, implementation or launch.*
