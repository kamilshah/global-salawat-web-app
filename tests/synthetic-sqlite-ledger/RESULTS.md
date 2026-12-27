# RESULTS: count-write integrity spike (issue #14)

**Every result below is from a local SQLite run (`node:sqlite`, SQLite 3.54.1, Node v22.24.0), not Cloudflare D1.** Synthetic data only (`acct-001` style ids). No network, no Cloudflare resource, no dependency added (`node:sqlite`, `node:test`, `node:assert` only). Run date 2026-12-27.

## Environment and commands (exactly as run)

```
node -v                                   # v22.24.0
# node:sqlite works without flags; Node prints "ExperimentalWarning: SQLite is an experimental feature" on stderr only.
cd <this directory>
node --test --test-reporter=spec tests/synthetic-sqlite-ledger/*.test.mjs     # exit code 0
node --test tests/synthetic-sqlite-ledger/*.test.mjs                          # default reporter: # tests 61 / # pass 61 / # fail 0 / # skipped 0
node tests/synthetic-sqlite-ledger/mutation-report.mjs                        # why each disabled protection was detected
node tests/synthetic-sqlite-ledger/measure.mjs                                # local per-operation counts
SEEDS=7 node --test tests/synthetic-sqlite-ledger/random.test.mjs             # replay one seed
```
(`TMPDIR` pointed at a scratch folder so on-disk temp databases stay out of `/tmp`; the tests work with the default `os.tmpdir()` too. Use the explicit file glob: a bare `node --test` would also pick up unrelated `*.test.mjs` files if any are present.)

## Pass / fail counts (final run)

| Group | Tests | Pass | Fail | Skipped |
|---|---|---|---|---|
| `ledger.test.mjs` (15 scenarios) | 15 | 15 | 0 | 0 |
| `random.test.mjs` (seeds 1 to 25, 150 steps each) | 25 | 25 | 0 | 0 |
| `mutation.test.mjs` (8 disabled protections: 20 targeted checks incl. random runs, plus 1 control) | 21 | 21 | 0 | 0 |
| **Total** | **61** | **61** | **0** | **0** |

Test list (spec reporter, timings removed; the seeded runs are listed separately below):

```
✔ firstSubmit
✔ duplicateRetryReturnsOriginalAndChangesNothing
✔ sameKeyDifferentPayloadIsRejected
✔ distinctKeysAndAccounts
✔ simultaneousSameKeyAcceptedOnce
✔ interruptedAfterCommitThenRetryIsSafe
✔ interruptedBeforeCommitLeavesNothing
✔ failureDuringAggregateUpdateLeavesNoDrift
✔ partialBatchFailureRollsBackEverything
✔ correctionIsLinkedAppendOnlyAndAggregateFollows
✔ entriesCannotBeOverwrittenOrDeleted
✔ reconciliationDetectsInjectedDrift
✔ quotaRefusalBeforeBatchIsTypedAndLeavesNothing
✔ quotaRefusalMidBatchRollsBack
✔ queryPlansUseTheExpectedIndexes
✔ mutant no-unique: "duplicateRetryReturnsOriginalAndChangesNothing" fails
✔ mutant no-unique: "simultaneousSameKeyAcceptedOnce" fails
✔ mutant no-unique: "interruptedAfterCommitThenRetryIsSafe" fails
✔ mutant no-unique: some seeded random run fails
✔ mutant no-payload-check: "sameKeyDifferentPayloadIsRejected" fails
✔ mutant no-payload-check: some seeded random run fails
✔ mutant no-tx: "partialBatchFailureRollsBackEverything" fails
✔ mutant no-tx: "interruptedBeforeCommitLeavesNothing" fails
✔ mutant no-tx: "quotaRefusalMidBatchRollsBack" fails
✔ mutant no-tx: some seeded random run fails
✔ mutant app-aggregate: "failureDuringAggregateUpdateLeavesNoDrift" fails
✔ mutant app-aggregate: some seeded random run fails
✔ mutant no-overcorrect-guard: "correctionIsLinkedAppendOnlyAndAggregateFollows" fails
✔ mutant no-overcorrect-guard: some seeded random run fails
✔ mutant no-append-only: "entriesCannotBeOverwrittenOrDeleted" fails
✔ mutant blind-reconcile: "reconciliationDetectsInjectedDrift" fails
✔ mutant false-confirm: "quotaRefusalBeforeBatchIsTypedAndLeavesNothing" fails
✔ mutant false-confirm: "quotaRefusalMidBatchRollsBack" fails
✔ mutant false-confirm: "partialBatchFailureRollsBackEverything" fails
✔ mutant false-confirm: some seeded random run fails
✔ control: unmutated ledger passes all mutation-targeted scenarios and all seeds
✔ random run seed=1
✔ random run seed=2
✔ random run seed=3
✔ random run seed=4
✔ random run seed=5
✔ random run seed=6
✔ random run seed=7
✔ random run seed=8
✔ random run seed=9
✔ random run seed=10
✔ random run seed=11
✔ random run seed=12
✔ random run seed=13
✔ random run seed=14
✔ random run seed=15
✔ random run seed=16
✔ random run seed=17
✔ random run seed=18
✔ random run seed=19
✔ random run seed=20
✔ random run seed=21
✔ random run seed=22
✔ random run seed=23
✔ random run seed=24
✔ random run seed=25
```
(plus `random run seed=1` to `random run seed=25`, 25 lines, all passing.)

