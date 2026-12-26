# Project history

**Phase 1 restart baseline, document 1 of 7.** Evidence snapshot of 26 December 2026. It records what happened; it approves nothing.

## Labels used in all restart documents

| Label | Meaning |
|---|---|
| **[Fact]** | Observed in the repository, an issue, a PR or a command this review ran. Evidence is cited |
| **[Agreed]** | A decision the Owner has stated in an attributable conversation and recorded as a row in the decision log. Where the row is not on `main`, the text says so. An [Agreed] row stays the recorded position until the Owner records a new row that supersedes it, even if the Owner now prefers something else |
| **[Under reconsideration]** | A recorded or historical decision that the Owner or a review has questioned and that has not yet been confirmed or replaced. It is not an established decision for planning |
| **[Direction]** | The Owner's current stated preference or direction (for example in issue 15 or a PR review). It guides Phase 2 but is **not approval** and gives no implementation authority |
| **[Proposed]** | Suggested in a brief, plan, ADR, issue or this review. Not approved |
| **[Unresolved]** | An open question with no recorded answer |
| **[Rec]** | This review's recommendation. Advice only |
| **[Assumption]** | An analytical assumption made here so work could continue. Listed in OPEN_DECISIONS.md |

Provider facts (prices, free-tier limits, legal rules) that this session could not check against a primary source are marked **[unverified]**. The session's network blocked the Cloudflare documentation host, so no provider page was read.

## 1. Scope and method

**Refreshed on 26 December 2026 against `main` at `5d419ef`.** Since the first draft, PRs 22 and 24 were merged, PR 18 was closed unmerged, PR 1 was merged, and PR 23 (this baseline) was opened. Sections 3 to 5 and 7 reflect that. Provenance of each statement is otherwise unchanged.

- **[Fact]** The public repository is `kamilshah/global-salawat-web-app`. The task treats it as the historical record of the previous implementation.
- **[Fact]** Examined: all 11 remote branches and 49 commits across them; the 7 pull requests that existed at first writing (1, 4, 18, 19, 20, 21, 22); the 15 issues that existed at first writing (2, 3, 5 to 17) and their comments (issues 25 to 38 were created afterwards and were not examined); the decision log on each branch; ADR-001; the product brief and epic plan; the two audit documents; the application source, migrations and tests on the most advanced branch.
- **[Fact]** On commit `619a48d` (branch claude/adr-001-review) this review ran `npm ci` and `npm run check`. Type check, 17 of 17 tests, docs check and privacy scan passed. This shows the prototype's own tests pass locally; it says nothing about live behaviour.
- **[Gap]** Two older private repositories associated with the Owner's accounts exist (not dated here). They were **not** inspected: the task names the public repository, and their content must not be summarised in a public PR. Whether they hold earlier requirements is unknown. See OPEN_DECISIONS.md, OD-R24.
- **[Gap]** Cloudflare, Google and GitHub settings, the deployed test's contents and live behaviour were not visible. Provider documentation could not be read.

## 2. Timeline

