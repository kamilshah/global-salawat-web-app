# ADR-002 interface sheet (version 0.1, draft)

**Status:** Proposed (draft for Owner review). Companion to [ADR-002](ADR-002-core-counting-model.md); not an Owner decision and not a Checker PASS. It lives in `docs/adr/` because the ADR README governs that folder and no product-documentation folder exists on `main` yet.
**Rule (plan #49 §2):** WP2 (#52), WP3 (#53), WP4 (#54) and WP-D (#55) cite **only the names below**. A rename or addition comes back to WP1 and raises the version. Every value is `[TBD]`; names carry no value. Source for every row: #57 (TD id in the last column).

## 1. Ledger, tables and counters
| Name | Role | Core / other | TD |
|---|---|---|---|
| ledger (a row = a *submission*; physical table name `[TBD]`, #26) | accepted ADD and CORRECTION rows; ids strictly increasing, never reused | core writes; WP2 deletes only by fold or deletion move | 06, 07 |
| ledger attributes named in #57 | `kind` (ADD, CORRECTION), `units`, `source`, `group_id` (nullable), `accepted_at`, `effective_at`, `occurred_local_date`, `attributed_local_date`, `attributed_month`, `late_attribution`, `corrected_submission_id` (not a foreign key), `reason_code`; any other column `[TBD]` #26 | core | 03, 04, 06 |
| `operation_keys` | idempotency key `(account_id, op_id)`, payload hash, original response, `expires_at`; post-fold reduced record `(account_id, op_id, key_version, payload_hash, expires_at)` | core defines; **WP2 reduces and deletes (provisional)** | 03 |
| `timezone_history(zone, effective_from)` | server-instant zone history, not back-datable | core | 04 |
| `account_counters(lifetime_units, folded_units, last_accepted_at, last_period_id, ever_contributed)` | personal totals; `last_period_id`, `ever_contributed` are WP3 reconciliation fields | core; WP3 reads | 07 |
| `group_counters(total_units, folded_units, last_accepted_at)` | group totals | core | 07 |
| `global_counter(gross_added_units, corrected_units)` | `G`, `C`; internal exact `I = G − C`; never public | core writes; WP3 reads | 07 |
| `month_totals` (`accepted`, `live`, `aggregate`, `pool`, `gross`, `corrected`; units and rows) and `unattributed_pool` (`pool_*`) | per-month accounting | core updates `accepted`/`live`; **WP2 owns the rest** | 07 |
| `month_state` | OPEN … CLOSED (section 4) | **WP2** | 05 |
| `account_cap_ring` | rolling-24 h cap buckets; personal; deleted with the account | core defines; WP2 purges | 14 |
| `publication_basis`, `period_cohort` | latest published batch basis; cohort integers | **WP3** | 07, 13 |
| `deleted_account_markers`, `deleted_group_markers`, deletion journal | opaque deletion entries | **WP2** | 10, 11, 18 |

## 2. Invariants (defined once in ADR-002 TD-07; statements in #57 TD-07)
I1 account · I2 group · I3 Global equals months · I4 structural · I5 monotone `G`, `C` · I6 per-month conservation · I7 Global exactly once · I8a–d public value, stated in ADR-002 TD-07 (**provisional, owned by WP3**) · I9 cohort reconciliation (**provisional, owned by WP3**). Use these ids; do not restate the formulas differently.

## 3. Error and status codes
| Code | Where | Meaning | Permanence |
|---|---|---|---|
| `OP_CONFLICT` (HTTP 409) | TD-03 | same `(account_id, op_id)`, different payload hash | permanent |
| `already_accepted` (HTTP 200 body `status`) | TD-03 | duplicate after post-fold reduction; no timing, group or id | not an error |
| `OP_INVALID_TIME` | TD-04 | `claimed_age < −CLOCK_SKEW` | permanent |
| `OP_TOO_OLD` | TD-04 | `claimed_age > MAX_OP_AGE` | permanent |
| `LIMIT_EXCEEDED` | TD-06, 14 | cap, rate or correction-over-remaining | queued ops retry until `MAX_OP_AGE` |
| `MONTH_CLOSED` | TD-05, 06 | correction of a row whose month is not OPEN | permanent |
| `GROUP_MEMBERSHIP_INVALID` | TD-08 | account, membership or group state fails | permanent; client may resubmit personal-only as a new op |
| `ACCOUNT_DELETING` (HTTP 409) | TD-10 | deletion in progress; client keeps local data | **WP2 (provisional)** |
| `ACCOUNT_DELETED` (HTTP 410) | TD-10, 15 | client clears local data | **WP2 (provisional)** |
HTTP statuses not listed are `[TBD]` (#27). WP2/WP3 codes beyond these (for example `DUPLICATE_RUN`) stay on their own sheets.

## 4. State names
- Client queue (core, TD-02/15): QUEUED, SENDING, CONFIRMED, REJECTED_PERMANENT, EXPIRED.
- Ledger kinds (core): ADD, CORRECTION.
- Month states (**WP2**): OPEN, CLOSING, PLANNED, FOLDING, FOLDED, VERIFIED, CLOSED, HALTED(reason), CONTENDED. The core uses only "OPEN".
- Account and group states (**WP2**): ACTIVE, DELETING; `deletion_reason` USER or INACTIVITY (provisional, #57 M-2). **That rule is not yet reviewed; Checker findings on it are open (#57 comment 8128696461).** Do not treat it, or the `ACCOUNT_DELETING`/`ACCOUNT_DELETED` behaviour, as settled.

## 5. Parameters (names only; every value `[TBD]`)
Core-owned: `MAX_OP_AGE`, `CLOCK_SKEW`, `KEY_SLACK`, `KEY_RETENTION` (derived), `MAX_UNITS_PER_OP`, per-day cap, rolling-24 h cap, tap-plausibility rate, rate and burst limits, zone-change cap, correction rate cap.
Cited, owned elsewhere: `MONTH_GRACE`, `CLOSE_ELIGIBLE_AT`, `FOLD_*`, `RETENTION_INTERVAL`, `DELIVERY_ALLOWANCE` (**not approved**) (WP2); `PUB_*` (WP3). The register and any starting-value proposals live in #57 §K and move to WP-D (#55); none is Owner-approved. O-3 approves no cap; O-5 values are provisional targets, not parameters of the core.
Constraint (asserted at startup): `KEY_RETENTION ≥ MAX_OP_AGE + CLOCK_SKEW + KEY_SLACK`, `KEY_SLACK > 0`.

WP2/WP3-local names cited from #57 and **not defined by the core** (each package's own sheet or ADR defines them): `RETENTION_RUN`, `warned_at`, `period_id`, `last_boundary`, `fold_*` records (including `fold_chunk`), `DUPLICATE_RUN`, `QUOTA_UNAVAILABLE`, `FOLD_*`, `PUB_*`.

## 6. Time and month rules the core relies on
- `accepted_at = T`, one server read inside the transaction; the only clock for ordering, audit, key expiry and (WP2) inactivity.
- `effective_at = T − max(claimed_age, 0)`; local date in the zone in effect at `effective_at`; late attribution to the current local month when the month is not OPEN at `T`.
- The local month of any accepted `T` is OPEN (property in #57 TD-05; **provisional, owned by WP2**; tests TM-01, TM-09).

## 7. Contracts between packages
| The core exposes | WP2 must | WP3 must |
|---|---|---|
| ledger, counters, `operation_keys`, codes above | keep I1–I3 true at every commit in every fold and deletion chunk; never reuse ledger ids; reduce keys only as O-8 words it | read `G`, `C`, `I` without changing core counters; keep I8/I9 as defined |
| `accepted_at` authority | use it, never `effective_at`, for inactivity | publish no timing or sequence derived from it |
| at most one group; Global once (I7) | not credit Global in deletion | not expose individual participation |
| post-expiry rule (new op, caps apply) | keep key retention ≥ `KEY_RETENTION` | none |
The core requires: an OPEN predicate from `month_state`; `ACCOUNT_DELETING`/`ACCOUNT_DELETED` behaviour from WP2; nothing from WP3 except that publication stays a separate transaction (TD-09). Gates O-11, the O-12 split and the O-13 sole-owner rule are tracked in WP2/#42; no mechanism is defined here.

## 8. Change control
Version 0.1. Changes: new names or renames only through a WP1 PR that bumps the version and lists every dependent draft (#52, #53, #54, #55). Checker check: grep the drafts of #52 and #53 for backticked names absent from this sheet and list them as proposed renames.