## Seeded randomised runs

Fixed seeds **1 to 25**, 150 steps each, PRNG `mulberry32(seed)`. Each step is a new ADD, a client retry of a pending entry, a replay of a confirmed entry, a correction (sometimes larger than the remainder), or an ADD retried with a changed payload; each attempt may be hit by a fault: none, simulated quota refusal, mid-batch failure, process death before commit, or process death after commit (reopen of the same file). An independent in-test oracle (not the database) holds the expected applied entries; after **every** step the test checks the public total, every account total, the entry count against the oracle, and `reconcile()` is clean. At the end a client "drains" all still-pending entries. On failure the message starts with `seed=N` and the run can be replayed with `SEEDS=N`.

Aggregate over the 25 seeds (computed from the diagnostics printed by the runs): 1,910 intents, 1,751 of them applied, 3,432 attempts (none: 2,600; mid-batch failure: 237; process death before commit: 197; process death after commit: 192; simulated quota refusal: 206), 0 invariant violations.

## Mutation evidence: does each test fail when its protection is removed?

Output of `node tests/synthetic-sqlite-ledger/mutation-report.mjs` (first line of the assertion that failed). `NOT DETECTED` count: **0**.

```
no-unique | duplicateRetryReturnsOriginalAndChangesNothing | detected: Expected values to be strictly equal:
no-unique | simultaneousSameKeyAcceptedOnce | detected: Expected values to be strictly deep-equal:
no-unique | interruptedAfterCommitThenRetryIsSafe | detected: Expected values to be strictly equal:
no-unique | randomRun | detected at seed 1: seed=1 step-context: retry of an applied entry must replay ()
no-payload-check | sameKeyDifferentPayloadIsRejected | detected: Missing expected exception: expected KEY_REUSED_DIFFERENT_PAYLOAD
no-payload-check | randomRun | detected at seed 1: seed=1 step-context: changed payload must be rejected
no-tx | partialBatchFailureRollsBackEverything | detected: Expected values to be strictly equal:
no-tx | interruptedBeforeCommitLeavesNothing | detected: Expected values to be strictly equal:
no-tx | quotaRefusalMidBatchRollsBack | detected: Expected values to be strictly equal:
no-tx | randomRun | detected at seed 1: seed=1 step-context: Expected values to be strictly deep-equal:
app-aggregate | failureDuringAggregateUpdateLeavesNoDrift | detected: entry must not survive without its aggregate
app-aggregate | randomRun | detected at seed 1: seed=1 step-context: Expected values to be strictly deep-equal:
no-overcorrect-guard | correctionIsLinkedAppendOnlyAndAggregateFollows | detected: expected CORRECTION_REFUSED
no-overcorrect-guard | randomRun | detected at seed 1: seed=1 step-context: Expected values to be strictly equal:
no-append-only | entriesCannotBeOverwrittenOrDeleted | detected: Missing expected exception.
blind-reconcile | reconciliationDetectsInjectedDrift | detected: Expected values to be strictly deep-equal:
false-confirm | quotaRefusalBeforeBatchIsTypedAndLeavesNothing | detected: write must be refused, not confirmed
false-confirm | quotaRefusalMidBatchRollsBack | detected: Missing expected exception: expected QUOTA_EXHAUSTED
false-confirm | partialBatchFailureRollsBackEverything | detected: Missing expected exception: expected STORAGE_TRANSIENT
false-confirm | randomRun | detected at seed 1: seed=1 step-context: fault mid must be a typed retryable refusal, got {"status":"accepted","entryId":-1,"units":9,"createdAt":1700000000010}
```

Protections disabled: unique key (`no-unique`), payload comparison (`no-payload-check`), transaction (`no-tx`), in-statement aggregate (`app-aggregate`: aggregate maintained by a second, separate commit), remaining-balance guard (`no-overcorrect-guard`), append-only triggers (`no-append-only`), reconciliation (`blind-reconcile`), refusal-not-confirmation (`false-confirm`). The control test shows the unmutated ledger passes every scenario and seed the mutants are judged by, so a mutant failure is not a broken scenario.

Limit: `no-tx` is **not** detected by `failureDuringAggregateUpdateLeavesNoDrift` because the insert and its trigger form one statement, which SQLite makes atomic even in autocommit. That is why the separate `partialBatchFailure...`, `interruptedBeforeCommit...` and `quotaRefusalMidBatch...` scenarios exist.

