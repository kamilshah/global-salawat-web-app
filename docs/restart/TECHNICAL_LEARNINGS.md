# Technical learnings

**Phase 1 restart baseline, document 3 of 7.** Labels are defined in PROJECT_HISTORY.md. The prototype is "historical evidence, not an implementation to preserve". Source evidence is the code on branch claude/adr-001-review at `619a48d`, ADR-001, issue 2 and its comments, and PRs 18 and 19. Provider facts marked **[unverified]** could not be checked in this session.

## 1. What the prototype was

**[Fact]** A Cloudflare Worker (Hono) serving a React single-page app from static assets, with D1 (SQLite) as the database and Better Auth for Google sign-in. Two migrations; about 210 lines of API code; 17 passing tests (this review, local). It was a closed test: an allow-list of sign-in addresses, deployed once, now reported deleted.

## 2. Challenging the assumptions

| ADR-001 assumption | Evidence | Verdict |
|---|---|---|
| A static app and small API fit the free 10 ms CPU limit | Save 3 ms, load totals 3 ms, **Google sign-in callback 23 ms**, dashboard P99 44 ms; about 35 requests from one person (ADR-001) | **Not demonstrated for sign-in.** One reading, but 2.3 times the limit. The request succeeded, which is not a guarantee. **[Rec]** plan on a paid Workers plan if a full auth library is used, or measure a lighter design |
| Free tier is enough at small scale | 100,000 requests and 100,000 D1 rows written a day **[unverified]**. Measured 6 rows written per save | Holds at 1,000 to 10,000 users; fails by roughly 5,000 daily active users on D1 writes (COST_AND_SCALE_ASSESSMENT.md) |
| Better Auth is a good fit | The rate limiter is off unless `NODE_ENV` is `production`; ten sign-in starts in a row returned 200 locally. Enabling it alone creates one shared bucket; it also needs the client-address header setting. Counter is in memory | **Not a fit by default.** It works, but its safe configuration is non-obvious and was first misdiagnosed by a reviewer and then by a Checker, before both corrected it |
| Resend free (100 emails a day, 3,000 a month) | Issue 2 comment confirms the limits. Email link sign-in was never built | **The first paid trigger** for an email-first product (see cost document) |
| Running totals instead of recalculation | Works; but totals are keyed by user id inside a text key, so deletion needs string matching, and a late deletion race leaves orphans | Right idea; wrong structure |
| `eu` jurisdiction makes this EU data | D1 location covers storage only; Workers run globally **[unverified]**, the review says the privacy notice must not claim EU-only processing | Narrower than it sounds |
| Cloudflare was chosen because it was free | No alternative was costed (issue 2, issue 16 not done) | **Not tested.** Choice was by default, not comparison |

## 3. Contribution accounting: what the prototype did and why it must be redesigned

**[Fact]** From the source:

- One "entry" table row per save with a client UUID as its primary key, and a "total" table of running sums keyed by text such as `global`, `u:<user>`, `g:<group>`, `m:<group>:<user>`.
- A save is one D1 batch: add to each total only if the id is not already an entry, then insert the entry. Retried saves with the same id add nothing. This is a sound idea inside a single database.
- A correction sets a "deleted" flag and decrements the totals. There is no compensating entry, no reason, no actor, and the original stays in the same table.
- The idempotency key **is** the entry. The review (issue 2) and the audit both note: when old entries are purged (G-005), a late retry would count again.
- The entry id is globally unique, not scoped to the user. A different user reusing the same id receives success without counting; the Checker confirmed this by probe (PR 19).
- Saves are validated to 1 to 100,000 units each, with no per-user or per-day limit; 50 saves of 100,000 were all accepted (Checker probe, PR 19).
- The "day" is the server's UTC date.
- Retention (G-005) is not enforced: entries older than the window are hidden from the list but kept.
- Account deletion removes personal rows; global and group totals keep their counts. A save in flight during deletion can leave a row for a deleted user (reproduced by a second session, issue 2).

**[Rec]** Replace this with a **ledger and derived counters** design, to be settled in an ADR before any code:

1. An append-only `contribution` ledger: id, user id, recitation type, units, occurred-at (device time and zone), received-at (server), optional group id, optional intention id, kind (`add` or `correction`), reference to the entry corrected, and a client operation id.
2. Idempotency key is **(user id, client operation id)**, unique. A request with the same key and the same body returns the original result; the same key with a different body returns a conflict.
3. Corrections are new rows with negative units that point to the original. Never edit or hide the original.
4. Derived counters (user per day, user lifetime, group, global) change in the same transaction as the ledger insert, and a reconciliation query can recompute them from the ledger.
5. Keep idempotency keys for a fixed period (for example 30 days), and make the client discard operations older than that, so a late replay is rejected rather than recounted. This separates "keep personal detail for a month" (G-005) from "never count twice".
6. Aggregation: roll individual rows into per user per type per month totals after the window, plus an **anonymised** daily global series, so a global figure survives deletion of a person. The exact design is an Owner and privacy decision (OD-R08).
7. Server limits: per save, per user per day, per minute; sanity checks on rate of units per second.
8. Authorisation is checked **inside** the write (membership at write time), so a deletion or a group exit cannot race the save.

**[Unresolved]** A single global counter row is a hot spot. At a modelled 31 to 60 saves a second at 1 million registered users in a Ramadan peak, one D1 database serialises writes. **[Rec]** keep the design that updates a small number of rows per save and load-test it (issues 13 and 14); if needed, batch client side and increment the global counter in coalesced steps, or move the counters to a coordinating component. Do not choose the component before measuring.

## 4. Offline synchronisation

