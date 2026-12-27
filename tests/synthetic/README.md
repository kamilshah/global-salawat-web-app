# Synthetic integrity suite

Executable test contract for the counting invariants. **Synthetic data only. Test oracle, not product code.**

- **Authority:** Owner decision OD-B in [#37](https://github.com/kamilshah/global-salawat-web-app/issues/37) (local synthetic ledger spike; no Cloudflare resources, no deployment, no cost). Not yet a row in the decision log.
- **Provisional, and not reconciled with the live spec.** Written against the counting model in #25 revision 8 (including the Owner's accepted decision C-024: the public total is a rounded, batched view of the *current corrected* total and a later batch may decrease it). #25 is now closed and superseded by [#57](https://github.com/kamilshah/global-salawat-web-app/issues/57), the live counting design (a design under review, not an accepted or approved one). This suite has **not** been brought into line with #57: it covers part of it and diverges from other parts (see "Known divergences from #57" below). It does not claim conformance to #25 revision 8 or to #57. Revision 7's monotone publication and its I8 bound are withdrawn and no longer encoded here. Nothing here edits or pre-empts the design.
- **Dependencies:** none (`node:test`, `node:assert`, `Intl`). No change to `package.json` or CI; `npm test` discovers it.

## Layout
| File | Purpose |
|---|---|
| `lib/ledger.mjs` | In-memory reference ledger with injectable faults (protections that can be switched off) |
| `lib/invariants.mjs` | Independent checker: recomputes I1 to I7 and I8a to I8d from a snapshot, names the drifting counter, never repairs |
| `lib/harness.mjs` | Injected clock, external tally of accepted contributions, seeded PRNG |
| `lib/scenarios.mjs` | Seeded random runs and single-protection scenarios |
| `counting.test.mjs` | Duplicates, devices, offline, expiry, attribution, corrections |
| `lifecycle.test.mjs` | Month fold, interruption, deletion, inactivity, publication, reconciliation, recovery |
| `property.test.mjs` | 150 seeded random runs, invariants checked after every step |
| `mutation.test.mjs` | Removes the protections listed in that file one at a time (two publish guards together) and requires a failure |

## Mission invariants covered
1. Each accepted contribution counted exactly once: external tally versus counters (`counting`, `property`).
2. Group-attributed: personal, group and Global once each. 3. Personal does not touch a group.
4. Corrections are compensating entries; history is not rewritten; refused after closure.
5. Aggregation neither loses nor duplicates, including crash at each chunk and deletion mid-fold.
6. Account deletion never reduces Global. 7. Group deletion never reduces Global.
8. Retries are safe (replay, conflict, lost response, expired operations, two devices; operation keys themselves never expire in this model, unlike #57 TD-03).
9. The public view carries only `total` and `label`, appears only above a cohort threshold, rounds, and follows the corrected total (it may decrease at a later batch, C-024). Invariants I8a to I8d are **proposed in #25 and only evaluated here on a serial in-memory model; this suite does not prove them**.
10. Reconciliation names the corrupted counter for each injected fault (I1 to I4, I6, I7, I8b, I8c and the I8d non-negativity branch by snapshot corruption; I5 by a single hand-built case). **The I8d inequality itself (`-dC <= I - P < dG + step`) is evaluated but not shown to fail on any input**: deleting it, loosening it, or recording a stale `G` in `publish()` leaves every test green (independent Checker finding M-1 on this PR). V1 and V2 halting are tested on a live ledger.

## Not tested (honest limits)
Protections **not** covered by a failing-when-removed test: the in-transaction eligibility re-check for inactivity deletion (a scan-versus-write race cannot occur in a serial model), purging a deleted account from the contributor cohort (the intended behaviour is itself a design question for #32), and `PUB_MIN_DELTA` on its own (with the test parameters it equals `PUB_STEP`, so it is an equivalent mutant), plus I8a (no fault injection for a non-multiple of the step). Random runs do not exercise inactivity, restore or join/leave; those are scripted tests. Real concurrency or any database (the model is serial), D1 transaction behaviour, Worker CPU, quotas, backup tooling, time-zone history, the race between an inactivity scan and a late accepted write, the formal inference limits of the public total (k-1 colluders), accessibility, and authentication.

## Known divergences from #57 (not yet covered)
Section references are to #57 section D1 (TD numbers). These are recorded, not fixed here; reconciling them is a separate task and needs the design to be settled first. The ledger is an oracle for the #25 rev 8 behaviour, so a passing run says nothing about these.

**Contradicts #57 (the model does something #57 does not specify or forbids):**
- TD-03: operation keys are kept forever and a replay is answered from the stored response at any age. #57 has `expires_at` (`KEY_RETENTION`), a keyed-HMAC reduced record after the fold, and an `already_accepted` answer with no ids or timing. The "retry after the maximum age" test encodes the old behaviour.
- TD-10: account deletion removes the account from the contributor cohorts (`windowContributors`, `everContributors` lists). #57 keeps an integer cohort count (`period_cohort.n`, `ever_contributed`) and I9 reconciles it. The model also purges keys and writes a journal entry for every deletion, including an inactivity deletion; #57 writes entries for user-requested deletions only (M-2) and tracks `deletion_reason`.
- TD-11: `deleteGroup` is a single transaction. #57 makes it resumable in chunks (state DELETING, group_id set to NULL per chunk, then a final step).
- TD-12 / TD-18 / O-10: no restore guard. After `restore` the model does not disable inactivity deletion, does not reset `last_accepted_at` to the restore completion time and does not clear warnings. The restore tests cover re-purge from the deletion journal only.
- TD-18 / O-9 / Q6: the journal is an in-memory object that survives `restore`; the second-D1-database design, the restore epoch and the fence against old workers are not modelled. This does not show the resurrection risk is solved (it is not accepted until implemented, tested and independently reviewed).

**Not covered (no test):**
- TD-03: payload-hash fields, `sent_at` exclusion, processing order, and key expiry (including the day rounding, OF-11).
- TD-04 / TD-05: `effective_at` and late attribution are only partly modelled; `timezone_history`, zone-change caps and the TM-01 supported-zone transition scan are not.
- TD-05: month states CONTENDED, HALTED(reason) and the deadline/queue parameters; the fold lease.
- TD-06: reason codes and the correction rate cap. Corrections-in-different-chunks from the original is not exercised by the random runs.
- TD-07: I5 (G and C monotone) is covered by one hand-built case only; I9 (cohort integer reconciliation) is absent because the cohort is a list.
- TD-14: per-day and rolling-24 h caps, `account_cap_ring`.
- TD-12: warn-to-delete minimum interval (#41); deletion `+6 months + MAX_OP_AGE` is covered.
- TD-13 / #57 section 9 gate (a): `publish()` does not verify I3 at compute time (skip and alert, PB-12).
- #57 says the cumulative cohort counter is never decremented on deletion; here the cohort lists are purged on account deletion, so the count that gates the shown total can fall (see the TD-10 divergence).
- `DELIVERY_ALLOWANCE` (+1 day in the TD-12 inactivity timing) is an unapproved proposal and is not modelled.
- 7-day backup retention and the RPO 15 min / RTO 4 h targets: design targets only; nothing here tests them.

**Covered and consistent with #57** (serial in-memory model only): exactly-once acceptance by `(account_id, op_id)` with payload-conflict detection; compensating corrections within `remaining` and refusal once the month leaves OPEN; chunked fold with crash at each chunk and deletion mid-fold (I1, I2, I3, I6 at every commit); account deletion never reducing Global; closure instants (TD-05); inactivity warning at 5 months and deletion after 6 months + `MAX_OP_AGE` with cancel-on-contribution; public total rounded, batched, thresholded, non-monotone (C-024) with I8a-d evaluated from the stored publication basis (the I8d inequality is not mutation-tested; see item 10).
