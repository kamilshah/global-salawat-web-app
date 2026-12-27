# Dependency graph, implementation sequence and blocked work

> _AI-written (Claude Code, 2026-12-27). **Proposed.** No authorisation to implement is implied. #25 excluded and treated as a provisional gate._

## 1. Dependency graph (D = decision, I = interface, E = evidence)
```
Owner decisions (log rows) ──D──► #25 design task complete and Owner-accepted, documents carried by a merged PR ──I──► #26 schema ──I──► #27 write API ──► #28 UI, #29 totals, #30 offline, #31 corrections
                                           │                                   └──► #42 groups ──► #36 attribution contract
                                           └──► #40 reconciliation spec ──► #32 public total (also needs OD-D parameters)
#34 retention, aggregation, deletion ◄── #26, #27, #40;  #41 inactivity ◄── #34, D-05 (scheduler, email)
#33 Part B (proof on real store) ◄── #32, #34 ──► #35 evidence pack
E0: D-01 sign-in ──► E0.1; D-02/D-03 ──► E0.3, #42 (hard rule 11), teen access
ADR-001 evidence #11 to #16 ──► production platform decision D-04 (not needed for synthetic work)
E3 (#9) ◄── #42, content authority D-12;  E4 (#10) ◄── E2, E3, moderation D-13
```
Cycle check: none found; #36 and #42 both consume #25 TD-08 and must agree on one membership check.

## 2. Proposed implementation sequence (all items need Owner readiness first)
1. **Now (no approval beyond OD-B):** PR #43 (synthetic suite) and PR #44 (these papers) are open drafts awaiting Owner-named Checker review; Owner decides D-06 (does OD-B cover PR #43). PR #43 was updated for revision 8 / C-024 at head `ef116ca`; that head still needs review.
2. **Owner housekeeping:** the Owner merges a PR carrying the decision-log rows (drafted in #25), completes G-001, add banners to #7, #8, #37, #17 (G3 to G5).
3. **After the #25 design task is complete and accepted by the Owner, and a PR carrying its ADR and decision-log rows is merged:** reconcile the suite (PR #43, already aligned to revision 8 / C-024) with the accepted ADR; #26 schema contract; #40 checker (the suite is a head start); #27 API contract.
4. **Parallel after #26 and #27 are Ready:** #28, #29, #30, #31, #34 (procedures), #32 (needs parameters).
5. **Spike on Cloudflare free plan** (separate Owner approval): measure rows written, CPU, write throughput; update cost model.
6. **#42 groups** once safeguarding position exists; #36 contract with it.
7. **#33 Part B** proof; **#35** evidence pack; independent Checker; Owner go/no-go.
8. **Launch gates:** OD-D assessments, platform and cost approval, scheduler and email approval, real-data authorisation.

**Schedule reality (from #17):** gates on 4 January (feasibility and capacity), 18 January (core complete on non-production), 25 January 2027 (Checker sign-off, approved legal decisions). With no E0 stories, the #25 design task not complete and no auth decision on 27 December, the 4 January gate is at risk; per #17, reset the target rather than weaken controls.

## 3. PRs and reviews outstanding
| Item | State |
|---|---|
| PR #43 `claude/synthetic-integrity-suite` (`ef116caa0191ec10ff0093e98a5c79cbb1528e8f` at time of writing) | Open draft, not merged. Aligned to #25 revision 8 / C-024 at this head. Same-model subagent review of an earlier commit (`75b88a3`) only; this head has no independent review. Owner-named T1 Checker review still required |
| PR #44 `claude/governance-and-readiness-reports` | Open draft, not merged. Treated as T1. Owner's Checker returned FAIL at `bf266f2` (C-044-01 to C-044-07); this revision addresses them; fresh independent review of the exact new head required |
| Open drafts #4, #19, #23 | Owner disposition (see `01-...` section 3) |
| #25 | In progress elsewhere; untouched |

## 4. Exact list of blocked work
| Work | Blocked by |
|---|---|
| Any account or sign-in code | D-01, E0.1 |
| Any age field, teen account, parent copy | D-02, D-03, hard rule 11 |
| #42, #36 groups implementation | #25 design task complete and Owner-accepted, and its PR merged; D-02/D-03 safeguarding; display-name and moderation rules (D-11) |
| #32 public total build | #25 design complete and accepted, and its PR merged; I8a to I8d independently verified; D-07 parameters; OD-D advice |
| #34, #41 implementation | #25 design complete and accepted, and its PR merged; #41 also D-05 for automation |
| Automatic month fold or inactivity deletion in any environment | D-05 |
| Cloudflare spike, any provisioning, any spend | D-04, separate Owner approval |
| Real users or real data | OD-D assessments plus explicit authorisation |
| E3 any content | D-12, Owner-supplied approved text |
| E4 any request feature | D-13 |
| Counter UI copy | D-09 |
| ~~Opening PRs and posting comments from this session~~ | **Resolved (historical):** an earlier 403 was followed by successful creation of PRs #43 and #44 and the #40 comment |