**[Fact]** Prototype: the page keeps a count and an in-flight batch in `localStorage`, retries with the same id, and clears storage on explicit sign-out. No service worker, so the app does not load offline. The queue key is not user-scoped, and an expired session does not clear it, so another person using the same browser can send the first person's unsent count under their own account (Checker, PR 19).

**[Rec]**

- Service worker for the shell; IndexedDB queue (more capacity and structured data than localStorage), keyed by user id.
- Each pending operation has an id generated on the device when the count is made, not when it is sent. Show "pending" until the server acknowledges.
- On sign-in as a different user, never reuse a foreign queue; ask what to do with it.
- Coalesce taps into batches (the prototype's idea is right) and cap batch size.
- Handle quota exhaustion and 429 responses by backing off, not by dropping operations.
- Background sync is not available in all browsers (notably iOS Safari; **[unverified]**). Syncing on app open is the safe baseline.

## 5. Group boundaries and permissions

**[Fact]** Prototype rules: roles are admin or member; non-admins get "not found" for admin routes (good: no existence leak); invite codes are permanent random identifiers until reset; the admin view returned each member's **all-time** total for the group, which exceeds G-013's "retention window, then monthly totals" (PR 19).

**[Rec]** For any later group release: deny by default; every query takes the group id **and** the caller id; automated tests for each cross-group and cross-user attempt (read, write, enumerate, replay); consent captured with a version and time; invite links with expiry and revocation; a documented admin handover and deletion rule (G-017 is a starting point).

## 6. Authentication

**[Fact]** Prototype: Google OAuth only; session 400 days, renewed daily on use (G-016); Google tokens, IP address, user agent and picture discarded at write; sign-in restricted to an allow-list.

**Options for the Owner's email-based direction** (not tested):

| Option | For | Against |
|---|---|---|
| Emailed one-time link or code, library (Better Auth or similar) | Standard; no password | Needs a sending provider; the 100 a day free limit; bots can burn it; library CPU cost unmeasured for this flow |
| Same, own minimal implementation | Smaller CPU; you control it | Security-critical code you must own and test |
| Google sign-in alongside email | Fewer emails, familiar | A second processor; not "email-based" strictly |
| Passkeys | No email each time; strong | New dependency and recovery complexity; unmeasured |
| External identity provider | Offloads security | Another processor, another bill, another privacy assessment |

**[Rec]** Decide in an ADR with measurements, covering: email delivery from a domain with SPF, DKIM and DMARC; one-use, short-lived, hashed tokens; same response for known and unknown addresses (no enumeration); rate limits per address and per client; session revocation; what "stay signed in until sign out" (G-016) means on a shared device.

## 7. Other findings carried from the reviews

| Finding | Source | Status |
|---|---|---|
| No separate test and production environments; production branch was the test branch | audit F-D1, PR 19 | Design the environments before the first deploy |
| Migrations were applied by hand in the dashboard, so the migration history table would not match | ADR review item 6 | Use the migration tool from day one |
| No monitoring, no behaviour when a daily quota is exhausted, no restore drill, no security headers, no caching of a public total | ADR review item 6 | Needed before a pilot |
| Per-request logs off to keep IP addresses out | `wrangler` config | Keep a design for errors and abuse signals without personal data |
| Local tests passed but live behaviour was never verified; reviews were AI-written and checked by the same model family | issue 2; audit F-G9 | Use an independent human or different-model review for security-critical code |
| Account deletion wipes keys by string-matching text keys | source | Use foreign keys and typed columns |

## 8. Cloudflare Workers and D1: a fair assessment

| Dimension | Assessment **[Rec]** |
|---|---|
| Cost at small scale | Excellent. Static assets are free **[unverified]**; a $5 plan removes the CPU question |
| Fit for counting | Workable. D1 is SQLite with one writer per database; transactions via batch. Adequate for tens of writes a second; unproven beyond that |
| Auth CPU | Real risk on the free plan; fine on paid |
| Data location | Storage region selectable at creation, not changeable; processing is global; contractual position unchecked |
| Backups and recovery | D1 has point-in-time restore for a limited period **[unverified: 7 days free, 30 days paid]**; export is available; a restore drill has not been done |
| Lock-in | Moderate: D1 is SQLite, so data is portable; Workers APIs and bindings are not |
| Observability | Basic logs and metrics; no traces or alerting setup assessed |
| Operations burden | Low |

**Alternatives that remain untested** (issue 16): a managed Postgres service in an EU region with row-level security (more mature relational features and standard tooling; free tiers pause or cap); Firebase (Google processor; email link limit without billing); a single small virtual server with Postgres (about £4 to £8 a month, **[unverified]**, more operations, full control). **[Rec]** Keep Workers and D1 as the leading candidate for the narrow first release **because it is the cheapest to operate and the data is portable**, but treat that as a hypothesis to confirm with ADR-001c and ADR-001d evidence, and keep the ledger design database-agnostic.

## 9. Observability, backup and recovery

**[Unresolved]** None of these was built.

**[Rec]** For a pilot: uptime check on the public total; error-rate and quota-use dashboard; alert when D1 writes or requests reach 70 per cent of any limit; structured error logs without user identifiers; a weekly export to a store the Owner controls; a restore rehearsal with synthetic data that proves the reconciliation query still balances afterwards; a one-page incident runbook. Recovery targets (RPO and RTO) are Owner decisions (OD-R20).

## 10. What to do first technically

1. Settle the ledger ADR (accounting, idempotency, corrections, retention, deletion).
2. Settle the sign-in ADR with measured CPU for each step.
3. Prove both with a synthetic-data spike inside the existing G-012 authority, including 500 concurrent saves, replays after purge, deletion during a save, and reconciliation.
4. Decide environments and release flow.
