# ADR-002: Core counting model (ADR part 1 of the Epic 1 counting design)

**Status:** Proposed (draft for Owner review). **Not an Owner decision, not a Checker PASS, not Ready.** It does not approve the wider Epic 1 design, any implementation, infrastructure, spend, real data or deployment. Only the Owner's merge accepts it, and an independent Checker PASS on the exact head is evidence, not acceptance (O-4, O-6).
**Date:** 27 December 2026
**Replaced in part:** for counts outside groups made without an account, by [ADR-003](ADR-003-counting-without-an-account.md) (proposed, #202).
**Work package:** WP1, issue #51, under plan #49. Interface sheet: [ADR-002-interface-sheet.md](ADR-002-interface-sheet.md) (version 0.1, draft).
**Source:** the live counting specification, issue #57 (revision 1.1 text; TD-01…TD-04, TD-06…TD-09, TD-14, TD-15 and invariants I1–I9). It supersedes closed issue #25, which is history only. Owner decisions are cited by their #37 ids (O-n, R-n, Q-n) and by the draft DL-nn ids of #25 comment 8118826076. The decision-log rows are carried by WP0 (#50), not here.
**Tags** (as #57 §D0): **OP** Owner policy it implements · **TP** technical proposal, reversible, not an Owner decision · **EV** design-time evidence only · **UN** unresolved · **EX** external assessment required. "Provisional, owned by WP2/WP3" marks a point where the core touches lifecycle or publication; the future ADR (numbers [TBD], re-verified at creation, O-7; ADR-003 is now another subject) decides it.

## Context
Global Salawat counts self-reported Salawat submissions by signed-in accounts and shows personal, group and Global totals. Counting reliability matters more than anything else (AGENTS.md rule 7).

**Assumptions this ADR relies on (none is a claim of fact about production):**
- Recitation and linkable participation data are sensitive and minimised (rules 8, 9; R23, R24). Authentication proves control of a login account, not identity or personhood. There is no identity verification and no verification of recitation: counts are self-reported (R03, R04; DL-01) and public wording must not imply otherwise.
- The first release is adult-only (18+); the only age datum is that a tick-box confirmation was given and when (Q3, R26). Nothing here builds age handling; under-18 arrangements stay barred (rule 11).
- Synthetic data only until the Owner authorises otherwise (rule 13; OD-A, OD-B, R30, R31). Nothing is anonymous: aggregates are a design claim of "non-attributable" until the OD-D assessment (R24, R32).
- The stack in ADR-001 is accepted for synthetic, non-production work only (OD-A). Whether D1 serialises writes as TD-09 assumes is **unvalidated** (#57 §J.4).
- No religious text is authored or altered here (rule 6).

**What this ADR does not decide.** Month lifecycle and fold (TD-05), account and group deletion (TD-10/11), inactivity (TD-12), audit (TD-17), backup/restore and the deletion journal (TD-18) are WP2 (#52). The public total, publication, privacy classification and the enforcement of I8/I9 are WP3 (#53). Test catalogue WP4 (#54), parameter register and traceability WP-D (#55). Parameter **values** are decided by none of them: every one is `[TBD]` here.

## Options considered
Alternatives are the Builder's drafting for Owner review, with #57's reasons where #57 gives one; none was put to the Owner. Per TD:

| TD | Alternative considered | Why not chosen (source) |
|---|---|---|
| 02 | Persist pending/unconfirmed ops server-side | Pending client counts must never reach any total; only accepted rows are persisted (TD-02) |
| 03 | Key held on the ledger row | Rows are folded away; the key must not depend on them (TD-03) |
| 03 | Keep full keys and responses forever | Linkable activity metadata; O-8 allows only the reduced record, conditionally |
| 03 | Reject nothing after key expiry; answer from memory | Post-expiry ops are validated as new, never answered from memory (TD-03) |
| 04 | Attribute by the device's absolute clock | Untrusted; only `claimed_age` is used (TD-04) |
| 04 | Back-date into closed months | Closed months are immutable; late attribution to the current month instead (TD-04) |
| 06 | Edit or delete rows in place | Silent alteration breaks rule 7; compensating rows only (TD-06) |
| 07 | Derive totals on read from rows only | Rows are folded away, so counters plus rows are the model (TD-07) |
| 08 | Several groups per submission; Global as a second contribution | R06/DL-03: at most one group, no second Global contribution |
| 09 | Optimistic merge of concurrent writes | One transaction with guards inside it (TD-09); equivalence must be shown for any store that does not serialise |
| 14 | Fix numeric caps now | No cap approved (O-3); method only, values `[TBD]` |
| 15 | Server-side pending state | Same reason as TD-02 |

## Decision (proposed)
### D0. Vocabulary
*Submission* = an accepted ledger row. *op* = a client request carrying `op_id`. *T* = the server clock read once inside the accepting transaction. *Fold* = atomically moving net units of ledger rows into an aggregate while deleting those rows (WP2). Names are those of the interface sheet.

### TD-01 Eligibility — OP R01, R02 (DL-01, DL-03, DL-05); TP detail; owners #26, #27
A contribution is eligible iff it is an accepted ADD of the single, immutable **default Salawat type**, net of accepted corrections. Personal, group-attributed and "parent-entered" submissions are all eligible; in the adult-only release a parent-entered submission is an ordinary own-account submission with no distinguishing field or flag (R05; #57 TD-01, a technical reading, tag TP: Q3 itself says nothing about parent-entered eligibility; see cross-package point 7). Any other type reference is rejected. Custom types are out of Epic 1 (TD-20).
*Consequence:* one rule decides what Global counts. Adding a type later needs a new decision, not a flag.

### TD-02 States — TP; owners #27, #30
Only accepted submissions are persisted. The client queue states are QUEUED → SENDING → CONFIRMED | REJECTED_PERMANENT | EXPIRED. Pending client counts are never counted server-side.
*Consequence:* the "pending" figure a user sees is local only; the server cannot lose or double a pending count because it never holds one.

### TD-03 Idempotency — TP; residual risk OP O-3; reduced record OP-conditional O-8 + EX; caps UN; owner #27
1. **Key** `(account_id, op_id)`. `operation_keys` holds a payload hash over `(op_id, kind, units, source, group_id, claimed_occurred_at, corrected_submission_id, reason_code)` (never `sent_at`), the original response (submission id, `accepted_at`, attribution) and `expires_at = accepted_at + KEY_RETENTION` (exact before the fold, rounded up to the day after it). A key is honoured while `T < expires_at`.
2. **Processing order** (normative): authenticate → account state → key lookup (same hash ⇒ return the original, **no re-validation of time, limits or month**; different hash ⇒ `OP_CONFLICT`, HTTP 409) → field validation → time validation (TD-04) → caps and rate (TD-14) → month, group and remaining guards → write.
3. **Constraint:** `KEY_RETENTION ≥ MAX_OP_AGE + CLOCK_SKEW + KEY_SLACK`, with `KEY_SLACK > 0`, asserted at startup. All three values `[TBD]`.
4. **Guarantee and limit (C-025).** Within `KEY_RETENTION` the key gives exactly-once for any client that reuses its `op_id` (retry, lost response, two tabs). The age check bounds the *claimed* age only. It is a consistency and abuse-bounding control, **not** a replay-proof or security guarantee against an authenticated account holder, who can send a new `op_id` within the caps (counts are self-reported).
5. **Post-expiry rule (technical decision, reversible):** an expired key is not recognised. The request is validated as a **new** op (TD-04 bounds, TD-14 caps) and never answered from memory. For a client whose clock stayed consistent the retry is rejected `OP_TOO_OLD`. A client whose clock moved backwards, or a deliberately modified client, can obtain a second acceptance.
6. **O-3 (applied as #37 words it):** that bounded residual duplicate-count risk after key expiry is **accepted by the Owner** for self-reported counts, subject to documented count caps, rate limits, monitoring, testing and the integrity/privacy risk assessment. **No numeric cap is approved**; no external assessment is waived. Tests OF-06, OF-10.
7. **O-8 (applied as #37 words it, conditional):** after a month is folded the key is reduced to `(account_id, op_id, key_version, payload_hash, expires_at)`: a keyed hash, day-rounded expiry, no original response, no full contribution record, deleted at expiry or with the account; purpose: recognise late retries and prevent double counting. The `payload_hash` is a keyed HMAC with a key version; secrets are kept at least `KEY_RETENTION` and rotation never invalidates live keys (#57 TD-03). A duplicate then returns HTTP 200 `{status: "already_accepted"}` with no timing, group or id. **Provisional, owned by WP2** (fold and reduction mechanics, `RETENTION_RUN`). The bounded retention of linkable activity metadata must be in the OD-D privacy assessment, which has **not** passed.
*Consequences:* a user-visible retry is always safe inside the key window; outside it the system favours not rejecting an honest user over perfect duplicate prevention, which is the risk O-3 accepts.

### TD-04 Time and attribution — OP R12 (DL-06, DL-11 confirmed Q2); TP; owners #26, #27, #29
Six distinct things: (1) *performed time*, unknowable, never stored; (2) *client claims* `claimed_occurred_at` and `sent_at`, untrusted, used only to compute `claimed_age = sent_at − claimed_occurred_at`, held only in the key hash, never on the ledger; (3) *received time*, for rate limiting and logs only; (4) *accepted time* `accepted_at = T`, authoritative for ordering, sync, audit, inactivity and key expiry, returned unchanged on idempotent retry; (5) *account zone*, one IANA zone per account with `timezone_history(zone, effective_from)` in server instants, not back-datable, changes rate-capped; (6) *attribution*: `effective_at = T − max(claimed_age, 0)`; `occurred_local_date` is its date in the zone in effect at `effective_at`; `attributed_local_date` and `attributed_month` equal it **unless that month is not OPEN at T**, when the submission is **late-attributed** to the local date of `T` in the current zone (`late_attribution = true`, returned and shown to the user).
- **Validation:** `−CLOCK_SKEW ≤ claimed_age ≤ MAX_OP_AGE`, both inclusive; else `OP_INVALID_TIME` (below) or `OP_TOO_OLD` (above), both permanent.
- **What holds whatever the client sends:** the absolute device time is never used; `effective_at ∈ [T − MAX_OP_AGE, T]`; a dishonest client can shift personal day/month attribution by at most `MAX_OP_AGE` and never into a non-OPEN month; Global, lifetime and group totals do not depend on dates; a zone change never moves an existing submission to another day or month (zone changes affect only `effective_at` after the change instant; an `effective_at` before the first zone-history row uses the zone recorded at account creation, #57 TD-04). **Not guaranteed:** that an op was performed within `MAX_OP_AGE`. No text may claim a client timestamp proves when an op was performed.
- Hijri dates are never stored or used (DL-11, Q2; display is outside Epic 1, TD-20; hard rule 6).
- **Provisional, owned by WP2 (TD-05):** "OPEN at T" is a predicate supplied by the month state; the core assumes only that the local month of any accepted `T` is always OPEN (#57 TD-05 property, tests TM-09) and that closing happens no earlier than `CLOSE_ELIGIBLE_AT(M)`. `MONTH_GRACE`, `CLOSE_ELIGIBLE_AT`, the UTC−12…+14 supported-zone bound and its CI scan (TM-01) are WP2's.
*Consequences:* personal daily totals follow the account zone; Global never depends on dates; an offline op that arrives after its month closed still counts once, in the current month, and the user is told.

### TD-06 Corrections — OP R09 (DL-08, DL-14); TP; EV synthetic; owners #31, #27
A correction is a compensating CORRECTION row (negative units), same account, with its own `op_id`, and an optional reason code from a fixed set. Only the submitter corrects; group owners cannot (DL-14). It is accepted only while the original's `attributed_month` is OPEN, and takes the original's month. Rules, enforced inside the correcting transaction: `0 < units ≤ remaining`, where `remaining = original − Σ corrections` is computed there from live rows, else `LIMIT_EXCEEDED`; a correction of a correction, of another account's row, or by an account in DELETING is rejected; a closed month ⇒ `MONTH_CLOSED`. `corrected_submission_id` is **not** an enforced foreign key (corrections can land in different fold chunks). A correction carries its original's *current* `group_id` and adjusts a group counter only if the group still exists. **Ledger ids are strictly increasing and never reused**, also after the table empties (fold cursors depend on it).
*Consequence:* history is never rewritten, and a correction can lower Global (WP3 decides what the public value does about that, DL-21).

### TD-07 Counters and invariants — TP; EV synthetic simulation; owners #26, #27, #40
Counters: `account_counters(lifetime_units, folded_units, last_accepted_at, last_period_id, ever_contributed)`; `group_counters(total_units, folded_units, last_accepted_at)`; `global_counter(gross_added_units = G, corrected_units = C)` with internal exact total `I = G − C`; per-month `month_totals`; `unattributed_pool`. Accepting an ADD is one transaction: ledger row, key, account lifetime, group total (if attributed), `G`, month `accepted`/`live`, `last_accepted_at = T`. A correction subtracts from the same counters and adds to `C`. Repair recomputes counters from `folded + live`, never edits the ledger, never treats the live ledger as complete history.

**Invariants (defined here once; the sheet lists them by id; no other package restates them differently):**
| Id | Statement | Enforcement owner |
|---|---|---|
| I1 | account `lifetime = folded + live_net`, true at every commit, including mid-deletion | core (accept/correct); WP2 (deletion move credits `folded_units`) |
| I2 | group `total = folded + live_net` | core; WP2 (group deletion) |
| I3 | `I = Σ_M (aggregate + pool + live)`; `G = Σ_M gross`, `C = Σ_M corrected` | core counters; WP2 (month columns) |
| I4 | structural: unique `(account, op)`; corrections reference same-account originals; remaining ≥ 0; sign-constrained kinds; `accepted_*`, lifetime and group totals ≥ 0; `live_*`, `aggregate_*`, `pool_*`, `folded_units` are signed net quantities, so no CHECK on them | core, WP2 |
| I5 | `G` and `C` monotone non-decreasing; `I = G − C ≥ 0`. Holds **between restores only**: a restore can lose accepted ops and lower counters (#57 TD-18; restore is WP2, so tests must not state I5 unconditionally) | core; WP2 (restore) |
| I6 | per month `accepted = live + aggregate + pool` (units) | WP2 |
| I7 | each submission contributes to Global exactly once, whether or not a group is attributed (one row, one nullable `group_id`) | core |
| I8 | Public value, quoted from #57 TD-07 (no change). Let batch `k` be the latest published batch, `P = floor_step(I_k)` as published, `ΔG = G − G_k`, `ΔC = C − C_k` (both ≥ 0 by I5). All of I8a–d use the `step` stored in `publication_basis`, never the current `PUB_STEP` (test PB-19). **I8a** `P` is absent or a non-negative multiple of `PUB_STEP`; **I8b** `P = floor_step(I_k)`, hence `0 ≤ I_k − P < PUB_STEP`; **I8c** `P ≤ floor_step(G)`; **I8d** `−ΔC ≤ I − P < ΔG + PUB_STEP`. `P` need not be monotone (DL-21). Derivation: `I − P = (ΔG − ΔC) + r`, `0 ≤ r < PUB_STEP` | **provisional, owned by WP3** (enforcement and tests); the statement is defined here so it exists in the repository |
| I9 | reconciliation: `period_cohort.n ≥ |{accounts with last_period_id = period_id}|`; violation pauses publication | **provisional, owned by WP3** |

### TD-08 Group attribution — OP R06, R20, R21 (DL-04, DL-13); TP; owner #27 (group behaviour is #42)
A nullable single `group_id`, validated inside the accept transaction (account, membership, group ACTIVE); failure ⇒ `GROUP_MEMBERSHIP_INVALID` (permanent); the client may resubmit personal-only as a new op. A submission is attributed to at most one group, and attribution never creates a second Global contribution (I7). History survives leave and removal. "Last group" is a client preference only.

### TD-09 Concurrency — TP; **unvalidated assumption** about D1; owners #26, #27
Every accept, correct, fold-chunk and deletion-chunk is one transaction with guards evaluated inside it; write ordering must be serialisable (D1 serialises writes is an assumption; any other store must demonstrate equivalence). The Global row is hot; expected rate against measured throughput is an evidence item (#14). **Provisional, owned by WP3:** the publication batch is also one transaction reading `G`, `C`, `I`. Sharding of the Global row only if evidence requires (#57 TD-09).

### TD-14 Limits and abuse method — TP method, values UN; O-3 conditions; owners #27, #30
Method only; **every value is `[TBD]`**: per-op maximum, per-account per-`attributed_local_date` cap, rolling-24 h cap on `accepted_at` (from `account_cap_ring`, personal, deleted with the account, never derived from ledger rows or keys), tap-plausibility versus offline versus manual bounds, rate and burst limits, zone-change cap, correction rate cap, multi-account burst alert. Caps count accepted ops only; rejection never consumes an op. A cap-rejected op (`LIMIT_EXCEEDED`) stays queued and retries until it expires at `MAX_OP_AGE`; caps must let an honest offline backlog drain (checked in the parameter review, WP-D). Limits are a condition of O-3, so none is a waiver of it.

### TD-15 Offline queue — TP; copy for Owner review; owner #30
Queue entry: `op_id`, units, source, `group_id?`, `claimed_occurred_at`, account reference; `sent_at` set per attempt. Local expiry at `MAX_OP_AGE` since occurrence. Sign-out: sync, keep or discard; another account never sends it; `ACCOUNT_DELETED` (410) clears all local data (**provisional, owned by WP2**). Late attribution is shown as "counted in this month's totals" (**wording for Owner review**, not approved).

## Interfaces to WP2 and WP3 (summary; the sheet is normative for names)
The core **exposes** the ledger, counters, `operation_keys`, error codes, `accepted_at` semantics and I1–I9 ids. It **requires** from WP2 a month state with an OPEN predicate, fold/deletion moves that keep I1–I3 true at every commit, and a post-fold key reduction exactly as O-8; from WP3 the publication transaction and I8/I9 enforcement. Neither may change a core rule without returning here. O-11 gates (G1-core, G1-life, G1-pub) are as adopted; satisfying one makes nothing Ready. O-13 (sole group owner) and O-12 (#36a/#36b) are WP2/#42 and #36 matters and are not decided here; the handover mechanism is not invented.

## Worked examples
Instants recomputed by a scratch script (not committed; its real output is pasted in the PR body) and independently by the Checker of round 1. `[TBD]` parameters stay symbolic. January 2027 local month ends: UTC+14 `2027-01-31T10:00Z`; UTC `2027-02-01T00:00Z`; UTC−12 `2027-02-01T12:00Z` (latest, so WP2's `CLOSE_ELIGIBLE_AT(2027-01)` is that instant plus `MONTH_GRACE`).
- **E1 (UTC+14)** `2027-01-31T09:59Z` is 23:59 on 31 Jan; `10:00Z` is February (already OPEN).
- **E2 (UTC−12)** tap `2027-02-01T11:59Z` (31 Jan 23:59 local), synced `12:30Z` (`claimed_age` 31 min): `effective_at` in January, January OPEN ⇒ January, `late_attribution = false`.
- **E3** same tap, synced `2027-02-01T19:00Z`; suppose January is no longer OPEN then: late-attributed to the local date of `T` = 1 Feb 07:00 UTC−12, i.e. February, `late_attribution = true`; Global, lifetime and group +n once; January aggregate unchanged. (Whether it is closed at that instant depends on `MONTH_GRACE`, WP2. The example assumes `MAX_OP_AGE` is at least 7 h 01 min, the claimed age of the offline tap, and `MONTH_GRACE` below 7 h; both values are `[TBD]`.)
- **E4 (boundary)** the flip transaction and an accept transaction are ordered serially: committed before the flip ⇒ in the month's snapshot; after ⇒ late-attributed. Never both, never neither (TM-08).
- **E5 (DST)** `America/New_York`: `2027-03-14T06:59Z` = 01:59 EST, `07:00Z` = 03:00 EDT, same local date, a 23-hour day; the daily total for 14 Mar includes both.
- **E6 (zone change)** UTC → UTC−12 at server instant `2027-01-20T10:00Z`: an offline op with `effective_at = 09:30Z` uses UTC (date 20 Jan); one at `10:30Z` uses UTC−12 (local date 19 Jan, so the date can move earlier for ops after the change).
- **E7 (boundaries)** `claimed_age = MAX_OP_AGE` accepted, `+1 ms` ⇒ `OP_TOO_OLD`; `−CLOCK_SKEW` accepted, `−CLOCK_SKEW − 1 ms` ⇒ `OP_INVALID_TIME`.
- **E8 (wrong device clock)** `sent_at` and `claimed_occurred_at` both shifted by a year: `claimed_age` unchanged ⇒ correct attribution; a forged large age ⇒ rejected or bounded by `MAX_OP_AGE`.
- **E9 (lost response)** retry inside `KEY_RETENTION`, even after the month closed: the original is returned, no re-validation, no recount; after the fold, `already_accepted` without details (WP2 reduction).
- **E10 (two devices)** two offline devices, different `op_id`s, +3 each ⇒ +6; same `op_id` from both ⇒ second returns the original, +3.
- **E11 (concurrent corrections)** two corrections each valid alone but jointly over `remaining`: the second is `LIMIT_EXCEEDED` in either order.
- **E12 (group attribution)** one submission of n with `group_id` = g: personal +n, group g +n, Global +n (once). Removed from g before sync ⇒ `GROUP_MEMBERSHIP_INVALID`; the client may resubmit personal-only as a new op.
- Deletion vs write, deletion vs fold, group removal, restore, inactivity: **WP2** (not reproduced).

## Consequences
- One rule set for counting that #26, #27, #29, #30, #31 and #40 can cite by name. G1-core needs this ADR and WP0 merged by the Owner (O-11).
- Honest limit: counts are self-reported and a modified client can exceed the claimed-age bound; the Owner accepted the post-expiry duplicate risk (O-3), conditional on caps that do not yet exist.
- Everything numeric is `[TBD]`; no cap, threshold, window or rate is approved.
- No code, schema, migration, dependency, service, schedule, email, real data or religious text is introduced.

## Recorded cross-package points (kept visible, not resolved here)
1. **#51 scope vs this brief:** #51 lists TD-01…04, 06…09, 14, 15 (no TD-05); #49 assigns TD-05 to WP2. This ADR treats TD-05 as WP2's and states only the OPEN predicate the core needs.
2. **I8/I9 owner:** #49 §3 lists I8/I9 under WP3; #51 and #53 say WP1 defines them and WP3 cites. Followed: the statements are in #57 TD-07 and referenced here; enforcement is WP3's.
3. **#51 cites #25** as its source; #25 is closed as superseded, so #57 is used. #51 calls this "ADR part 1" while #52/#53 call theirs "part 2/3".
4. **#37 R14** still says DL-11's citation is outstanding; Q2 (comment 8122279635) and #57 record it as confirmed. Followed the later records.
5. **O-5 backup retention:** confirmed by the Owner as **7 days** (#37 §3a O-5, comments 8123301463 and 8127957049); an earlier mention of 30 days was stale. Not needed by the core (WP2).
6. **#51 is labelled `Proposed`, not `ready`.** Readiness and the invoking instruction are for the Owner to confirm (BUILDER-AND-CHECKER).
7. **Parent-entered submissions:** this ADR follows #57 TD-01 (an ordinary own-account submission, no flag, no age handling). PR #71 rows G-040 (DL-01) and G-044 (DL-05) record the parent-entered element as in tension with the adult-only first release, with the Owner to say whether it stands. Not resolved here; the core assumes no flag.

## How a Checker verifies this ADR (documentation only)
Fetch #57 and its annexes live; confirm each claim below against the cited text and note any difference. Not tested: all product behaviour (specified only; #57 §J.2).
| Claim | Verify in | Tests specified in #57 §11 |
|---|---|---|
| Exactly-once, key, post-expiry rule, O-3/O-8 wording | #57 TD-03; #37 O-3, O-8 | ID, OF-06, OF-09, OF-10, OF-11, OF-12 |
| Time, attribution, late rule, claimed-age limit | #57 TD-04; Annex 2 E1–E8 | TM-02…TM-09, OF-01…OF-04 |
| Corrections | #57 TD-06 | CR-01…CR-12 |
| I1–I7 | #57 TD-07 | AG-09, AG-21, DL (I1), RC |
| I8, I9 (WP3) | #57 TD-07 | PB-08, PB-19, PB-20 |
| Group attribution, I7 | #57 TD-08; R02, R06 | OF-04, ID |
| Concurrency | #57 TD-09 | ID, CR-09 (not demonstrated) |
| Limits, offline | #57 TD-14, TD-15 | OF, ID |
Also check: every `[TBD]` stays unvalued; no "anonymous", "verified" or "approved" wording; no WP2/WP3 rule restated differently; every provisional point names its owner; `npm run check` on the exact head.