| Date (2026) | Event | Evidence |
|---|---|---|
| 24 Dec | Repository created from a project template. Operating Model, Builder/Checker contracts, privacy scan and docs check arrive on `main` | `2a247db` |
| 24 Dec | Product brief and rules proposed; decisions G-002 to G-004 (separate project, Google or emailed-link sign-in, Owner personally responsible for data) | `69c8fee`, `8dd8a06`, `f763938` |
| 24 Dec | ADR-001 proposed: Cloudflare Workers, D1, Hono, React, Better Auth, Resend | `059aa7f` |
| 24 Dec | G-005 to G-013: retention, groups, one group per count, children counted by a parent, 18+, AGPL-3.0, lifetime totals, "approve the stack for a small test" (G-012), admin visibility | `2cf1ebe` to `589aec6` |
| 24 Dec | Closed test built: Google sign-in, counter, WhatsApp share; then groups, invites, admin view, corrections (G-014). Deployed to Cloudflare Workers with a D1 database | `3289282`, `20906ee`, `8d6f4e2` |
| 25 Dec | Test extended: sign out, account deletion, 400-day sessions (G-016; see section 7, H12), group handover, image above the counter (G-015 to G-018). CPU results recorded: sign-in callback 23 ms against a 10 ms free limit | `84ead1c`, `11b4f60`, `6d3b6e8`, `04905a2`, `8030116` |
| 25 Dec | Governance: project instructions, proposed product brief with five epics and an epic-scoped story plan (PR 4); master tracker (issue 3) | `3e0d598`, `f81b969`, `f6685cd`, `3a325c8`, `49201ec` |
| 26 Dec | Group-admin fixes on the test branch (hand over a group, delete on last leave) | `5e50a0e` |
| 26 Dec | Epics E0 to E4 (issues 6 to 10), ADR-001 evidence tasks (issues 11 to 16), Ramadan 2027 MVP planning issue (17) created, all labelled Proposed | issue 3 tracker |
| 26 Dec | Age-model proposal: 13 to 17 own accounts, under-13 through a parent | `d8b494d`, issue 15 |
| 26 Dec | Architecture review of ADR-001 (PR 18), independent audit (PR 19), open-source readiness audit (PR 20, merged to `main`), Owner-reported follow-ups (PR 22). Repository becomes public (reported by the Checker) | `3c75fe1`, `5fd830f`, `c3706c0`, `f7fe199` |
| 26 Dec | Cloudflare trial branch retired without merging (PR 21, closed). Owner states the intent to **restart from scratch**. Trial Worker and database reported deleted by the Owner (unverified) | PR 21 body; `f7fe199` |
| 26 Dec | PR 22 (Owner-reported changes after the audit) and PR 24 (ADR-001 and its review ported as a record of the retired trial) merged; PR 18 closed unmerged; PR 1 merged | `5d419ef`; PR 18 comment |

## 3. What is on `main` today

**[Fact]** `main` is at `5d419ef`. It contains:

- Process: Operating Model, Builder and Checker contracts, open-source-first guidance, issue and PR templates, a ruleset file (not shown to be enforced), CI that runs the privacy scan and docs check, three guardrail tests.
- Documents: README, AGENTS.md, CONTRIBUTING, SECURITY and Code of Conduct (contact fields still `[TBD]`), the open-source readiness audit (with the Owner-reported follow-ups from PR 22), a status and roadmap snapshot.
- `docs/adr/ADR-001-hosting-and-stack.md`, added by PR 24 **as a record of the retired trial**: status Proposed, not approved, with a banner listing its known corrections.
- A decision log with **one row** (G-001, with `[TBD]` fields).
- **No application code, no migrations, no product brief, no licence file.**

**[Fact]** Every decision G-002 to G-018, the product brief and all application code exist only on unmerged branches. ADR-001's text is on `main` only as a record (PR 24), not as an approved decision.

## 4. Branch inventory

| Branch | Position against `main` | Content | Disposition **[Rec]** |
|---|---|---|---|
| main | 0 / 0 | Template, governance, audit | Keep |
| claude/adr-001-review | 27 ahead, 16 behind | Everything in group-admin-fixes plus the ADR-001 architecture review. PR 18 closed unmerged; the ADR text was ported by PR 24 | Keep as read-only evidence. Do not merge |
| claude/group-admin-fixes | 25 ahead, 16 behind | Prototype with group handover and delete-on-last-leave | Keep as evidence |
| claude/small-test | 24 ahead, 16 behind | The Cloudflare trial. Closed unmerged (PR 21). Still named as the Cloudflare production branch in the setup guide | Keep as evidence; Owner to confirm the Cloudflare link is gone |
| claude/product-brief | 11 ahead, 16 behind | Brief, decisions G-002 to G-013. Ancestor of small-test | Superseded; salvage the decision text only |
| T-1-product-governance | 7 ahead, 16 behind | PR 4: brief, epic plan, agent instructions, age-model proposal | Salvage as input to Phase 2; do not merge as is |
| T-1-adr-001-expanded-review | equals the template commit | Empty | Housekeeping candidate |
| docs/independent-audit-2026-12-26 | 3 ahead, 16 behind | PR 19 audit; two Checker FAILs on earlier heads, fixes made; its docs check now passes locally and in CI on `7db15d8`. The latest Checker report (a separate session, 26 Dec) is a narrow FAIL because the document is stale (deployment-freeze advice, repository now public) | Fold into this baseline; add a dated addendum or leave unmerged as a record (Owner) |
| docs/audit-followup-2026-12-26 | merged (PR 22) | Owner-reported changes after the audit | Done |
| docs/adr-001-record | merged (PR 24) | ADR-001 as a record of the retired trial | Done |
| docs/open-source-readiness | merged (PR 20) | Readiness audit | Done |
| dependabot/github_actions/actions-321546ba53 | merged (PR 1); branch since deleted | Bump setup-node | Done |

