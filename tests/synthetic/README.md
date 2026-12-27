# Synthetic integrity suite

Executable test contract for the counting invariants. **Synthetic data only. Test oracle, not product code.**

- **Authority:** Owner decision OD-B in [#37](https://github.com/kamilshah/global-salawat-web-app/issues/37) (local synthetic ledger spike; no Cloudflare resources, no deployment, no cost). Not yet a row in the decision log.
- **Provisional:** written against the counting model in [#25](https://github.com/kamilshah/global-salawat-web-app/issues/25) revision 7, which is unmerged and still being worked on. When the ADR merges, reconcile this suite with it. Nothing here edits or pre-empts #25.
- **Dependencies:** none (`node:test`, `node:assert`, `Intl`). No change to `package.json` or CI; `npm test` discovers it.

## Layout
| File | Purpose |
|---|---|
| `lib/ledger.mjs` | In-memory reference ledger with injectable faults (protections that can be switched off) |
| `lib/invariants.mjs` | Independent checker: recomputes I1 to I8 from a snapshot, names the drifting counter, never repairs |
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
8. Retries are safe (replay, conflict, lost response, expired keys, two devices).
9. The public view carries only `total` and `label`, appears only above a cohort threshold, rounds, and is monotone.
10. Reconciliation names the corrupted counter for each injected fault (I1 to I4 and I6 to I8 by snapshot corruption; I5 by a single hand-built case). V1 and V2 halting are tested on a live ledger.

## Not tested (honest limits)
Protections **not** covered by a failing-when-removed test: the in-transaction eligibility re-check for inactivity deletion (a scan-versus-write race cannot occur in a serial model), purging a deleted account from the contributor cohort (the intended behaviour is itself a design question for #32), and `PUB_MIN_DELTA` on its own (equivalent to the monotone guard). Random runs do not exercise inactivity, restore or join/leave; those are scripted tests. Real concurrency or any database (the model is serial), D1 transaction behaviour, Worker CPU, quotas, backup tooling, time-zone history, the race between an inactivity scan and a late accepted write, the formal inference limits of the public total (k-1 colluders), accessibility, and authentication.
