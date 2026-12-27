# Project baseline and governance reconciliation

> _AI-written (Claude Code, 2026-12-27). **Proposed. Not an Owner decision or approval.**_

## 1. Baseline and what was actually read
- `main` at `6738563` (merge of #39). `npm run check` passes (docs check, privacy scan, guardrail tests); with the suite branch (PR #43), its 54 tests pass.
- **Read in full this session:** AGENTS.md, BUILDER-AND-CHECKER, OPERATING-MODEL, DECISIONS.md, ADR README, ADR-001 (header and first sections), PR template; issues #3 (all 20 comments), #6, #7, #8, #9, #10, #12, #15, #17, #25 (read only, untouched), #37 (body and 4 comments), #40, #42.
- **Titles and labels only (not re-read):** #2, #4, #5, #11, #13, #14, #16, #26 to #36, #38, #41. Anything below about them is from titles or from other issues' descriptions, and per-issue refinement of them is **NOT DONE**.
- Authoritative sources, in order: AGENTS.md, the merged docs, `docs/governance/DECISIONS.md` (only G-001 exists), then Owner statements recorded in issue comments (OD-A to OD-D, OD-T1 in #37; the "Owner-approved product decisions" addenda in #7, #8, #37). Per Operating Model section 3 an attributable Owner-AI conversation can approve a decision once recorded as a row; **no such row exists on `main`**.

## 2. Inconsistencies found and proposed resolutions
| # | Finding | Evidence | Proposed resolution (Owner approval needed unless marked editorial) |
|---|---|---|---|
| G1 | The only decision-log row, G-001, has `[TBD]` date and source, and the Operating Model is "Proposed until the Owner records its adoption", yet AGENTS.md (merged) relies on it | `docs/governance/DECISIONS.md`, OPERATING-MODEL header | Owner completes G-001 (adoption date and source). Not an AI edit: it records adoption of governance |
| G2 | Every substantive product and platform decision lives only in issue comments; none is a decision-log row | #37 comments; #7, #8 addenda | #25 revision 8 drafts DL-01 to DL-21 (DL-21 records C-024) as **draft** rows for the Owner. Do not duplicate; once the #25 design is complete and accepted and a PR carrying the rows is merged, reconcile ids. Add rows for OD-A to OD-D and OD-T1 (they are in DL-16 to DL-20) and for C-024 (DL-21) |
| G3 | Epic bodies contradict their own addenda. #7: "original scope remains authoritative until the Owner records otherwise" versus the addendum "supersedes conflicting original scope"; original "either personal or group" versus approved "personal plus optional one group". #8: original public groups, join approval and WhatsApp share versus approved private invite-only minimal groups. #37 body: E1-D0 recommends deferring groups, #36 is titled DEFERRED in the #7 list | issue bodies | Editorial: add a top banner to #7, #8, #37 stating that the Owner-approved addendum prevails and listing superseded bullets. Owner to confirm that banner wording (it changes scope text) |
| G4 | #17 (MVP plan) recommends deferring groups and treats teen accounts and 18+ pilot as open; the Owner has since included minimal groups in the first release | #17 vs #7 addendum | Update #17 after Owner confirms; keep its schedule gates (4, 18, 25 January 2027) |
| G5 | Issues cite G-003 to G-018, which exist only on the retired branch `claude/small-test` (PR #21 closed unmerged) | #6, #8, #12, #13, #14, #15, #17, ADR-001 | Editorial: replace "per G-0nn" with "reported on retired branch, not relied on", or restate the decision with its real source |
| G6 | Age model has three conflicting statuses: #3 "preference, not an approval"; #37 "Owner decisions confirmed: age band only, self-declaration"; #15 "do not collect either field until assessed"; PR #23 OD-R05 undecided. Hard rule 11 forbids implementing child arrangements until decisions and assessment are recorded | #3, #37, #15 | Treat as **direction only**; keep age collection unspecified in all stories until D-02 is decided |
| G7 | #6 and #15 say the synthetic-data authority is "limited to G-012" (retired); the current authority is OD-A and OD-B (comments, not log rows) | #6, #15, #37 | Editorial update of those sentences after the DL rows merge |
| G8 | #12's scale points (100, 500, 1,000, 5,000 registered) differ from the mission's (pilot, 100, 1,000, 10,000, 100,000 active) | #12 | `03-architecture-and-cost.md` models the mission scales; Owner to confirm which set governs |
| G9 | ADR README lists ADR-001 as "Proposed; not approved", which remains true for production but is silent about OD-A (accepted for synthetic only); the ADR number for #25's ADR is undecided | `docs/adr/README.md`, #25 | Update the status text in the same PR that merges the OD-A row |
| G10 | AGENTS.md section 6: no autonomous or bulk pickup; `ready` is the Owner's. `ready` was applied to #25 by an AI "under the Owner's delegation in the task prompt" | #25, #3 comment of 2026-12-26 | Owner to confirm that delegation as a decision-log row, otherwise treat `ready` on #25 as unconfirmed |
| G11 | #25 (now revision 8) says a Builder must re-read the live body and the Owner may wish to re-confirm `ready`, because revisions 7 and 8 changed the specification after the label was applied | #25 | Owner re-confirm or remove the label (not mine; #25 is excluded) |
| G12 | DL-11 (one Hijri calendar, Gregorian months govern retention) cites "Owner's refinement brief", which is not in the repository | #25 section 5 | Owner to confirm the source or restate |
| G13 | **Superseded.** F-01 (the revision 7 I8 bound is false under rounding) was independently found by the #25 Checker as C-026; #25 revision 8 withdrew the formula and replaced it with I8a to I8d. My proposed `ceil(corrected/step)` bound belonged to revision 7 and is **withdrawn** | #25 comment of 2026-12-27 08:17; `06-...` D-08 | None for the Owner. The new invariants still need independent mathematical and test verification; they are not proven by being in #25 |
| G14 | The Salawat wording itself: no issue says who supplies the exact approved Salawat text the counter may show. AGENTS.md rule 6 forbids inventing it | #28, #9 | Decision D-09 in the register |
| G15 | Owner action items still open per #3: branch ruleset, secret scanning, push protection, private vulnerability reporting, Dependabot alerts, `[TBD]` contacts in `SECURITY.md` and `CODE_OF_CONDUCT.md`; the removal of Cloudflare GitHub app access and Google OAuth client deletion are unconfirmed | #3 | Listed in the register; AI cannot do them |
| G16 | **Historical, resolved.** Early in the session PR creation and issue comments returned 403. Both later succeeded: draft PRs #43 and #44 were opened and F-01 was posted on #40. **Residual defect:** the #40 comment still contains the withdrawn revision 7 formula and is stale for revision 8 (see `00-status.md`, "Stale comment on #40") | PRs #43, #44; #40 comment 8115814821 | A separately tracked update of the #40 comment by its owner; not edited in this PR |

## 3. Open PRs and branches (status only; disposition is the Owner's)
| Item | Status | Observation |
|---|---|---|
| PR #4 `T-1-product-governance` | Open, draft | #3 records a Checker FAIL and "undecided"; superseded in part by merged #39 |
| PR #19 branch docs/independent-audit-2026-12-26 | Open, draft | #3: "stale and undecided" |
| PR #23 branch docs/restart-phase-1-discovery | Open, draft | Contains `docs/restart/*` (open decisions OD-R*, AGENTS fills) that is cited by many issues but **not on `main`**; not authoritative |
| PR #18, #21 | Closed, unmerged | ADR review ported by #24; trial retired |
| Merged PRs #1, #20, #22, #24, #39 | Merged | Their branches are stale and could be deleted by the Owner |
| Branches without PR: `T-1-adr-001-expanded-review`, `claude/group-admin-fixes`, `claude/product-brief` | Unknown | Not inspected; do not treat as authoritative |
| PR #43 `claude/synthetic-integrity-suite` | Open, draft, not merged | head `9658589228b5edc360c9941f47d476c947a34735` at time of writing; written against #25 revision 7 public-total semantics, so partly superseded; same-model subagent review of an earlier commit only |
| PR #44 `claude/governance-and-readiness-reports` | Open, draft, not merged | this folder; Checker FAIL at `bf266f2` (C-044-01 to 07) and again at `5f77a6d` (C-044-R1 to R4); current head and history in `00-status.md`; fresh review required |

## 4. Decision traceability
Every product requirement used in these reports is traced to a source in the register (`06-owner-decision-register.md`, section "Provenance of approved direction"). Requirements with no traceable source are marked `[no source]` there rather than assumed.
