# Count-write integrity: design analysis and local evidence (issue #14)

**Status:** DRAFT. A first independent Checker review (head `ef8bcb9`) had one major finding (no per-scenario row estimates for #12), now addressed in section 2.1; no Checker verdict covers the current head. Not an implementation authority. Synthetic data only. Adult-only (18+) first release is assumed; nothing here stores age data.
**Authority:** Owner decision OD-B (issue #37, comment 8106638273): local synthetic ledger spike on a local SQLite-compatible runtime; no Cloudflare account resources, no deployment, no cost.
**Labelling rule:** every executed result in this document is **"local SQLite (node:sqlite 3.54.1 under Node v22.24.0), not Cloudflare D1"**. Nothing here shows CPU-limit or quota sufficiency.
**Scope:** personal counts plus a maintained aggregate only. Groups, invitations, real accounts, monthly folding, publication thresholds, the O-3/O-8 idempotency-key expiry and reduced post-fold record, and the deletion journal (a second D1 database, O-9 / Q6: design and local testing only, resurrection risk not accepted until implemented, tested and independently reviewed) are out of scope and not decided here. Backup retention is the Owner's 7-day working target (O-5); Time Travel and restore are not exercised by this spike. A later batch may decrease the public total after a correction (C-024); `corrected` here only models that in the aggregate and sets no publication rule.
**Relation to PR #43:** the in-memory reference suite models the *rules* (serial, no database). This spike adds what that suite explicitly lists as untested: a real SQL engine, real constraints, two connections to one file, process death, and SQL-level statement counts. It does not duplicate #43's invariants I1 to I8.

Two kinds of statement are kept apart throughout:

- **DESIGN ANALYSIS** = reasoning and documentation, including estimates. Marked `[DESIGN]`, `[ESTIMATE]`, `[DOC]`.
- **EXECUTED TEST EVIDENCE** = something that was run and observed locally. Marked `[LOCAL TEST]`. Commands and output are in `tests/synthetic-sqlite-ledger/RESULTS.md`.

---

## 1. Proposed model `[DESIGN]`

### 1.1 Tables

| Table | Purpose | Key facts |
|---|---|---|
| `entries` | Append-only ledger. One row per accepted ADD or CORRECTION. | `UNIQUE (account_id, idem_key)`; `kind` in (`ADD`, `CORRECTION`); ADD has `units > 0` and no link; CORRECTION has `units < 0` and `corrects_id` -> an ADD row (`CHECK`, `FOREIGN KEY`); `payload` stores a canonical form of the request for key-reuse detection; partial index on `corrects_id`. |
| `account_totals` | Per-account aggregate: `added`, `corrected`, `entries`. | `CHECK (corrected <= added)`. Net = `added - corrected`. |
| `global_totals` | One row (`id = 1`): the same three counters across all accounts. Source for the public-total read. | Same `CHECK`. |

Reference schema: `tests/synthetic-sqlite-ledger/lib/ledger.mjs` (`SCHEMA`). The client-generated idempotency key is scoped **per account** (docs advise scoping keys to the authenticated account: see G5).

### 1.2 Write path: one atomic unit

One logical write is one `db.batch([...])` call with two statements:

1. **Insert (guarded by the unique key):**
   `INSERT INTO entries (...) VALUES (...) ON CONFLICT(account_id, idem_key) DO NOTHING`
2. **Read-back:** `SELECT id, kind, units, payload, created_at FROM entries WHERE account_id = ? AND idem_key = ?`

The aggregate is **not** updated by application code. An `AFTER INSERT ON entries` trigger updates `account_totals` and `global_totals` in the *same statement* as the insert, so:

- if the insert is skipped by `ON CONFLICT DO NOTHING` the trigger does not fire, so a retry cannot double count;
- if any aggregate update fails (for example a `CHECK`), the whole insert statement fails, and the batch rolls back.

This is the pattern the Cloudflare docs themselves recommend for applying an idempotent balance change once (G5, "Apply a balance credit once"). The alternative, application-issued aggregate `UPDATE`s guarded by `changes()`, was rejected because D1 does not document `changes()` across batch statements (UNKNOWN, see G11) whereas the trigger pattern is documented.

After the batch, application logic (no further DB access):

| Read-back row | `meta.changes` of statement 1 | Outcome returned to client |
|---|---|---|
| present, `payload` equal | 1 | `accepted` (new) |
| present, `payload` equal | 0 | `replayed` (original `entryId`, original `created_at`) |
| present, `payload` differs | 0 | typed error `KEY_REUSED_DIFFERENT_PAYLOAD`, nothing written |
| absent (CORRECTION only) | 0 | typed error `CORRECTION_REFUSED` |

A success response is produced **only after** `batch()` has returned. Any exception means: no confirmation to the client.

### 1.3 Corrections

A correction is a **new** `entries` row (`kind = 'CORRECTION'`, `units` negative, `corrects_id` = the original ADD). It is inserted with the same idempotency/aggregate mechanism, but its insert is `INSERT ... SELECT ... FROM entries a WHERE a.id = :target AND a.account_id = :account AND a.kind = 'ADD' AND a.units + COALESCE((SELECT SUM(c.units) FROM entries c WHERE c.corrects_id = a.id), 0) >= :units`. The remaining-balance check and the insert are one statement, so two concurrent corrections cannot both pass a stale check (D1 itself documents this "check and write in one statement" rule: G4/G12). Unknown target, another account's entry, or over-correction yields zero inserted rows and therefore `CORRECTION_REFUSED`.

`entries` is append-only: `BEFORE UPDATE` and `BEFORE DELETE` triggers abort. Open design question for #25/#32: account deletion and month folding will need a deliberate, audited exception to this rule. This spike does not decide that.

### 1.4 Reads

- **Public total:** `SELECT added, corrected, entries FROM global_totals WHERE id = 1` (one row). No scan of `entries`.
- **Own total:** one primary-key read on `account_totals`.

---

## 2. Reads and writes per operation `[ESTIMATE]`

**All row counts in this section are ESTIMATES derived by reading the SQL and the schema.** They are *not* D1 `meta.rows_read` / `meta.rows_written` measurements (none were possible: no D1). D1 documents that rows read means rows scanned and rows written includes one extra row per affected index (G8), but does **not** document how rows touched by triggers, by a skipped `ON CONFLICT DO NOTHING`, by index probes, or by a rolled-back batch are counted (G9, UNKNOWN). Estimates below assume the *least favourable plausible* counting (trigger writes counted; index entries counted).

Index assumptions: `entries` has the unique index `(account_id, idem_key)` (1 index entry per row) and a partial index on `corrects_id` (index entry only for corrections); `account_totals` is `WITHOUT ROWID` (one b-tree); `global_totals` has only its integer primary key.

| Operation | Statements (in one batch) | Reads (est.) | Writes (est.) | Where the numbers come from |
|---|---|---|---|---|
| **First submit, existing account** | insert+trigger, read-back | about 4 to 6 | **about 4** | Writes: `entries` row 1 + unique index entry 1 + `account_totals` update 1 + `global_totals` update 1. Reads: unique-index probe 1, trigger `INSERT OR IGNORE` probe 1, account row 1, global row 1, read-back index 1 + row 1. |
| **First submit, new account** | same | about 4 to 6 | **about 5** | As above, plus 1 for the new `account_totals` row (counted once if D1 counts a row once per statement, 2 if it counts the insert and the update separately: UNKNOWN). |
| **Duplicate retry** | insert (conflict, no-op), read-back | about 2 to 3 | **0** (est.; UNKNOWN whether the rejected insert attempt counts as a write) | Unique-index probe finds the key; `ON CONFLICT DO NOTHING` skips the row and the trigger; read-back = index + row. |
| **Correction** | insert-select+trigger, read-back | about 6 + 2k | **about 5** | Writes: row 1 + unique index 1 + partial index 1 + account update 1 + global update 1. Reads: target row 1, `SUM` over the k existing corrections of that target through the partial index (about 2 per correction: index entry + row), plus the same trigger and read-back reads as a submit. |
| **Refused correction** | insert-select (0 rows), read-back (empty) | about 2 + 2k | 0 | Guard fails before insert. |
| **Public-total read** | 1 | **1** | 0 | Primary-key read on `global_totals`. |
| **Reconciliation (full)** | 5 read statements | **about N + A + 1** (N entries, A accounts) | 0 | One full scan of `entries` for the `GROUP BY`, a scan of `account_totals`, the global row; the link and over-correction checks add further passes over corrections. Cost grows with N. |

**Local measurements that these estimates sit next to** `[LOCAL TEST]` (statements per batch, rows changed *as counted by SQLite*, which counts table rows including trigger writes but **not** index entries and is not D1's meter): first submit new account = 2 statements, 4 rows changed; submit on existing account = 2 statements, 3 rows changed; duplicate retry = 2 statements, **0** rows changed; correction = 2 statements, 3 rows changed; duplicate correction retry = 0 rows changed; refused correction = 0 rows changed. Adding the index entries by hand (+1 for the unique index on each new `entries` row, +1 more for the partial index on a correction) gives the writes in the table above (4, 5, 0, 5). Local `EXPLAIN QUERY PLAN` confirms the intended indexes are used (`SEARCH entries USING COVERING INDEX sqlite_autoindex_entries_1`, `SEARCH entries USING INDEX entries_corrects`) `[LOCAL TEST: queryPlansUseTheExpectedIndexes]`.

### 2.1 Per-scenario row estimates for the #12 matrix (ESTIMATE, not measured)

Issue #12 (ADR-001b workload scenarios) asks for D1 rows read and written per scenario. **Method:** scenario parameters (scale points 100 / 500 / 1,000 / 5,000 registered accounts; low / base / high usage profiles; 2x busy day; retries) are the proposed planning assumptions of #12 as encoded in PR #79's `model.mjs` (DAU share 10 / 20 / 30%, count batches per active user per day 2 / 5 / 10, retry multiplier 1.0 / 1.2 / 2.0). Per-operation costs are this section's estimates above: **new batch = 4 to 5 rows written and 4 to 6 rows read; duplicate retry = 0 rows written and 2 to 3 rows read**. Unique batches per day = registered x DAU share x batches per user x day multiplier; duplicate retries = unique batches x (retry multiplier - 1). Written range = unique batches x 4 to x 5; read range = unique batches x 4 + retries x 2 to unique batches x 6 + retries x 3. Percentages use the documented Free allowances (100,000 rows written/day, 5,000,000 rows read/day, access 2026-12-27). **Every figure is an ESTIMATE derived by arithmetic from estimates; none is a D1 measurement.** The count-write path only: sign-in, session, other API reads, new-account rows, corrections, the deletion journal and fold records are **not** included (PR #79 adds sessions/auth where stated; corrections cost about 5 writes and 6 + 2k reads each and are not scaled here). Burst and abuse scenarios add requests, not count-path rows: a burst is a rate (the 5x peak-hour rate is modelled in PR #79), and the assumed abuse traffic is unauthenticated and non-writing, so it adds 0 rows to this table. "Entries after 180 days" assumes the constant daily rate for the 180-day placeholder retention (an assumption, not an Owner figure); the last column is one full reconciliation (about N reads) as a share of the Free daily read allowance.

| Registered | Profile | Day | Unique batches/day | Rows written/day | % of 100k | Rows read/day | % of 5M | Entries after 180 days (N) | One full reconciliation, % of 5M reads |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|
| 100 | low | 1x | 20 | 80–100 | 0% | 80–120 | 0.0% | 3,600 | 0.1% |
| 100 | base | 1x | 100 | 400–500 | 0% | 440–660 | 0.0% | 18,000 | 0.4% |
| 100 | high | 1x | 300 | 1,200–1,500 | 2% | 1,800–2,700 | 0.1% | 54,000 | 1.1% |
| 500 | low | 1x | 100 | 400–500 | 0% | 400–600 | 0.0% | 18,000 | 0.4% |
| 500 | base | 1x | 500 | 2,000–2,500 | 2% | 2,200–3,300 | 0.1% | 90,000 | 1.8% |
| 500 | high | 1x | 1,500 | 6,000–7,500 | 8% | 9,000–13,500 | 0.3% | 270,000 | 5.4% |
| 1,000 | low | 1x | 200 | 800–1,000 | 1% | 800–1,200 | 0.0% | 36,000 | 0.7% |
| 1,000 | base | 1x | 1,000 | 4,000–5,000 | 5% | 4,400–6,600 | 0.1% | 180,000 | 3.6% |
| 1,000 | high | 1x | 3,000 | 12,000–15,000 | 15% | 18,000–27,000 | 0.5% | 540,000 | 10.8% |
| 5,000 | low | 1x | 1,000 | 4,000–5,000 | 5% | 4,000–6,000 | 0.1% | 180,000 | 3.6% |
| 5,000 | base | 1x | 5,000 | 20,000–25,000 | 25% | 22,000–33,000 | 0.7% | 900,000 | 18.0% |
| 5,000 | high | 1x | 15,000 | 60,000–75,000 | 75% | 90,000–135,000 | 2.7% | 2,700,000 | 54.0% |
| 1,000 | high | 2x busy | 6,000 | 24,000–30,000 | 30% | 36,000–54,000 | 1.1% | 1,080,000 | 21.6% |
| 5,000 | base | 2x busy | 10,000 | 40,000–50,000 | 50% | 44,000–66,000 | 1.3% | 1,800,000 | 36.0% |
| 5,000 | high | 2x busy | 30,000 | 120,000–150,000 | 150% (over) | 180,000–270,000 | 5.4% | 5,400,000 | 108.0% (over) |

(The 2x busy rows shown are the ones that matter; the other 2x rows are exactly twice the 1x rows for batches, writes and read ranges. The 2x "entries after 180 days" column doubles the 1x figure only to show the busy-day rate sustained, which is not a realistic steady state.) What this shows, as arithmetic and not as a finding: the count path alone stays inside the Free daily write allowance everywhere except 5,000 accounts at high usage on a 2x busy day; at 5,000 accounts and high usage the count path alone is about 75% of the daily write allowance on a normal day, above the 60% planning headroom proposed in #12 (Proposed, not approved). Reconciliation scale is a real constraint at the largest points: a single full reconciliation at 5,000 accounts and high usage after 180 days would read more than half of the Free daily read allowance, so reconciliation needs an incremental design before that scale (design option listed above; not built).

### 2.2 What the estimates imply (arithmetic on documented plan allowances, not a quota finding) `[ESTIMATE]`

Documented allowances (access 2026-12-27, pricing page last modified 2026-10-30): Workers Free = 100,000 rows written/day and 5 million rows read/day; Workers Paid = 50 million written and 25 billion read per month included (G10).

- At about 4 writes per accepted entry, the **Free** write allowance corresponds to **about 25,000 accepted entries per day** across the whole app (100,000 / 4), with reads far from binding for submits. This is a hard planning ceiling for any free-tier MVP and sets the "paid services may become necessary" trigger for #11 (Owner decision on spend is outside this document).
- Paid included writes, at about 4 per entry, correspond to about 12.5 million accepted entries per month before per-row charges.
- A full reconciliation scan costs about N reads. At N = 1,000,000 that is 1,000,000 reads, i.e. 20% of the Free daily read allowance in one run. Reconciliation should be run off-peak, on a schedule, and not per request.
- Counting rows written at about 4 per entry makes **write volume**, not storage or reads, the first limit to watch.

These are arithmetic on stated assumptions. They do **not** show that any real traffic fits; peak traffic shape, retries (a retry costs about 0 writes but 2 to 3 reads) and the Worker CPU budget were not measured.

---

## 3. Guarantees relied upon, checked against official Cloudflare D1 documentation `[DOC]`

Access date for every page below: **2026-12-27** (fetched as the Markdown rendering of each page; page `dateModified` shown). Status key: **VERIFIED** = the document says it in terms; **INFERRED** = follows from documented statements but is not stated; **UNKNOWN** = not documented or ambiguous; **NOT TESTED** = depends on D1 itself and no D1 was used.

| # | Guarantee | Status | Source and the words relied on |
|---|---|---|---|
| G1 | `batch()` is atomic: statements run in order in one SQLite transaction, all-or-nothing. | **VERIFIED** | https://developers.cloudflare.com/d1/worker-api/d1-database/#batch (modified 2026-12-08): "D1 runs the statements in order in one SQLite transaction and commits them together. If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect." |
| G2 | `BEGIN`/`COMMIT`/`ROLLBACK`/`SAVEPOINT` are rejected via a Worker binding; interactive transactions are not available; `batch()` is the way to commit several statements together. | **VERIFIED** | https://developers.cloudflare.com/d1/sql-api/sql-statements/#transactions (modified 2026-12-08); https://developers.cloudflare.com/d1/best-practices/query-d1/#conditional-atomic-updates (modified 2026-12-22): "D1 does not support interactive `BEGIN`/`COMMIT` transactions". The design therefore never issues transaction control. |
| G3 | A constraint failure inside a batch (for example a `CHECK`) rolls the batch back. | **VERIFIED** | d1-database page, "Multi-write atomic `batch()`": "a constraint fails and D1 rolls back the batch". |
| G4 | Each database processes queries one at a time (single-threaded); throughput is bounded by query duration; the queue can fill and return "overloaded". | **VERIFIED** (statement); that no other request's statement can interleave inside a batch is **INFERRED** from G1 + this | https://developers.cloudflare.com/d1/platform/limits/ (modified 2026-12-23): "Each individual D1 database is inherently single-threaded, and processes queries one at a time." "A database that receives too many concurrent requests will first attempt to queue them. If the queue becomes full, the database will return an 'overloaded' error." |
| G5 | Idempotent write pattern: `UNIQUE` key + `INSERT ... ON CONFLICT DO NOTHING` + `SELECT` in one `batch()`; trigger pattern applies an aggregate change only when a row is really inserted; keys should be scoped to the authenticated account and reuse with different parameters rejected; keep keys as long as retries are accepted. | **VERIFIED** | https://developers.cloudflare.com/d1/best-practices/retry-queries/ (modified 2026-11-30), sections "Deduplicate inserts with an `idempotency_key`" and "Apply a balance credit once". |
| G6 | A write can commit even if the caller timed out, was aborted, saw a dropped connection or a 5xx; the binding has no per-query timeout or `AbortSignal`; the REST API does not support an `Idempotency-Key` header on `/query`/`/raw`. | **VERIFIED** | retry-queries page ("A write may commit after a timeout"); https://developers.cloudflare.com/d1/best-practices/retry-queries/ ("A write may commit after a timeout") and https://developers.cloudflare.com/d1/observability/debug-d1/#d1-binding-timeout-behavior (no per-query timeout or `AbortSignal`; "do not assume D1 rolled it back") (modified 2026-12-08). This is exactly why the key is stored in the database. |
| G7 | Result `meta` carries `changes`, `changed_db`, `rows_read`, `rows_written`. | **VERIFIED** | https://developers.cloudflare.com/d1/worker-api/return-object/. The design uses `meta.changes` of statement 1 to tell "new" from "replay". |
| G8 | Rows read = rows scanned (indexes reduce scans); rows written = INSERT/UPDATE/DELETE; an index adds one written row per affected row; row size and column count do not change the count. | **VERIFIED** | https://developers.cloudflare.com/d1/platform/pricing/ (modified 2026-10-30), "Definitions" notes 1, 2, 4, 5, 6. |
| G9 | How rows are counted for: trigger-made writes; a skipped `ON CONFLICT DO NOTHING` insert; index probes; `INSERT OR IGNORE` no-ops; statements inside a batch that is then rolled back. | **UNKNOWN** | Not stated on the pricing or return-object pages. Estimates in section 2 therefore use stated assumptions. Should be measured on D1 in a later, separately authorised step. |
| G10 | Plan allowances and behaviour at exhaustion. Free: 100,000 rows written/day, 5 million rows read/day, reset 00:00 UTC; at the limit "you will not be able to run queries against D1" and the API returns errors saying the daily limit is exceeded. Paid: included 25 billion reads / 50 million writes per month, then per-million charges. Storage: Free 500 MB/db, Paid 10 GB/db. | **VERIFIED** for the figures and for Free-plan refusal; the exact errors are in G13 | https://developers.cloudflare.com/d1/platform/pricing/ ("What happens if I exceed the daily limits..."); https://developers.cloudflare.com/d1/platform/limits/. |
| G11 | The SQLite `changes()` function is usable across statements of a batch. | **UNKNOWN** | D1 says it is "compatible with most SQLite's SQL convention" (sql-statements page) but does not document this function. **Design avoids it.** |
| G12 | Guarded single-statement check-and-write (`UPDATE ... WHERE ... RETURNING`) is the documented way to avoid check-then-write races. | **VERIFIED** | query-d1 page, "Conditional atomic updates". The correction insert applies the same rule. |
| G13 | Error catalogue for the typed errors: Free daily write/read limit, `Exceeded maximum DB size.`, `Network connection lost.` (writes are **not** auto-retried; read-only queries are retried up to two additional times: confirmed on the debug-d1 and retry-queries pages, 2026-12-27), DB reset errors, `D1 DB is overloaded...`, numeric code 7429 (overloaded), timeouts. | **VERIFIED** (list of messages); which of them can arise mid-batch is **UNKNOWN** | https://developers.cloudflare.com/d1/observability/debug-d1/#error-list (modified 2026-12-08). `classify()` in the local ledger matches on these message texts. |
| G14 | Triggers, `ON CONFLICT DO NOTHING`, `CHECK`, `UNIQUE`, `FOREIGN KEY` are available; foreign keys are enforced by default. | **VERIFIED** for triggers (documented example), `ON CONFLICT`, constraints, FKs. `INSERT OR IGNORE`, `RAISE()`, partial indexes, `WITHOUT ROWID`, and `INSERT ... SELECT ... ON CONFLICT` are standard SQLite but **not individually documented for D1 (UNKNOWN on D1)** | retry-queries page (trigger and `ON CONFLICT`); https://developers.cloudflare.com/d1/sql-api/foreign-keys/: "By default, D1 enforces that foreign key constraints are valid within all queries and migrations." |
| G15 | `batch()` counts as one query against the per-invocation query limit; each statement still obeys per-statement limits (100 KB SQL, 100 bound parameters); the whole batch must finish within 30 seconds. | **VERIFIED** | limits page, "Batch limits" and footnote 3. |
| G16 | Reads go to the primary unless the Sessions API / read replication is used; a replica "may be arbitrarily out of date". The design uses no replicas. | **VERIFIED** | https://developers.cloudflare.com/d1/best-practices/read-replication/ (modified 2026-12-08). If replicas are ever enabled, the public-total read tolerates staleness but the idempotency read-back **must** go to the primary (it is inside the write batch, which is primary-only, so it does). |
| G17 | Worker CPU time and memory budgets per request. | **NOT TESTED** | Limits page says D1 work runs "within the Workers platform CPU and memory limits". No Workers runtime was used; the local run says nothing about CPU. |
| G18 | Commit durability, read-after-write behaviour of D1 across several locations, and failover semantics. | **UNKNOWN** | Limits page says writes "need to be durably persisted across several locations"; no further guarantee is documented in the pages read. Not relied on beyond G1. |

---

## 4. Failure and recovery cases

Each row states the **required safe-degradation behaviour**, the design mechanism `[DESIGN]`, and the executed local evidence `[LOCAL TEST]` (scenario names are in `tests/synthetic-sqlite-ledger/lib/scenarios.mjs`).

**Invariant for all rows:** a count is never silently discarded and never falsely confirmed. The server confirms only after `batch()` has returned. On any error the client keeps the entry **pending** and retries later with the **same key and payload**.

| Case | Required behaviour | Mechanism `[DESIGN]` | Evidence `[LOCAL TEST]` |
|---|---|---|---|
| **Interrupted after commit, before response** | Retry returns the original result; counted once. | Key is stored in the same commit as the entry; the retry hits `ON CONFLICT DO NOTHING` and reads back the original row (G5, G6). | `interruptedAfterCommitThenRetryIsSafe`: file-backed DB; process death simulated after `COMMIT`; reopen; retry = `replayed`; 1 entry; totals counted once; reconciliation clean. |
| **Interrupted before commit** | Nothing persisted; retry is accepted once. | Single transaction (G1). | `interruptedBeforeCommitLeavesNothing`: death with the transaction open; after reopen 0 entries; retry `accepted`. |
| **Client retry (duplicate)** | Original result, no write. | As above. | `duplicateRetryReturnsOriginalAndChangesNothing`: same `entryId` and `created_at`, 0 rows changed, state identical. |
| **Same key, different payload** | Refuse; write nothing. | `payload` comparison on read-back (G5: reject reuse with different parameters). | `sameKeyDifferentPayloadIsRejected`. |
| **Two devices, same key, simultaneous** | Accepted once; the other gets the original (possibly after a retryable "busy"). | Unique index; the second writer is serialised (D1 single-threaded, G4; local SQLite write lock). | `simultaneousSameKeyAcceptedOnce`: two connections to one file; the second is submitted while the first holds the write lock and is refused with retryable `STORAGE_TRANSIENT` (`database is locked`); its retry is `replayed`; one entry. **This exercises SQLite's lock, not D1's queue.** |
| **Two devices, different keys** | Both accepted. | No coupling between keys. | `distinctKeysAndAccounts` (also: a key is scoped per account). |
| **Failure between entry insert and aggregate update** | Entry and aggregate roll back together. | Trigger inside the insert statement; batch transaction. | `failureDuringAggregateUpdateLeavesNoDrift`: a connection-local failure is injected on the aggregate update; 0 entries, 0 totals, reconciliation clean; retry accepted. |
| **Partial batch failure** (statement 1 fails after statement 0 ran) | Whole batch rolls back; client sees a retryable error. | G1. | `partialBatchFailureRollsBackEverything`. |
| **Quota exhausted** (write refused) | Typed retryable `QUOTA_EXHAUSTED`; no partial state; client keeps entry pending; the same key succeeds exactly once when allowance returns. | `classify()` maps the documented error text; success is never returned on error. | `quotaRefusalBeforeBatchIsTypedAndLeavesNothing`, `quotaRefusalMidBatchRollsBack`: **simulated** by throwing the D1 error text from a hook. Whether D1 can refuse *mid*-batch, and whether it refuses a whole batch, is UNKNOWN (G13). |
| **Quota exhausted (reads, public total)** | Serve a clearly stale last-known value, or "unavailable"; never a made-up number. | Cache the last total outside D1 (design choice, [TBD] for #25). | Not tested. |
| **Constraint violation inside the aggregate** | Fail closed, not retryable, alert. | `INVARIANT_VIOLATION`. | Seen in development when a `VALUES`-upsert trigger tripped a `CHECK` on correction rows; the final trigger uses `INSERT OR IGNORE` then `UPDATE`. See RESULTS "Defects found while building". |
| **D1 reset / network lost** | Retryable; same key. Write queries are not auto-retried by D1 (G13). | Idempotent write (G5). | `partialBatchFailureRollsBackEverything` uses the documented message `Network connection lost.` |
| **Account/database storage full** | Refuse writes, typed, retryable only after operator action. | `Exceeded maximum DB size.` classified as quota. | Classification only (unit-level); no storage test. |

---

## 5. Reconciliation `[DESIGN]` with local evidence `[LOCAL TEST]`

**Definition.** The aggregate must equal the recomputation from the append-only entries:

- per account: `added = SUM(units of ADD)`, `corrected = -SUM(units of CORRECTION)`, `entries = COUNT(*)`; net = `added - corrected`;
- global: the same three figures, equal both to the sum over **entries** (source of truth) and to the sum over **account totals**;
- structure: every CORRECTION links to an ADD of the **same account**; for each ADD, total corrections do not exceed its units.

**Drift** is any difference. The reconciler **reports and never repairs** (repair is a separate, Owner-approved procedure). Reported kinds: `ACCOUNT_TOTAL_MISMATCH` (field, aggregate, expected), `MISSING_ACCOUNT_TOTALS`, `GLOBAL_TOTAL_MISMATCH`, `GLOBAL_VS_ACCOUNTS`, `BAD_CORRECTION_LINK`, `OVER_CORRECTED`.

`reconciliationDetectsInjectedDrift` injects six independent faults (an edited account counter, an edited global counter, a deleted totals row, a write that bypassed the aggregate, a correction pointing at nothing, an over-corrected original) and asserts the exact drift kinds; a clean ledger reports none. `reconcile()` is also asserted clean after every step of the seeded runs.

**Operational notes `[DESIGN]`:** full reconciliation costs about N reads (section 2); run on a schedule, not per request; an incremental variant (per account on demand, or by `id` range using a recorded watermark) is a possible later optimisation. A drift must stop publication of the affected figure until the Owner-approved procedure resolves it (consistent with V1/V2 halting in #25; not tested here).

---

## 6. Bottlenecks and risks `[DESIGN]`

1. **Single hot row `global_totals`.** Every accepted write updates it. D1 serialises per database anyway (G4), so contention is queueing, not lock errors, but it makes the write batch strictly serial and puts a floor on write duration. Throughput per D1's own formula is 1 / (query duration): at an assumed 5 ms per write batch that is at most about 200 writes/s (assumption, not measured). Mitigations if ever needed: sharded counters (N rows, summed on read) or deriving the public total less often. Not needed to prove integrity.
2. **Write amplification.** About 4 to 5 rows written per accepted entry (section 2) makes write volume the first plan limit (about 25,000 entries/day on Free by arithmetic).
3. **Unbounded `entries` growth** and linear reconciliation cost; interacts with #25 (monthly fold) and with deletion/retention (append-only trigger needs a governed exception).
4. **Trigger-hidden writes.** Aggregate updates are invisible in application code; the design relies on G5 documenting the pattern. Counting of trigger writes is UNKNOWN (G9).
5. **Idempotency-key lifetime.** Keys live as long as their `entries` rows. #25 must decide retention; once a key is deleted a late retry would double count. The design requires keys to outlive the client retry window (`[TBD]` by #25).
6. **Key abuse.** Account-scoped keys are client-generated; a client can mint unlimited new keys. Integrity (no double count of the same intent) is protected; **volume/abuse control is not** (rate limits and caps are out of scope here and belong to #25 / security work).
7. **Correction cost** grows with the number of corrections on one original (the `SUM` guard reads them all). Bounded in practice by a cap on corrections per entry (suggest [TBD]).
8. **Primary-only assumption.** No replicas; if read replication is enabled later, the write batch is unaffected but any pre-write read in application code would need `first-primary` (G16).
9. **CPU.** Not measured. The statements are index-point operations, but whether the Worker stays inside its CPU budget with trigger work is **unknown**.

---

## 7. What this document does not establish

The 2.1 per-scenario table is arithmetic on estimates (not measured). Further limits of the local evidence: the random runs never generate cross-account corrections, unknown targets or corrections of corrections (only the scripted scenarios cover those); the `a.kind = 'ADD'` clause in the correction guard is redundant with the sign check (an equivalent mutant); the harness `Ledger` constructor runs its schema `exec` without busy handling, so opening a connection under heavy write contention can throw a raw `database is locked` that `classify()` does not see (harness-only; the production path has no such constructor); the oracle and the ledger share an author, so a common-mode error in the shared rule for the remaining correction balance is possible (a first independent Checker re-derived it and killed an off-by-one mutant, which is evidence, not proof). `entries` is the audit trail: there is no separate audit table. Local runtime: `node:sqlite` needs Node 22 (`.nvmrc` = 22; verified on v22.24.0); it prints an `ExperimentalWarning` on stderr that does not fail the tests; the whole suite takes about 4 seconds.

No D1 behaviour was observed. No Worker, CPU, memory, latency, network, quota or billing behaviour was observed. D1's counting of rows for triggers, conflicts and rolled-back batches is unknown. Real two-device concurrency on D1 was not tested. Nothing here authorises implementation or a launch decision, and it makes no Owner decision.
