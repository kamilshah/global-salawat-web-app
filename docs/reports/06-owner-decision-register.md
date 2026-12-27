# Consolidated Owner decision register

> _AI-written (Claude Code, 2026-12-27). **Recommendations only. Nothing here is a decision.** One register so the Owner is not asked repeatedly. Each item: question, why only the Owner can decide it, recommended default, what it blocks._

## A. Decisions requested
| ID | Question | Why Owner-only | Recommended default | Blocks |
|---|---|---|---|---|
| D-01 | Sign-in method (Google, emailed link, passkey) and session policy for shared devices given the 400-day cookie | Authentication is stop-and-ask; third-party service | Defer provider choice until after the privacy assessment; specify the session protections now | E0.1, all real use |
| D-02 | Approve the age model (under 13 via parent account, 13 to 17 own account, 18+) or an adult-only pilot; approve collecting an age band (versus year of birth or nothing) | Hard rule 11; legal and safeguarding | Keep as direction only; no age data collected until the assessment; adult-only pilot only by explicit decision | #42 teen use, E0.3 |
| D-03 | Commission the legal, privacy and safeguarding assessments (OD-D accepted, **not yet commissioned**): controller, Art 6, Art 9, DPIA, Children's Code, Online Safety Act, aggregates anonymity | Spend and legal advice | Commission before any real user; scope text is in #37 | Launch, #42, #32 parameters |
| D-04 | Production platform and spend | Spend, provider, data location | Decide after the spike and the assessment; keep a data-access interface | Production |
| D-05 | Approve a scheduler and an email provider (OD-C said separately, after OD-D) | New services and processors | Operator-run until approved; keep deletion non-automatic | #41, automatic fold |
| D-06 | Does OD-B cover merging draft PR #43 (`claude/synthetic-integrity-suite`, a test oracle for the still-Proposed #40)? PR #43 also encodes revision 7 public-total semantics and needs a separate update for C-024 first. Name the T1 Checker for #43 and #44 | Authority and independence | Treat as a draft spike; update it for C-024 first; Owner-named Checker reviews the exact head | Suite merge |
| D-07 | Public-total parameters (interval, step, cohort sizes, minimum delta, excess alert) | Privacy policy with qualified advice | Pilot: delayed, rounded, cohort threshold; values from analysis | #32, #35 |
| ~~D-08~~ | **SUPERSEDED, no Owner action.** The earlier request to approve `P - floor_step(I) <= ceil(corrected/step)*step` belonged to #25 revision 7 and is withdrawn. The Owner has already decided the product meaning (C-024, Option 1, accepted 27 December 2026 in a comment on #25: the public figure is a rounded, batched view of the current corrected total and a later batch may decrease it); #25 revision 8 replaces the formula with I8a to I8d. Do **not** ask the Owner to approve C-024 again | n/a | n/a | n/a |
| D-09 | Who supplies the exact approved Salawat wording shown in the counter? | Religious content (rule 6) | Owner supplies text verbatim; until then the UI shows no recitation text | #28 |
| D-10 | If a group's only owner deletes their account, what happens to the group? | Product policy | Group continues without an owner only if another owner exists; otherwise follows group inactivity deletion | #42 |
| D-11 | Display-name rules, whether renames apply to history, and who handles reports | Policy and moderation | Short, unverified, editable, renames apply everywhere; Owner named as report contact until delegated | #42 |
| D-12 | Who is the approving authority for recitation content and what evidence do they need? | Religious authority | Owner or a named scholar; version-hash approval record | E3 |
| D-13 | Are Dua requests in scope at all, and who moderates? | Safeguarding, Online Safety Act | Out of the first release; private-only first if ever | E4 |
| D-14 | Approve a Cloudflare free-plan spike (rows written, CPU, write throughput) | Not covered by OD-B | Yes, after review of the spike plan; synthetic data only | Capacity evidence |
| D-15 | Record decisions on `main`: complete G-001; merge a PR carrying rows for OD-A to OD-D, OD-T1, C-024 (draft row DL-21) and the 26 December addenda (rows drafted in #25); confirm the delegation under which `ready` was set on #25; confirm DL-11 source; approve banners on #7, #8, #37, #17 | Governance | Do as one weekly-brief PR | Traceability |
| D-16 | Repository hygiene: branch ruleset, secret scanning, push protection, private vulnerability reporting, Dependabot alerts, `[TBD]` contacts; confirm revocations of the Cloudflare GitHub app and Google OAuth client; review public history | Production and security settings | Do before wider sharing | S14, S15 |
| D-17 | Which scale set governs the capacity model: #12 (registered 100, 500, 1,000, 5,000) or the mission (DAU pilot, 100, 1,000, 10,000, 100,000)? | Planning assumption | Mission set (done); keep #12 profiles | `03-...` |
| ~~D-18~~ | **RESOLVED (historical), no Owner action.** Early in the session PR creation and issue comments returned 403. Later both succeeded: draft PRs #43 and #44 were opened and finding F-01 was posted on #40 (comment 8115814821). The question of granting permission or opening PRs from branches is closed | n/a | n/a | n/a |

## B. Provenance of approved direction (so each requirement has a source)
Status key: **Owner statement** = recorded in an attributable Owner-AI conversation in an issue comment; **not a log row** until merged.
| Requirement | Source | Status |
|---|---|---|
| Stack for synthetic work (OD-A); local synthetic spike (OD-B); invocable procedures, no scheduler or email (OD-C); assessments before real users (OD-D); deletion margin `MAX_OP_AGE` (OD-T1) | #37 comments 2026-12-26 | Owner statement, not a log row |
| Minimal private groups in first release; one optional group per submission; Global counts each accepted default Salawat once; parent counts on parent's account | #7, #8 addenda (2026-12-26) | Owner statement, not a log row |
| Account-zone daily totals; Gregorian-month retention, verified aggregation, immutability after fold; deletion never reduces Global; inactivity five and six months | #7, #37 addenda | Owner statement, not a log row |
| Self-reported counting; sign-in required to submit; public viewing needs no sign-in | #37 addendum | Owner statement |
| **C-024:** public total = rounded, batched, privacy-gated view of the **current corrected** total; a later batch may decrease it; wording "Salawat submitted by participants" unchanged; OD-D to assess correction-related differencing | Owner decision comment on #25, 27 December 2026 (Option 1) | Owner decision, recorded in a comment; draft row DL-21 in #25; **not a merged decision-log row** |
| After idempotency-key expiry a request is validated as a new operation (normally `OP_TOO_OLD`); client-claimed age bounds only the claimed age | #25 revision 8 TD-03 | **Technical decision by the design role, not a separate Owner approval**; Owner may override |
| Age model; age band only | #3 (preference), #37 (addendum), #15 | **Direction only; conflicting statuses (G6)** |
| Stay signed in until sign-out (400 days) | #3 comment | Owner decision given in session; implementation to be specified |
| Hijri calendar single standard | #25 DL-11 | `[no source in repository]` |
| WCAG 2.2 AA, English only | PR #23 branch only | **Not approved** |
| G-003 to G-018 | retired branch | **Not relied on** |

## C. Owner actions already outstanding (from #3)
Branch ruleset; secret scanning; push protection; private vulnerability reporting; Dependabot alerts; `[TBD]` contacts in `SECURITY.md` and `CODE_OF_CONDUCT.md`; confirm Cloudflare GitHub app removal and Google OAuth client deletion.

## D. Owner-approved semantics versus verification still required (so neither is mistaken for the other)
| Item | Approved by the Owner? | Technical verification status |
|---|---|---|
| Public total follows the current corrected total and may decrease (C-024) | **Yes**, a product semantic (recorded in a comment, draft row DL-21, not a merged row) | Implementation, tests and privacy assessment outstanding; OD-D must assess differencing through corrections |
| Invariants I8a to I8d (`-dC <= I - P < dG + PUB_STEP` and companions) | No: a technical proposal in #25 revision 8 | The derivation and a 20,000-sequence property test are the author's own; **not independently proven or reviewed**; needs independent mathematical review and executable tests in #40 and #43 |
| Expired-key behaviour, `OP_TOO_OLD`, residual second-acceptance risk | No (technical decision) | Tests OF-06 and OF-10 specified, not implemented |
| Correction safety, fold and deletion interleavings | n/a | Serial simulation only (independent oracle added after Checker finding C-027); concurrent safety in a real store **not demonstrated** |
| Capacity, CPU, D1 write throughput | n/a | **Unmeasured**; no inference from the synthetic model |
