# Dependency graph, implementation sequence and blocked work

> _AI-written (Claude Code, 2026-12-27). **Proposed.** No authorisation to implement is implied. #25 excluded and treated as a provisional gate._

## 1. Dependency graph (D = decision, I = interface, E = evidence)
```
Owner decisions (log rows) ──D──► #25 ADR merged ──I──► #26 schema ──I──► #27 write API ──► #28 UI, #29 totals, #30 offline, #31 corrections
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
1. **Now (no approval beyond OD-B):** synthetic suite and cost model reviewed by the Owner-named Checker; Owner decides D-06 (does OD-B cover `claude/synthetic-integrity-suite`).
2. **Owner housekeeping:** merge decision-log rows (via #25's PRs), complete G-001, add banners to #7, #8, #37, #17 (G3 to G5).
3. **After #25 merge:** reconcile suite with the ADR; #26 schema contract; #40 checker (the suite is a head start); #27 API contract.
4. **Parallel after #26 and #27 are Ready:** #28, #29, #30, #31, #34 (procedures), #32 (needs parameters).
5. **Spike on Cloudflare free plan** (separate Owner approval): measure rows written, CPU, write throughput; update cost model.
6. **#42 groups** once safeguarding position exists; #36 contract with it.
7. **#33 Part B** proof; **#35** evidence pack; independent Checker; Owner go/no-go.
8. **Launch gates:** OD-D assessments, platform and cost approval, scheduler and email approval, real-data authorisation.

**Schedule reality (from #17):** gates on 4 January (feasibility and capacity), 18 January (core complete on non-production), 25 January 2027 (Checker sign-off, approved legal decisions). With no E0 stories, #25 unmerged and no auth decision on 27 December, the 4 January gate is at risk; per #17, reset the target rather than weaken controls.

## 3. PRs and reviews outstanding
| Item | State |
|---|---|
| `claude/synthetic-integrity-suite` (`9658589`) | Pushed; **no PR** (403). Subagent Checker review of `75b88a3`: PASS with findings; fixed. Owner-named T1 Checker review still required |
| `claude/governance-and-readiness-reports` | This folder; pushed, **no PR**; docs-only (T3 by tier table, but it touches governance statements, so unclear means T1: treat as T1) |
| Open drafts #4, #19, #23 | Owner disposition (see `01-...` section 3) |
| #25 | In progress elsewhere; untouched |

## 4. Exact list of blocked work
| Work | Blocked by |
|---|---|
| Any account or sign-in code | D-01, E0.1 |
| Any age field, teen account, parent copy | D-02, D-03, hard rule 11 |
| #42, #36 groups implementation | #25 merge; D-02/D-03 safeguarding; display-name and moderation rules (D-11) |
| #32 public total build | #25 merge; D-07 parameters; OD-D advice |
| #34, #41 implementation | #25 merge; #41 also D-05 for automation |
| Automatic month fold or inactivity deletion in any environment | D-05 |
| Cloudflare spike, any provisioning, any spend | D-04, separate Owner approval |
| Real users or real data | OD-D assessments plus explicit authorisation |
| E3 any content | D-12, Owner-supplied approved text |
| E4 any request feature | D-13 |
| Counter UI copy | D-09 |
| Opening PRs and posting comments from this session | Integration permission (403) |