## 5. Pull requests

| PR | State | Summary | Note |
|---|---|---|---|
| 1 | Merged | Dependabot: setup-node 7.1.0 to 7.2.0 | One-line change; merged. The PR 1 Checker report had not reached this session when this was written |
| 4 | Open, draft | Brief, five-epic plan, instructions | Checker FAIL on `d8b494d`: `AGENTS.md` changes weaken rules while the body says none change; cited decisions are not on `main`; stale evidence. Its brief puts groups, custom types, shared library and Dua in the core release, which conflicts with issue 17 |
| 18 | Closed, unmerged | ADR-001 architecture review, based on group-admin-fixes | Checker FAIL (stale evidence, undisclosed image deletion). Text ported by PR 24. Body still holds a session link, as does PR 19's body (Owner to edit both) |
| 19 | Open, draft | Independent repository and deployment audit | Latest Checker verdict: narrow FAIL because stale (deployment-freeze advice, repository now public). Needs a dated addendum or to stay unmerged as a record |
| 20 | Merged | Open-source readiness audit | Checker PASS on its head |
| 21 | Closed | Record of the trial branch | Records the restart-from-scratch intent |
| 22 | Merged | Owner-reported post-audit changes | Checker PASS on its head |
| 23 | Open, draft | This Phase 1 restart baseline | Owner review requested changes; addressed in this revision; independent Checker review of the refreshed head pending |
| 24 | Merged | ADR-001 and its review as a record of the retired trial | Checker findings applied |

**[Fact]** Pull request CI did not start while the repository was private (PRs 4 and 1 were re-run and then passed), because of an account billing or spending restriction (annotations on PRs 4 and 19). After the repository became public it ran and passed on PR 20 (reported by the Checker). It is not evidence that the code failed.

## 6. Issues

| Issue | Title (short) | State | Content |
|---|---|---|---|
| 2 | ADR-001 stack review | Open | Two review comments, the second correcting the first (sign-in rate limit) |
| 3 | Master tracker | Open | Index of decisions and owner actions; never to be closed |
| 5 | Project instructions and plan | Open | Governance task linked to PR 4 |
| 6 to 10 | Epics E0 to E4 | Open, Proposed | Foundation; counting and global total; groups; recitation types and library; Dua requests |
| 11 to 16 | ADR-001a to f | Open, Proposed | Provider limits; capacity model; synthetic proof of concept; count-write integrity; privacy, security, recovery; cost and alternatives |
| 17 | Ramadan 2027 MVP | Open, Proposed | Narrow MVP, 8 to 12 person-weeks, checkpoints 4, 18, 25 January, readiness 1 February |

**[Fact]** As first written, none of the 15 issues (2, 3, 5 to 17) was closed or marked `ready`. Since then issues 25 to 38 were created (21:20 to 21:22 UTC on 26 December): E1 stories, a decision register and a Checker handover, all Proposed, citing this baseline's OD IDs. They are **not** reviewed in this baseline. No issue is closed. No code issue is ready or started (some E1 stories describe implementation work but are Proposed and not labelled `ready`).

## 7. Abandoned, incomplete and conflicting work

