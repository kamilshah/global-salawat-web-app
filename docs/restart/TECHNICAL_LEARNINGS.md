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
| Resend free (100 emails a day, 3,000 a month) | Issue 2 comment confirms the limits. Email link sign-in worked in a local throwaway prototype but was not built into the closed test | **The first paid trigger** for an email-first product (see cost document) |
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
- Account deletion removes personal rows; global and group totals keep their counts. That retention was not shown to be unlinkable (see section 3A). A save in flight during deletion can leave a row for a deleted user (reproduced by a second session, issue 2).

**[Rec]** Replace this with a **ledger and derived counters** design, to be settled in an ADR before any code:

1. An append-only `contribution` ledger: id, user id, recitation type, units, occurred-at (device time and zone), received-at (server), optional group id, optional intention id, kind (`add` or `correction`), reference to the entry corrected, and a client operation id.
2. Idempotency key is **(user id, client operation id)**, unique. A request with the same key and the same body returns the original result; the same key with a different body returns a conflict.
3. Corrections are new rows with negative units that point to the original. Never edit or hide the original.
4. Derived counters (user per day, user lifetime, group, global) change in the same transaction as the ledger insert, and a reconciliation query can recompute them from the ledger.
5. Keep idempotency keys (these are personal while they contain a user id, category 4 in section 3A) for a fixed period (for example 30 days), and make the **server** reject any operation older than that by comparing the operation's device-created time with the server clock, so a late replay from an old, unmodified client is rejected rather than recounted (a client discarding old operations is a courtesy, not the control). The device-created time can be forged by a modified client, so this check does not stop a deliberate one; per-save, per-day and rate caps (R12) are what bound a forged replay. What happens to a genuinely old offline count that is rejected is an open product question: it must be shown to the person as not counted, never silently dropped, and the "never lost" criterion in the roadmap applies only within the expiry period. This separates "keep personal detail for a month" (G-005) from "never count twice".
6. Aggregation: after the window, roll individual rows into aggregates so that a global figure can survive deletion of a person. **Do not assume** that per-user monthly totals or a daily global series are anonymous: see section 3A, which defines five categories, how deletion affects each, and the tests an aggregate must pass before it is called anonymous. The exact design is an Owner and privacy decision (OD-R08) and needs independent review before it is implemented.
7. Server limits: per save, per user per day, per minute; sanity checks on rate of units per second.
8. Authorisation is checked **inside** the write (membership at write time), so a deletion or a group exit cannot race the save.

**[Unresolved]** A single global counter row is a hot spot. At a modelled 31 to 60 saves a second at 1 million registered users in a Ramadan peak, one D1 database serialises writes. **[Rec]** keep the design that updates a small number of rows per save and load-test it (issues 13 and 14); if needed, batch client side and increment the global counter in coalesced steps, or move the counters to a coordinating component. Do not choose the component before measuring.

## 3A. Deletion, aggregation and anonymisation: what must be defined

**Status: [Unresolved] and [Rec].** This section states what the design must define and where the earlier text over-claimed. **Nothing here may be implemented until the design and its privacy implications have been independently reviewed** (OD-R08, OD-R16). It is not a legal conclusion: whether any retained data is anonymous or personal is a question for a qualified adviser (security review L3, L8).

**Correction to earlier wording.** Item 6 above and the product baseline said that monthly totals "keep counts without a name" and that a global series is "anonymised". That is not demonstrated. A monthly total kept **per user** is linked to the user for as long as the user identifier is kept, so, as a **working assumption to confirm with an adviser**, it is personal data, not an anonymous aggregate. Data should be called anonymous only where the design shows it cannot be linked back to a person, reversed, or used to single one out, taking into account the other data held and what an observer could learn.

### The five categories

