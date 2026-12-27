# Epic 0 baseline and readiness assessment

**Status: Proposed working paper. Nothing here is an Owner decision, an approval or implementation authority.**
Written by an AI Builder (Claude Code) for Epic 0 (#6). Recommendations are labelled as such. Items marked *Owner-reported* or *unverified* were not checked against the live service.

## 1. Baseline

| Item | Value | Read from |
|---|---|---|
| `main` at start | `cc04c322f98d50ee8ec157d831fb185344219851` (merge of #59) | GitHub, 27 Dec 2026 |
| E0 parent #6 | open, label `Proposed`. Body opens with an Owner-authorised scope note of 27 Dec (Epic 1 coordinator) that marks the age bullets `[deferred]`. Comments on it so far are the Builder's baseline note (8125994174) and later corrections; the count changes. Original edit time not verified | GitHub, re-read by the Builder at about 17:35Z, before this commit |
| #6 sub-issues | **none** (the issue says child stories "will be drafted separately") | GitHub sub-issues API |
| `npm run check` on `main` | 4 tests pass, docs check passed, privacy scan passed | run locally on the `main` commit above |

Epic 1 (#7) is run by another Builder. Its issues, its open PRs (#56 and any later ones) and the files they touch were not edited here.

## 2. Inventory of Epic 0 and its stated dependencies

#6 names four dependencies. #2 is the parent of the ADR-001 evidence tasks, including #15, which itself depends on #11 and #13. None of these has a `ready` label.

| Item | Kind | State | Label | Note |
|---|---|---|---|---|
| #6 E0 Platform foundation and launch safeguards | Epic | open | Proposed | No child stories |
| #2 T-1 Review hosting and stack (ADR-001) | Dependency | open | Proposed | ADR text on `main` is a record of a retired trial that its own banner says to treat as "Proposed evidence, not an approved decision" |
| #5 T-2 Project instructions and product plan | Dependency | open | Proposed | Its criteria say AGENTS.md has no placeholders (merged in #39). Separately, tracker #3 (8105060304) records that plan PR #4 has a Checker FAIL and is undecided |
| #4 Governance and epic plan PR | Dependency (PR) | open | n/a | Stale; Checker FAIL per tracker #3 |
| #15 ADR-001e Privacy, security, location, recovery | Dependency | open | Proposed | Body revised 17:18Z by the Epic 1 coordinator: adult-only first release, age material kept under a DEFERRED heading, retired G-numbers replaced by #37 records; the 17:15Z supersession comment (8125964308) remains (see F-03) |
| #11, #12, #13, #14, #16 ADR-001a-d, f | Evidence tasks under #2 | open | Proposed | Not named by #6 directly |
| #17 T-3 Ramadan 2027 MVP scope | Related | open | Proposed | Annotated by the Epic 1 session |
| #3 Master tracker | Index | open | none | Never closed or rewritten |
| #37 / #38 | Epic 1 registers | open | Proposed | Epic 1-owned; read only |

Open PRs relevant to Epic 0, none merged: #44 (governance reconciliation and gap analysis, draft, base is older than `main`), #4, #19, #23, #56 (SECURITY.md O-2 route, Epic 1 session). #43 (synthetic counting-integrity spike) belongs to Epic 1 and the ADR-001 evidence tasks, not Epic 0, and is not assessed here. Merged: #39 (AGENTS.md), #45 and #48 (G-002, G-003), #59 (privacy-scan domain).

## 3. Findings

Each finding cites where it was read. Facts are checked against the cited source; where a finding adds an interpretation, it says so. Severity is the Builder's recommendation.

| ID | Finding | Evidence | Sev. |
|---|---|---|---|
| F-01 | The Operating Model's own header says it is **Proposed until adoption is recorded in `DECISIONS.md`**. The adoption row G-001 exists but its date and source are `[TBD]`, and it arrived in the initial template commit, not in a PR the Owner merged for that purpose. *Interpretation:* adoption is recorded incompletely, and repository sources disagree about whether it counts (`AGENTS.md` section 6 says the repo follows the model and was Owner-merged in #39; `docs/open-source/STATUS-AND-ROADMAP.md` calls G-001 "on `main`, with placeholder fields"; `docs/audit/open-source-readiness.md` calls it not actually approved). The Owner should confirm. | `docs/engineering/OPERATING-MODEL.md` line 4; `docs/governance/DECISIONS.md` G-001; the three documents named | High |
| F-02 | `DECISIONS.md` on `main` holds three rows (G-001 to G-003). Owner decisions OD-A to OD-D, O-1 to O-13, Q1 to Q6 and C-024 exist only as issue comments, and G-016 was re-affirmed in a tracker comment while its original row is on a retired branch. G-004 to G-018 exist only on retired, unmerged branches (the log on `claude/small-test` holds G-001 to G-018), and ADR-001, `docs/open-source/STATUS-AND-ROADMAP.md` and the audit document still cite them. (`AGENTS.md` only tells readers to search `DECISIONS.md`; it cites no G-number.) The Operating Model says one place for decisions. Epic 1 WP0 (#50) is drafting rows for its own decisions; the Epic 0 decisions (sign-in session, backup working targets, adult-only first release, 18+ tick-box) are not all covered by a tracked row task. | `DECISIONS.md`; tracker #3 comments; #37 comments | High |
| F-02a | **Decision-ID collision.** On the retired branch, G-002 records that this is a separate project (not an organisational one) and G-003 is "sign-in by Google or an emailed link". On `main`, G-002 and G-003 are the agent-permission rows (PR and issue tools). ADR-001 and the audit still use the old meanings, so "G-002" or "G-003" is ambiguous in the documents today. Any new row, including E0.1's, needs an ID scheme that avoids this and Epic 1's DL-nn drafts. | `DECISIONS.md` on `main` and on `claude/small-test`; ADR-001 line 3; audit | Medium |
| F-03 | **Epic 0 text conflicted with a recorded Owner decision; the age text has since been reconciled, the sign-in design has not.** The Owner decided on 27 Dec (Q3, #37 comment 8122279635) that the first release is adult-only (18+), with a sign-up tick-box and **no** date of birth, year of birth or age band stored; under-13 and teen arrangements stay barred by AGENTS.md rule 11. The Owner authorised stale-text fixes to #6, #15 and #17 (#37 comment 8125475672, 16:51Z). The Epic 1 coordinator session has since (a) put a 27 Dec scope note at the top of #6's body and marked the age bullets `[deferred]`, (b) added a supersession comment to #15 (8125964308, 17:15Z) and then revised #15's body (17:18Z) so that it states the adult-only position, keeps the age material under a DEFERRED heading and replaces the retired-branch G-number references with #37 records, and (c) annotated #17. **Remaining:** the E0 sign-in and notice design is still to be reconciled with the 18+ tick-box (#6 says so, and #37 Q3 says the E0 sign-in design in #6 and #15 must be reconciled; the revised #15 body itself only asks the assessment to state whether the 18+ confirmation is sufficient); the Owner has not accepted the revised wording; and the revised #15 still has to be checked by an independent Checker, since it is an Epic 0 issue edited by an Epic 1 session. This paper made no edits to either issue. Issue text can change again; re-read before relying on this row. | #6 and #15 live bodies and comments, re-read by the Builder at about 17:35Z, before this commit; #37 comments | Low to Medium (was High before the edits) |
| F-04 | The `main` ruleset exists only as a file. It is **not shown as applied**: the branch list reports `main` as `protected: false`. If it were applied, it requires 0 approving reviews, no code-owner review and no thread resolution, so a Checker report is not enforceable by GitHub, and CODEOWNERS says it is "enforced only with branch protection". Applying it is an Owner action. *Owner status unknown to the Builder.* A Checker's read-only API reads on 27 Dec (about 17:20Z, repository rulesets endpoint) returned an empty rulesets list for the repository, which is consistent with "not applied" (Checker observation, not re-verified by the Builder). | `.github/rulesets/main.json`; `.github/CODEOWNERS`; branch listing; Checker GET | High |
| F-05 | Required check is `check` only: privacy scan, docs check, and `npm test` when code changes. There is no secret scanning, dependency or licence audit, lint, or type check in CI; there is no code yet to apply them to. `.github/dependabot.yml` exists (version updates for GitHub Actions, as in merged PR #1). GitHub-side secret scanning, push protection, private vulnerability reporting and Dependabot alerts are Owner-reported open actions (tracker #3, 26 Dec); the Builder did not verify them. A Checker's read-only repository read on 27 Dec showed secret scanning, push protection and Dependabot security updates as `disabled` (Checker observation, not re-verified by the Builder). | `ci.yml`; `dependabot.yml`; tracker #3; Checker GET | Medium |
| F-06 | `SECURITY.md` on `main` states private reporting is off and the contact is `[TBD]`, so there is no working private route. #56 (open, Epic 1 session) adds a safety-reporting section but not a vulnerability contact; #59 allowed the domain in the scanner so a contact can later be added. | `SECURITY.md`; #56; #59 | Medium |
| F-07 | `main` has no `LICENSE` and the repo is public. Licence choice (AGPL-3.0 proposed on a retired branch) is undecided. | repository root listing; ADR-001 line 88 | Medium |
| F-08 | Operational foundations are documented only as intentions. AGENTS.md section 1 lists these as "planned; none on `main`": testing strategy, privacy and retention documents, authentication specification, infrastructure documentation. There is also no environment-separation document, incident-management or breach-response procedure, cost-control and spend-approval procedure, or secrets-handling procedure beyond the AGENTS.md rules and an empty `.env.example`. The #44 working papers cover part of this but are unmerged and unreviewed by the Owner. | `AGENTS.md` section 1; `docs/` listing; `.env.example`; #44 | High |
| F-09 | Backup and recovery working targets (7-day retention, RPO 15 min, RTO 4 h) are provisional. The Owner answer is in #37 comment 8123301463, with applications in tracker #3 (8123345490), #15 and Epic 1 issues; none is yet a decision-log row. That comment says point-in-time restore on the free plan is "to be verified, not assumed". Epic 1's #57 Annex 4 reports D1 Time Travel as 7 days on Free and 30 on Paid; that is the Epic 1 session's finding and was not verified here. | #37; tracker #3 | Medium |
| F-10 | Independent review: the Operating Model says a Claude subagent is not assumed sufficient for T1 and the Owner names the Checker. The Owner's O-6 answer accepts a fresh same-model Claude session. Neither mechanism is technically enforced (F-04). | Operating Model section 2; #37 | Medium |
| F-11 | Several stale or undecided PRs (#4, #19, #23, #44) overlap Epic 0 content. The tracker records #4 as Checker FAIL and #19 as stale. Nobody has recorded accept, supersede or close decisions. | PR list; tracker #3 | Medium |
| F-12 | Age handling is now a **launch assessment gate** (OD-D), and it is not commissioned or done. Controller analysis, Article 6 and Article 9 basis, DPIA, processors, transfers, Online Safety Act and Children's Code applicability are unresolved. This paper gives no legal conclusion on any of them. | #37 OD-D | High (launch gate) |

## 4. Proposed Epic 0 child stories (proposal only; no issue created)

Recommendation: the Owner confirms this split before any issue is opened. Each would be `Proposed`, planning or documentation only, and independently checked.

| Proposed ID | Outcome | Depends on | Tier |
|---|---|---|---|
| E0.1 | Governance adoption: confirm or complete the decision-log row for the Operating Model (F-01), settle a decision-ID scheme that avoids the G-002 and G-003 collision and Epic 1's DL-nn drafts (F-02a), and a tracked plan to bring the Owner decisions in F-02 into `DECISIONS.md` without duplicating Epic 1's #50 | Owner | T1 |
| E0.2 | Finish the Epic 0 age and sign-in reconciliation (F-03): the sign-in and notice design against the 18+ tick-box, and an independent check of the revised #6, #15 and #17 text. The #6 note, the #15 body revision and comment, and the #17 annotation already exist | Owner authorisation exists (#37, 16:51Z); coordinate with the Epic 1 coordinator, who made those edits | T1 |
| E0.3 | Repository protection: Owner-verified ruleset state, review-count and Checker-evidence policy, security features checklist (F-04, F-05, F-06) | Owner actions | T1 |
| E0.4 | Engineering foundations: testing strategy and evidence requirements, secrets and configuration handling, environment separation, CI extension proposals (F-05, F-08) | E0.3, ADR-001 status | T1 |
| E0.5 | Operations: backup and recovery principles, incident and breach procedure, cost-control and spend-approval procedure (F-08, F-09) | Owner decisions, OD-D | T1 |
| E0.6 | Privacy and legal assessment commissioning pack: question list for qualified advisers, decision register (F-12) | Owner commissions adviser | T1 |
| E0.7 | Licence and public-repository decision paper (F-07) | Owner | T1 |
| E0.8 | Disposition of stale PRs #4, #19, #23, #44 (F-11) | Owner | T3 |
| E0.9 | Sign-in, session and account-recovery design and its evidence: provider choice, the stay-signed-in decision (recorded in tracker #3, 26 Dec, not yet a row), shared-device protections, recovery and deletion, reconciled with the 18+ tick-box. Stop-and-ask area (authentication, personal data); no provider is chosen here | ADR-001 status, E0.6, Owner decisions | T1 |
| E0.10 | Mobile-first accessible shell, abuse and rate-limit protection, observability and cost monitoring: the remaining #6 scope items, as planning only | E0.4, E0.9 | T2 |

## 5. Owner decisions needed

1. Confirm adoption of the Operating Model and AGENTS.md overlay by a decision-log row (F-01).
2. Confirm whether the Epic 0 child breakdown in section 4 is wanted, and who opens the issues.
3. State whether the `main` ruleset is applied, and whether to require a review count above zero (F-04).
4. Decide the licence question, or defer it explicitly (F-07).
5. Name the Checker for T1 reviews in Epic 0, or confirm that a fresh same-model Claude session is acceptable here as in O-6 (F-10).
6. Decide accept, supersede or close for the stale PRs #4, #19, #23 and #44 (F-11).
7. Commission, or defer, the legal and privacy assessments (F-12).

## 6. Dependencies affecting Epic 1

- **Adult-only first release (Q3)** is already applied in Epic 1. Epic 0 issue text now says so (#6 note, #15 body), but the sign-in and notice design is not yet reconciled with the 18+ tick-box (F-03).
- **OD-D** assessments gate any real user or data (the Owner's wording: launch gate before any real user or data).
- **Backup targets (O-5) and the deletion journal (O-9, Q6)** are Owner working targets and design decisions in Epic 1. If E0.5 is approved, it would need to agree with them; plan limits are not verified here (F-09).
- **CI and ruleset** changes (E0.3, E0.4) would change what Epic 1 PRs must pass. They should not be applied while Epic 1 PRs are in flight without notice.
- **Decision-log rows** from Epic 1's #50 and any from E0.1 must not collide on IDs.

## 7. Limits

- GitHub settings (ruleset, secret scanning, private reporting) could not be read with the tools available in the Builder's session. Their state is unverified by the Builder; the Checker observations in F-04 and F-05 are the only reads and are one-time.
- Issue state in this file is as read on 27 Dec 2026 and can change as the Epic 1 coordinator and Owner edit issues; re-read before relying on it.
- No provider documents were fetched. No claim about provider limits, terms or data location is made.
- This paper is not legal advice and gives no conclusion on UK GDPR, the Children's Code or the Online Safety Act.
- The review of this paper by an independent Checker is recorded on its PR, against the exact head commit, not in this file.