| # | Item | Type | Evidence |
|---|---|---|---|
| H1 | The prototype is unmerged and its trial deployment was retired | Abandoned | PR 21 |
| H2 | G-002 to G-018 are not in the authoritative log; `main` holds G-001 with placeholders | Conflict | `docs/governance/DECISIONS.md` on `main` against the branches; audit F-G1 |
| H3 | Age: G-008 and G-009 record "no child accounts, 18+" and remain the only recorded decisions (branch only). The Owner's **current preferred direction** is 13 to 17 own accounts with age-appropriate privacy protections, and under-13s through a parent-managed adult account with no child account or profile; teen registration stays gated on the privacy, legal and child-safety assessment and an explicit Owner decision. Nothing has yet superseded G-009; G-009 is under reconsideration | Conflict | Issue 15; BRIEF section 5 on T-1-product-governance; Owner review of PR 23 |
| H4 | Scope: PR 4 has five epics in the core release; issue 17 recommends a counter and global total only | Conflict | PR 4; issue 17 |
| H5 | Retention G-005 is stated but not enforced: old entries are hidden, never aggregated or deleted | Incomplete | PR 19 section 5.1; this review confirmed in the source |
| H6 | G-012 allowed synthetic data; sign-in stored real names and emails | Conflict | Issue 2 comment; audit F-D3 |
| H7 | ADR-001 is Proposed, approved only for the small test, with its own review marking it "do not accept as written" | Incomplete | ADR-001 and the review in it |
| H8 | PR 19 stale after a Checker FAIL; PR 4 Checker FAIL; PRs 18 and 19 carry a session link in their bodies. The Checker verdicts named for PRs 4, 18, 19, 20 and 22 were reported to the Builder by Checker sessions and are not all posted as comments, so a reader cannot check each on GitHub | Incomplete | PR comments; audit F-P2 |
| H9 | Email-link sign-in was decided (G-003). It worked only in a local, throwaway prototype of 24 December (ADR-001 prototype table) and was **not built into the closed test**; no email provider was configured | Incomplete | ADR-001; source; audit F-D8 |
| H10 | Nothing was ever built for: purposes/intentions, other recitation types, Surah Yasin, Khatam, offline page loading or service worker, a public global total endpoint, aggregation job | Not started | Source search on `619a48d`: no match |
| H11 | `salawat.jpg` rights unconfirmed; image still in history | Open risk | G-018; audit F-A1; `f7fe199` |
| H12 | G-016 (stay signed in, 400-day session): recorded on a branch. A Checker comment on PR 19 (26 December, about 17:08 UTC) records that the Owner **reconfirmed** it that day, and the reply at about 17:09 repeats it. The Owner's review of PR 23 asked that it not be treated as established; the Owner then **confirmed on 26 December, in reply to a direct question in the Builder's session, that G-016 stands**. Status here: **[Agreed]** (branch only), not yet re-recorded on `main`; its implementation and shared-device protections remain to be specified; a shorter or non-renewing session would need a new decision | Resolved | PR 19 comments; Owner review of PR 23; Owner answer in the Builder's session |

## 8. Keep, rewrite or discard

| Item | Verdict **[Rec]** | Reason |
|---|---|---|
| Operating Model, Builder/Checker, risk tiers, decision log format | **Keep**, reconcile the decision log | Worked: the audits caught real defects. The ceremony is heavy for one Owner; revisit proportionality in Phase 2 |
| Privacy scan, docs check, CI | **Keep** | Cheap and effective |
| AGENTS.md hard rules (no real data, no secrets, no paid services without approval) | **Keep**; complete the `[TBD]` fields | Rules held up |
| Decisions G-002 to G-013 | **Keep as the baseline**, re-record individually on `main`, **except G-008 and G-009, which follow OD-R02** | They are the Owner's stated preferences; the age pair is under reconsideration |
| G-014 to G-018 | **Re-ask individually** | They were scoped to a test or made by the Builder; the audit questions blanket acceptance. G-016 is the exception: the Owner confirmed on 26 December that it stands, so it is a basis for design, with its implementation and shared-device protections still to be specified |
| G-009 (18+) | **Resolve explicitly**; treat as under reconsideration | Conflicts with the Owner's current direction; an adult-only pilot is a fallback needing explicit approval |
| Product brief on `claude/product-brief` | **Rewrite** in Phase 2 | Group-first, WhatsApp-led; the Owner's later brief is counter-and-global-first |
| PR 4 brief and epics | **Use as input; rewrite** | Broad; includes unapproved features |
| ADR-001 platform choice | **Re-evaluate**, not inherit | See TECHNICAL_LEARNINGS.md |
| Count write path (one transaction, running sums, id check) | **Discard the design; keep the lessons** | No ledger, retention conflicts with idempotency, no corrections trail |
| Better Auth integration and its configuration | **Re-evaluate** | One CPU reading over the free limit; limiter off by default; unrequested complexity |
| Group and admin code | **Defer; keep as reference** | Out of the proposed first release; carries privacy findings |
| Front end counter and WhatsApp share text | **Rewrite**, keep the interaction idea | localStorage queue is not user-scoped; no offline shell |
| Prototype tests | **Keep as test ideas** | Useful cases; rewrite against the new design |
| Setup guide for the trial | **Discard** | Names a production branch for a test; trial retired |
| `salawat.jpg` | **Exclude** until rights are confirmed | G-018 |
| Repository history | **Owner decision**: keep, or start a fresh repository | History holds the image, session links and an account-linked identifier |