| # | Category | Examples in this design | Identifies a person? | On account deletion **[Rec]** | Open question |
|---|---|---|---|---|---|
| 1 | **Personal contribution records** | Ledger rows with user id, units, time, optional intention; per-user daily and lifetime counters | Yes: directly linked to the account, and a count of religious recitations is potentially special-category data | Delete (or irreversibly unlink) in the same operation as the account, including any in flight (the prototype's save-during-deletion race must be closed in the write transaction) | Whether to keep any row for a short period for abuse or legal reasons, and for how long |
| 2 | **Pseudonymised records and linkage keys** | Per-user monthly totals after the retention window; the user id, an internal key or hash used to join records; an anonymised-looking id that can be matched back | Yes. **Working assumption: personal data**, because a pseudonym can be reversed while the key or the original id exists (confirm with a qualified adviser) | Delete the user id and every key that can link the record to a person; after that, treat the record as category 3 only if the checks below hold | Whether per-user monthly totals are needed at all. If they are not, do not create them |
| 3 | **Genuinely anonymised aggregates** | Global total and global daily or monthly series; counts across many people with no per-person link | Only if the design demonstrates it | Retain **only if** the checks below pass; otherwise treat as personal data and delete or coarsen | Minimum group size, the granularity of the series, and the singling-out test |
| 4 | **Idempotency and replay-prevention records** | (user id, client operation id) pairs and their outcomes | Yes while they contain a user id | Delete with the account. After the expiry period they are not needed; the **server** rejects operations older than the period, so a late replay is rejected, not recounted | The fixed expiry period; what a person is shown for an offline count older than the period |
| 5 | **Backups, exports and logs** | Database backups, point-in-time restore, weekly exports, operational logs | Yes: they hold categories 1, 2 and 4 until they expire | Deletion propagates only by **expiry**, unless the provider can delete a record from a backup. Define the maximum life of each copy and how a restored database is re-purged against a deletion list before use | The actual backup retention and whether a deletion list can be held without keeping personal data |

### Checks before anything is called anonymous

For category 3 data the design must answer, with evidence:

1. **Reversal.** Can anyone, with the database or with the database plus other data the project holds, recompute a person's contribution from the aggregates?
2. **Singling out.** Does any published or retained figure rest on so few people that one person's contribution is visible (for example a global figure on a quiet day, or a small bucket)? State a minimum number of contributors per published figure, or publish at a coarser granularity.
3. **Differencing.** If the public total is readable repeatedly, can an observer take the difference between two readings, or between the total before and after a deletion, and learn an individual's amount? Coarser or delayed publication, or noise, are options to evaluate.
4. **Residual links.** Do category 2, 4 or 5 data, or logs, still join to the aggregate? Is the deleted person's total removed from the aggregate (changing history) or retained (a figure that includes their count)? The Owner and an adviser must choose; either has consequences for the global total's integrity and for erasure.
5. **Change over time.** Retaining a person's contribution inside a total after deletion is a decision about retention, not proof that the total is anonymous.

### Effect of account deletion by category (summary)

| Category | Deleted | Retained | Retained only if |
|---|---|---|---|
| 1 Personal records | Yes | No | Not retained |
| 2 Pseudonymised records and keys | Yes (the keys); records become category 3 or are deleted | Only as category 3 | The checks above pass |
| 3 Anonymised aggregates | Not deleted | Yes | The checks above pass |
| 4 Replay records | Yes | No | Not retained |
| 5 Backups, exports, logs | By expiry | Until expiry | The expiry period and re-purge procedure are specified |

### Consequences for the earlier design items

- Item 6 (aggregation) is **not** settled. Prefer to design so that no per-user monthly record is created after the window, and keep only global aggregates that meet the checks, rather than keeping per-user monthly totals and relying on removal of the name.
- G-005 (individual rows about a month, then monthly totals) was recorded before this analysis. It is **[Agreed]** on a branch and is silent on these points; the Owner may wish to re-record it with them.
- Reconciliation (R9) proves the personal and global totals against **accepted entries** inside the retention window. After aggregation, reconciliation can only prove that aggregates equal the sum of what was aggregated, not re-derive it per person. State that limit in the design.
- A deletion test belongs in the first spike: delete a synthetic account during a save, after aggregation, and after a restore, and show that nothing links back.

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
3. Prove both with a synthetic-data spike, including 500 concurrent saves, replays after purge, deletion during a save, and reconciliation. **This needs a new Owner decision (OD-R29):** G-012 (branch only) approved only a bare sign-in page and counter to measure the free CPU limit, and G-014 was needed to widen it.
4. Decide environments and release flow.
