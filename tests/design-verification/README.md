# Design verification (E1.1 / issue #25 revision 8.9)

Dependency-free `node:test` checks of claims made in the counting-model design, each against an **independent oracle**. **Synthetic data only. Not product code, not a test of any datastore.**

| File | Claim checked | Oracle |
|---|---|---|
| `timezone-closure.test.mjs` | Latest local month end is the UTC-12 one, so `CLOSE_ELIGIBLE_AT(M) = (M+1)-01T12:00Z + grace` is never early; the month of a late submission is never already closable; DST day lengths | the platform's Intl/ICU rules, scanned every 15 min (every minute for DST) over 24 months and every supported zone |
| `public-total-bounds.test.mjs` | I5 and I8a-d (replacing the withdrawn I8 formula); the counterexample; non-vacuity (bounds attained, `P` can decrease) | recomputation from the event log; exhaustive enumeration to length 7 |
| `corrections-and-keys.test.mjs` | remaining-unit rule is safe and maximal; post-expiry rule of TD-03 and its documented residual | properties over all request sequences; real-time arithmetic |
| `window-and-step.test.mjs` | PB-18 period cohort (distinct accounts since the last publication) against a raw-event-log oracle; PB-19 I8a-d with the stored step | randomised, with non-vacuity checks and mutants |
| `fold-checks.test.mjs` | V1 = accepted minus pool (I6); id-range fold chunks may split an original from its corrections (no FK; signed net counters); RS-05 deletion-entry model (entry after step 1, before step 2; crashes, outage, restore fence, restore to any earlier state); AG-21 signed aggregate and pool | randomised, with non-vacuity checks and mutants |

## Run
```bash
node --test "tests/design-verification/*.test.mjs"   # these files only
npm run check                               # everything, as CI does
```

## Limits (read before relying on it)
- Authority: the Owner's instruction of 27 Dec 2026 to verify #25 (synthetic, local, test-only). OD-B (#37) covers a local synthetic ledger spike; whether it also covers design-verification tests is for the Owner to confirm. Not a row in the decision log. No PR is open for this branch.
- Tests of the design, not of an implementation. The rules under test are small re-statements of #25; the oracles are independent of them, but a mistake in the shared reading of the spec would be shared.
- Serial and single-process: says nothing about D1, concurrency, CPU, quotas or Cloudflare.
- Time zones: the platform's tz data (Node/ICU), 2027-2028 only; the production runtime's data may differ. TM-01 (#25) specifies the transition-based CI check that would guard this.
- Not covered here: CONTENDED liveness, restore drills, RETENTION_RUN, product behaviour, privacy inference (the serial design simulations are on #25).
