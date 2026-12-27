# Deliverable status

> _AI-written (Claude Code, Builder/analyst role, 2026-12-27). **Proposed. Not an Owner decision, not a Checker report, and not an approval.** Nothing here marks any issue Ready or authorises implementation, spend, deployment, provisioning or real data._

Legend: **Done** = produced; **Verified** = independently checked against the repository by a Checker; **Proposed** = needs Owner decision; **Blocked**; **Awaiting Owner**; **Not tested**.

| # | Deliverable | Produced | Independently verified | Other status |
|---|---|---|---|---|
| 1 | Baseline and governance reconciliation | Done (`01-...`), revised after Checker FAIL on #44 | No (fresh review needed) | Proposed edits await the Owner; Not all 32 issues were re-read (see 01 section 1) |
| 2 | E0 readiness | Done (`02-...`) | No | Blocked on decisions D-01 to D-06; no E0 child stories exist yet |
| 3 | E1 readiness (excl. #25) | Done, partial: issues #7, #37, #40, #25-as-context read; #26 to #36, #38, #41 not re-read | No | Awaiting completion of the #25 design task (revision 8 is under independent review elsewhere), then Owner acceptance, then a PR carrying its documents and decision-log rows, then merge of that PR |
| 4 | E2 readiness | Done (#8, #42 read) | No | Blocked on child-safeguarding position |
| 5 | E3 readiness | Done | No | Awaiting Owner: content authority |
| 6 | E4 readiness | Done | No | Deferred by #17 unless Owner includes |
| 7 | Architecture and provider comparison | Done; Cloudflare, Supabase and Resend limits read from official pages 2026-12-27 | No | Firebase and others NOT researched (hosts not allowed); Proposed |
| 8 | Cost and capacity model | Done (`cost-model.mjs`) | No | Rows-written-per-operation is an ESTIMATE, not measured; Not tested |
| 9 | Synthetic verification suite | Done: draft PR #43, branch `claude/synthetic-integrity-suite`, head `9658589228b5edc360c9941f47d476c947a34735` at the time of writing, 54 tests pass. **Written against #25 revision 7 public-total semantics (monotone published value); superseded in part by C-024, so it needs a separate update task** | Reviewed at `75b88a3` by a same-model read-only subagent (PASS with findings; fixed in `9658589`). **Not** the Owner-named T1 Checker. `9658589` itself not re-reviewed | Open draft PR, not merged. Awaiting Owner (OD-B coverage); Not tested: real DB, concurrency, D1, Cloudflare |
| 10 | Security and privacy gap analysis | Done | No | Not legal advice |
| 11 | Dependency graph | Done | No | |
| 12 | Implementation sequence | Done | No | Proposed |
| 13 | PRs and reviews | Done in `01-...` | n/a | |
| 14 | Owner decision register | Done | n/a | Awaiting Owner |
| 15 | Blocked-work list | Done | n/a | |

**Status history (kept for traceability):** early in the session, creating a PR and commenting on #40 each returned HTTP 403, so work was first pushed to branches only. Later in the same session both operations succeeded: #43 and #44 were opened as draft PRs and finding F-01 was posted on #40 (comment 8115814821). Neither PR is merged. Neither has passed an independent Checker review. #44 review history: head `bf266f21d268a5dc63955ec44ac5961807b8c95f` got **FAIL** (C-044-01 to C-044-07); head `5f77a6d34ecdf9b9d48cdd2dfa742c31b2610765` (a different, later commit) addressed those and got a second **FAIL** with four documentation findings (C-044-R1 to R4, review 6520225921). The current head is the branch tip after those fixes; see the head record below. No issue body or label was changed by this work, and #25 was not touched (it keeps its pre-existing `ready` label; see `02-...`).

**Stale comment on #40 (needs separate tracking):** the F-01 comment on #40 (comment 8115814821) still contains the **withdrawn revision 7** formula `P - floor_step(I) <= ceil(corrected/step)*step`. It is **not authoritative for #25 revision 8** (I8a to I8d replace it) and must not be used as a contract. It needs a separately tracked update by whoever owns #40; this PR does not edit #40.

**Head record for PR #44 (self-reference limit: a commit cannot contain its own hash, so this records earlier commits):**
| Commit | Role |
|---|---|
| `bf266f21d268a5dc63955ec44ac5961807b8c95f` | First head; Checker FAIL (C-044-01 to 07) |
| `5f77a6d34ecdf9b9d48cdd2dfa742c31b2610765` | Second head; Checker FAIL (C-044-R1 to R4) |
| `a13ef45e828bd53b06c8bbc121022c58e215900a` | Third head content commit (fixes R1 to R4). The PR tip may be one docs-only commit later that only records this hash; the exact tip is stated in the PR description and the Builder comment |
