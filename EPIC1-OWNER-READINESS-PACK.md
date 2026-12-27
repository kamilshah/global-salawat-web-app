# Epic 1 Owner readiness pack — revision 3 (matches live issues at 27 Dec 2026 ~18:20Z)

Prepared by the Epic 1 coordinator session (Builder-side). Sources: live GitHub REST reads of issues, comments, events and PRs; `main` @ `cc04c32`. Supersedes revision 2 (17:25Z).
**Not a Checker report, not an approval. I recommend no `ready` label; the one now on #57 was applied by me on the Owner's explicit instruction (18:11:33Z). Authorises nothing.**

Status vocabulary (kept separate on purpose): **Engineering complete** · **Internally reviewed** (Builder/same-session) · **Independent Checker passed** (fresh session, exact revision) · **External assessment passed** · **Owner accepted**. Today: none of the last three holds for any Epic 1 design or implementation issue.

## 0. Scope of what was and was not done
Done: live inventory and dependency map; reconciliation of O-1…O-13 and Q1–Q6; Owner confirmation recorded (#37 comment 8125475672, #3 comment 8125477107); stale-text fixes applied by full-body replacement to #6, #7, #15, #17, #26–#36, #38, #40 (each after checking `updated_at`); #49–#55, #57, #58 linked under #7; findings comment on #38.
Not done: new specification content, new tests/prototypes, new ADR or decision-log PRs, any Checker review, quantitative evidence for parameters. **No Checker has reviewed the 27 Dec stale-text edits**; they were verified only by grep (no bare "G1" gate left outside #7/#38's replacement notes; no live issue cites #25 as the live specification except as history).

## A. Overall status
- Epic 1 records inspected: **#7 (epic) + 16 original sub-issues (#25–#38, #40, #41) + #42 (E2, cross-epic) + #49–#55 (plan and work packages), #57 (successor spec), #58 (36b) = 27**; #25 is closed (superseded).
- Fully prepared for Owner review: **0.** Owner-ready by the brief's §12 test (exact-revision independent PASS, no contradictions, no unresolved decisions): **0.**
- With non-blocking findings only: **0** (no issue has a PASS to carry findings).
- Blocked by an Owner action: #57 (see B1/B2), #50 (rows await Owner merge), C-24 scope agreement (#28/#41).
- Blocked by external assessment: #42 (safeguarding, AGENTS rule 11); launch gates on #27, #32, #34, #41 (OD-D/OD-T).
- Unresolved technical work: every implementation issue (gates G1-core/G1-life/G1-pub **all unmet**: no ADR or decision-log row is on `main`); O-9 journal design untested; `PUB_*`, `MAX_OP_AGE`, caps not evidenced.

## B. Items needing the Owner's attention first
| # | Finding | Detail | Needed |
|---|---|---|---|
| **B1** | **`ready` on #57 — decided by the Owner.** History: applied 16:45:56Z → removed 17:24:53Z (Owner instruction) → `Proposed` restored 17:47:51Z → **`ready` applied, `Proposed` removed 18:11:33Z on the Owner's explicit instruction** (comment 8127080397). Scope: O-4 documentation-only drafting, extended to #57 by the Owner's statement (comments 8126897464, 8127080397). | Not a Checker PASS and not design acceptance; no work starts without an Owner invocation (AGENTS §6). | None; keep the scope wording. |
| B2 | **Independent re-read of #57's 18:02Z edit.** A fresh Checker (report 8126771457, 17:56Z) found **no blocking defect** but is **BLOCKED** on B-1 and M-1; those were then addressed by the Owner statements and by a body edit made **by that same Checker session** (7 passages; it exceeded its read-only brief). The edit is unreviewed and that session is not independent for it. | Verdict applies to the pre-edit text. | Owner names a fresh session to re-read only the changed passages (can be bundled with B3). |
| B3 | 27 Dec stale-text edits (#6, #7, #15, #17, #26–#36, #38, #40) are unreviewed full-body replacements. | Old text in edit history. | Checker to diff. |
| B4 | **M-2 (design gap):** the restore fence could complete an *inactivity-initiated* deletion without the fresh warning O-10 requires. | Not blocking for drafting; must be decided before implementation. | Settle in #52 (WP2) or specify reset to ACTIVE with baseline reset. |
| B6 | Owner statements of 27 Dec on #57 are not yet a decision row. | | #50 to carry them as draft rows for the Owner to merge. |
| B7 | L-4: #37 still has a few pre-Q2/Q3 statements; the O-2 safety contact is stated in public text in #37 §3a. | | Owner/Builder clean-up of #37. |
| B5 | New draft PR #60 (T-11, `docs/governance/EPIC-0-BASELINE.md`, E0 baseline; opened 17:16Z, no Checker yet). It lists dependencies affecting Epic 1 (E0 sign-in/session, 18+ confirmation). Not reviewed by me. | E0 design is the open item behind G3 and the age tick-box. | Review as an E0 item; no Epic 1 action. |

## C. Issue-by-issue matrix
Checker column: “none” = no independent review of the live revision. Gates: all three unmet. “Rec.” = recommendation to the Owner on considering `ready` (**never applied by me**).

| Issue | Scope / Owner decisions | Dependencies | Docs / tests | Checker | External gates | Rec. | Remaining work |
|---|---|---|---|---|---|---|---|
| #7 Epic (rev 9.2) | Clear; O-11…O-13, Q3 reflected | children; gates unmet | table current; WPs linked | none | all | Not ready (container) | exit criteria need #35 evidence |
| #25 | Closed 16:45Z as superseded, not completed | — | history; 9 rounds FAIL (same-model subagents) | none valid | — | n/a | keep as evidence; fix B1 |
| #57 spec | Reconciled to O-1…O-13, adult-only, 7-day, second D1; **carries `ready` (O-4 documentation scope) since 18:11:33Z** | O-9 design untested; M-2 | Annexes 1–4; design-time models; Checker's own model: 0 violations in the spec design | r1 FAIL; r1.1 FAIL; re-check PASS-text (not independent); **fresh report 8126771457 BLOCKED, no blocking defect (pre-edit text); 18:02Z edit unreviewed** | OD-D, OD-T | **`ready` by Owner decision for drafting only; design not accepted** | independent re-read of edit; M-2; O-9 local design/test |
| #26 data model | Clear | G1-core | gate text fixed 27 Dec | none | — | Not ready | review; implement after gate |
| #27 write API | Clear; caps `[TBD]` (O-3: none approved) | G1-core, G3 stub | fixed; criteria testable | none | OD-D (O-8) | Not ready | cap/rate evidence (#12/#14) |
| #28 counter UI | Adult-only aligned | G1-core, #27/#30; group parts #42 | fixed | none | accessibility checks | Not ready | C-24 scope; E0 shell |
| #29 totals | Clear | G1-core | fixed | none | — | Not ready | review |
| #30 offline queue | R33 shared-device protection unspecified | G1-core, E0 session design | fixed | none | — | Not ready | E0 session input |
| #31 corrections | Clear; DL-21 | G1-core | fixed | none | OD-D differencing | Not ready | review |
| #32 public total | `PUB_*` unresolved (R29) | G1-pub, #40 | fixed | none | OD-D | Not ready | parameter analysis (WP3) |
| #33 recon proof B | O-5/O-9 provisional | G1-life+G1-pub; #40,#27,#32,#34,#41,#42 | fixed | none | backup/journal assurance | Not ready | after WP2 |
| #34 retention/deletion | O-8/O-10 conditional; O-13 rule added | G1-life | fixed | none | OD-T, OD-D | Not ready | — |
| #35 suite/evidence | depends on all | all + #58 | fixed | none | all | Not ready | — |
| #36 (36a) | O-12 split; adult-only; O-13 | G1-core (text reviewable now) | fixed 27 Dec | none | rule 11 | Not ready (text reviewable) | review |
| #58 (36b tests) | New | G1-life, #42 implemented | — | none | — | Not ready | later |
| #37 register | Current; confirmation recorded | — | — | none | — | Owner-only | B1 |
| #38 handover (9.8) | — | — | updated 18:15Z with Checker report and label history | n/a | — | n/a | — |
| #40 recon spec | Clear | G1-core | fixed | none | — | Not ready | review |
| #41 inactivity | Scheduler/email not approved | G1-life, #34, #42 | not edited by me (no stale gate found) | none | email retention (OD-T) | Not ready | check gate text at next pass |
| #42 groups (E2) | Adult-only synthetic scope | G1-life, #36 | — | none | **safeguarding assessment** | Not ready | EX |
| #49 plan | Proposal | — | — | none | — | review | — |
| #50 WP0 rows | Drafts DL-01…23 | O-1 traceability | not yet a PR | none | — | n/a | build PR; Owner merges |
| #51/#52/#53 WP1–3 | Not started | #57 + sequence | none | none | OD-D (WP3) | Not ready | build in order |
| #54/#55 | Not started | WP1–3 | none | none | — | Not ready | — |
| #6/#15/#17 (outside E1) | Notes/revision 27 Dec | E0 design | #15 assessment not performed | none | OD-D | n/a | E0 design vs 18+ |

## D. Owner decision pack (genuine decisions only)
Decided in this session: `ready` on #57 for documentation-only drafting (O-4 scope extended to #57), and “all the decisions are mine”.
1. **Independent re-read (B2/B3).** Recommend one fresh Claude session re-reading the 18:02Z edit of #57 and diffing the 27 Dec edits. Needed before the Owner's final design approval; blocks nothing in drafting.
2. **M-2 (B4):** choose the rule for inactivity-initiated deletion across a restore, or leave it to #52. Needed before implementation.
3. **C-24 scope:** build independent parts of #28/#41 before #42. Recommend yes. Implementation only.
4. **Single writer** for issue bodies. Recommend the #25/#57 Builder session after this step.
5. Decision-log rows for the two 27 Dec statements (via #50); #37 clean-up (L-4).
Owner actions already known: commission OD-D/OD-T/safeguarding assessments (may involve spend); later approval of scheduler and email provider; any Cloudflare-plan spike; production/launch decisions. O-11, O-12, O-13, Q3, O-5, Q6/O-9 **confirmed to stand** (#37 comment 8125475672).

## E. Technical risk register
| Risk | L/I | Mitigation / evidence | Follow-up |
|---|---|---|---|
| Deleted accounts reappear after restore (O-9) | M/H | second D1 database + restore fence; design-time model only; may share restore domain (C-28) | local drill, independent review |
| 7-day backup vs 15-min RPO unverified | M/M | verify PITR on plan | #52/#33 |
| Spec churn; #57 moved after last check | H/M | freeze; fresh review | B2 |
| Concurrent full-body overwrites | M/M | updated_at checked; Checker diff | B3 |
| Label history on #57 confusing for a reader | L/M | Owner decided; recorded on #57 and #38 | Fold into #50 rows |
| M-2 restore fence vs inactivity deletion | M/H | Checker model shows the epoch fence is essential; rule for inactivity case undecided | #52 |
| A Checker edited the artefact it reviewed | M/M | recorded; fresh re-read | B2 |
| Residual duplicate after key expiry (O-3, accepted) | M/M | caps (none approved), monitoring | evidence for caps |
| Public-total differencing incl. decreases (R28) | M/H | batching, thresholds; **not** anonymity | OD-D |
| Post-fold keys (O-8), restore baseline reset (O-10) extend retention | M/M | documented | OD-T |
| Same-model Checker independence | M/M | fresh session, not the fixer | B2 |
| Synthetic tests proving capacity/resilience | — | **no production claim made**; local ≠ Cloudflare | #12/#14 |

## F. Independent review register
| Artefact | Revision / SHA | Reviewer | Verdict |
|---|---|---|---|
| #25 rounds 1–9 | 8.1–8.9 | same-model subagents | FAIL ×9; not T1 |
| #57 | rev 1 | fresh Claude Checker (8122448569) | FAIL |
| #57 | rev 1.1 | fresh Claude Checker (8123455024) | FAIL (narrow) |
| #57 | 1.1 as of 15:50Z | same session that made the fixes (8124253383) | PASS (text), weak independence; body changed 16:46Z |
| #57 | body 66,346 chars, 17:47:51Z (sha prefix `00fd70c47a005ae0`) | **fresh Claude Checker (8126771457, 17:56Z)** | **BLOCKED** (B-1, M-1); no blocking defect; M-2, L-1…L-4 |
| #57 | 18:02Z edit (7 passages) | made by the Checker session itself | **NOT independently reviewed** |
| PR #56 | `3df6445` | fresh Claude Checker 14:19Z | PASS; unmerged |
| PR #59 | `b062988` | fresh Claude Checker 15:06Z/16:41Z | PASS; **merged** |
| 27 Dec stale-text edits | — | none | NOT REVIEWED |
| PR #60 | `aabd5fa` | none | NOT REVIEWED |
I ran no Checker; my subagents would not meet O-6.

## G. Authorisation boundaries (unchanged)
Not authorised: implementation; applying migrations; provisioning (incl. the second D1 database: design and local test only); production deployment; real participant data; any expenditure, paid plan, scheduler, email provider, new service/dependency; merging; the `ready` label by me. A `ready` label, if kept, would not itself authorise anything beyond what AGENTS §6 and the Owner's invocation allow.

## H. Final recommendation (per issue)
**#57 carries `ready` by the Owner's decision, for documentation-only drafting. I do not recommend it for anything wider.** No other Epic 1 issue is recommended for `ready` today. Next nearest: #36 (text), #40, #26, #27, #29, #31 (each after a Checker pass on the exact revision). #42 stays blocked by the safeguarding assessment regardless. All implementation stays blocked by the three unmet gates.
Records posted: #38 comments 8125449387 and 8126113906; #57 comments 8126155894 and 8127080397; #38 rev 9.8.

## I. Next actions
1. Fresh Checker re-reads #57's 18:02Z edit and diffs the 27 Dec edits (Owner names it). 2. #50 then #51 PRs → G1-core (the work `ready` on #57 supports); #52/#53 → G1-life/G1-pub; M-2 decided in #52. 3. Per-issue Checker batches in #38 §4 order. 4. Commission external assessments in parallel (long lead time). 5. #37 clean-up (L-4) and decision rows for the 27 Dec statements.