## LOCAL measurements (statements and rows changed)

Output of `node tests/synthetic-sqlite-ledger/measure.mjs`. "Rows changed" is SQLite's `total_changes()` difference: table rows including trigger writes, **excluding** index entries. It is **not** D1 `rows_written`, and `rows_read` is not available from `node:sqlite`.

| operation | SQL statements in batch | batches | rows changed (table rows incl. trigger writes, excl. index entries) | outcome |
|---|---|---|---|---|
| first submit (new account) | 2 | 1 | 4 | accepted |
| submit (existing account) | 2 | 1 | 3 | accepted |
| duplicate retry | 2 | 1 | 0 | replayed |
| correction | 2 | 1 | 3 | accepted |
| duplicate correction retry | 2 | 1 | 0 | replayed |
| refused correction (over-correct) | 2 | 1 | 0 | CORRECTION_REFUSED |

reconcile(): {"ok":true,"drifts":[]}

Index-plan check (`queryPlansUseTheExpectedIndexes`): the idempotency lookup uses `SEARCH entries USING COVERING INDEX sqlite_autoindex_entries_1 (account_id=? AND idem_key=?)`; the correction guard uses `SEARCH entries USING INDEX entries_corrects (corrects_id=?)`. The D1 read/write estimates in `docs/research/COUNT-WRITE-INTEGRITY.md` section 2 are derived from these plans and the SQL, and remain estimates.

## Defects found while building (kept as evidence the tests have teeth)

1. First trigger design used `INSERT ... VALUES (...) ON CONFLICT DO UPDATE` for `account_totals`. On a CORRECTION the proposed row violates `CHECK (corrected <= added)` before the conflict is resolved, so every correction failed with `INVARIANT_VIOLATION`; 29 tests failed in the first run. Fixed by `INSERT OR IGNORE` of a zero row followed by an `UPDATE`.
2. First reconciliation compared the global total only with the sum of account totals, so a write that bypassed the aggregate was not flagged globally. Fixed: the global row is compared with both the entries and the account totals.
3. The first random-run mutation harness silently ignored the mutant (the run overrode the fault list), so mutants looked undetected; fixed and re-verified (0 NOT DETECTED).

## Limitations

- SQLite behaviour is a model of D1, not D1. D1 is documented as SQLite-based and single-threaded per database, but it is a separate service with its own commit path, queue, retries and error surface.
- "Simultaneous" submissions are interleaved **deterministically** in one process using two connections and SQLite's write lock (`database is locked`). This is not parallel load and not D1's request queue.
- "Process death" is simulated by throwing from a hook and closing the connection (the OS-level equivalent of a kill is not exercised).
- Quota exhaustion is **simulated** by throwing the documented Free-plan error text; real D1 refusal timing (before or inside a batch) is unknown.
- The `batch()` emulation (`BEGIN IMMEDIATE` ... `COMMIT`) is my reading of the documentation, not D1's code.
- Data volume is tiny (hundreds of rows). Nothing about scale, latency or throughput is shown.
- The oracle in the random runs shares the author with the ledger; a Checker should review it for common-mode errors.

## What this does NOT show

- **No D1 behaviour** of any kind: no `batch()` call, no `meta.rows_read` / `meta.rows_written`, no D1 error object, no D1 consistency or durability.
- **No CPU or memory result**: no Workers runtime, no CPU-limit or memory-limit sufficiency.
- **No quota or billing result**: row counts are estimates from SQL and documentation; no allowance sufficiency is claimed.
- **No network, latency or region effects**, no read replicas, no multi-device real-world timing.
- **Nothing on groups, invitations, month folding, publication thresholds, deletion/retention, authentication, abuse limits or religious content.**
- **Not an implementation, launch or Owner-decision authority.**

## D1 guarantees: verified against documentation vs unknown

Verified in official docs (accessed 2026-12-27; detail and URLs in design section 3): G1 batch atomicity; G2 no interactive transactions; G3 constraint failure rolls back a batch; G4 single-threaded per database; G5 idempotent insert/trigger pattern; G6 write may commit after a timeout; G7 `meta.changes/rows_read/rows_written`; G8 row counting rules incl. index rows; G10 plan allowances and Free-plan refusal; G12 single-statement conditional write; G13 error catalogue; G14 triggers/`ON CONFLICT`/FKs; G15 batch limits; G16 primary vs replica.
Unknown or untested: G9 counting of trigger writes, skipped conflicts and rolled-back batches; G11 `changes()` across a batch (design avoids it); G13 whether quota refusal can occur inside a batch; G14 D1 behaviour of `INSERT OR IGNORE`, `RAISE()`, partial indexes and `WITHOUT ROWID` (standard SQLite, not individually documented for D1); G17 CPU/memory; G18 durability details beyond G1.
