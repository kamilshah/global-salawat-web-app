# Epic 0 baseline and readiness assessment

**Status: Proposed working paper. Nothing here is an Owner decision, an approval or implementation authority.**
Written by an AI Builder (Claude Code) for Epic 0 (#6). Recommendations are labelled as such. Items marked *Owner-reported* or *unverified* were not checked against the live service.

## 1. Baseline

| Item | Value | Read from |
|---|---|---|
| `main` at start | `cc04c322f98d50ee8ec157d831fb185344219851` (merge of #59) | GitHub, 27 Dec 2026 |
| E0 parent #6 | open, label `Proposed`, last edited 2026-12-26 13:29Z, no comments | GitHub |
| #6 sub-issues | **none** (the issue says child stories "will be drafted separately") | GitHub sub-issues API |
| `npm run check` on `main` | 4 tests pass, docs check passed, privacy scan passed | run locally on the `main` commit above |

Epic 1 (#7) is run by another Builder. Its issues, its open PRs (#56 and any later ones) and the files they touch were not edited here.

## 2. Inventory of Epic 0 and its stated dependencies

#6 names four dependencies. #2 and #15 each have further ADR-001 evidence tasks. None of these has a `ready` label.

| Item | Kind | State | Label | Note |
|---|---|---|---|---|
| #6 E0 Platform foundation and launch safeguards | Epic | open | Proposed | No child stories |
| #2 T-1 Review hosting and stack (ADR-001) | Dependency | open | Proposed | ADR text on `main` is a record of a retired trial, "Proposed evidence, not approved" |
| #5 T-2 Project instructions and product plan | Dependency | open | Proposed | Its criteria say AGENTS.md has no placeholders (merged in #39) and the plan PR #4 has a Checker FAIL and is undecided |
| #4 Governance and epic plan PR | Dependency (PR) | open | n/a | Stale; Checker FAIL per tracker #3 |
| #15 ADR-001e Privacy, security, location, recovery | Dependency | open | Proposed | Body still contains the superseded 13-17 model (see F-03) |
| #11, #12, #13, #14, #16 ADR-001a-d, f | Evidence tasks under #2 | open | Proposed | Not named by #6 directly |
| #17 T-3 Ramadan 2027 MVP scope | Related | open | Proposed | Annotated by the Epic 1 session |
| #3 Master tracker | Index | open | none | Never closed or rewritten |
| #37 / #38 | Epic 1 registers | open | Proposed | Epic 1-owned; read only |

Open PRs relevant to Epic 0, none merged: #44 (governance reconciliation and gap analysis, draft, base is older than `main`), #4, #19, #23, #43, #56 (SECURITY.md O-2 route, Epic 1 session). Merged: #39 (AGENTS.md), #45 and #48 (G-002, G-003), #59 (privacy-scan domain).

## 3. Verified findings

Each finding cites where it was read. Severity is the Builder's recommendation.

| ID | Finding | Evidence | Sev. |
|---|---|---|---|
| F-01 | The Operating Model's own header says it is **Proposed until adoption is recorded in `DECISIONS.md`**. The adoption row G-001 has date and source `[TBD]`. The governance the repo runs on is therefore formally unadopted. | `docs/engineering/OPERATING-MODEL.md` line 4; `docs/governance/DECISIONS.md` G-001 | High |
| F-02 | `DECISIONS.md` on `main` holds three rows (G-001 to G-003). Owner decisions OD-A to OD-D, O-1 to O-13, Q1 to Q6, C-024 and G-016 exist only as issue comments. G-004 to G-018 exist only on retired, unmerged branches, and ADR-001 and the AGENTS.md reading rules cite them. The Operating Model says one place for decisions. Epic 1 WP0 (#50) is drafting rows for its own decisions; the Epic 0 decisions (sign-in session, backup working targets, adult-only first release, 18+ tick-box) are not all covered by a tracked row task. | `DECISIONS.md`; tracker #3 comments; #37 comments | High |
| F-03 | **Epic 0 text contradicts a recorded Owner decision.** #6 and #15 still describe 13-17 own accounts, under-13 parent-managed participation and year-of-birth versus age-band assessment. The Owner decided on 27 Dec (Q3, #37 comment 8122279635) that the first release is adult-only (18+), with a sign-up tick-box and **no** date of birth, year of birth or age band stored; under-13 and teen arrangements stay barred by AGENTS.md rule 11. #15 also contradicts itself: its main body assumes 18+, and its addendum says it "supersedes the earlier assumption". The Owner authorised stale-text fixes to #6, #15 and #17 in the Epic 1 coordinator session (#37 comment 8125475672, 16:51Z). As of this baseline #6 and #15 were still unedited. | #6, #15 live bodies; #37 comments | High |
| F-04 | The `main` ruleset exists only as a file. It is **not shown as applied**: the branch list reports `main` as `protected: false`. If it were applied, it requires 0 approving reviews, no code-owner review and no thread resolution, so a Checker report is not enforceable by GitHub, and CODEOWNERS says it is "enforced only with branch protection". Applying it is an Owner action. *Owner status unknown.* | `.github/rulesets/main.json`; `.github/CODEOWNERS`; branch listing | High |
| F-05 | Required check is `check` only: privacy scan, docs check, and `npm test` when code changes. There is no secret scanning, dependency or licence audit, lint, or type check in CI; there is no code yet to apply them to. GitHub-side secret scanning, push protection, private vulnerability reporting and Dependabot alerts are Owner-reported open actions (tracker #3, 26 Dec) and were not verified. | `ci.yml`; tracker #3 | Medium |
| F-06 | `SECURITY.md` on `main` states private reporting is off and the contact is `[TBD]`, so there is no working private route. #56 (open, Epic 1 session) adds a safety-reporting section but not a vulnerability contact; #59 allowed the domain in the scanner so a contact can later be added. | `SECURITY.md`; #56; #59 | Medium |
| F-07 | `main` has no `LICENSE` and the repo is public. Licence choice (AGPL-3.0 proposed on a retired branch) is undecided. | repository root listing; ADR-001 line 88 | Medium |
| F-08 | Operational foundations are documented only as intentions. AGENTS.md section 1 lists these as "planned; none on `main`": testing strategy, privacy and retention documents, authentication specification, infrastructure documentation. There is also no environment-separation document, incident-management or breach-response procedure, cost-control and spend-approval procedure, or secrets-handling procedure beyond the AGENTS.md rules and an empty `.env.example`. The #44 working papers cover part of this but are unmerged and unreviewed by the Owner. | `AGENTS.md` section 1; `docs/` listing; `.env.example`; #44 | High |
| F-09 | Backup and recovery working targets (7-day retention, RPO 15 min, RTO 4 h) are provisional and recorded only in #37 comment 8123301463. Feasibility of point-in-time restore on the free plan is stated by that comment as "to be verified, not assumed". Not verified here. | #37 | Medium |
| F-10 | Independent review: the Operating Model says a Claude subagent is not assumed sufficient for T1 and the Owner names the Checker. The Owner's O-6 answer accepts a fresh same-model Claude session. Neither mechanism is technically enforced (F-04). | Operating Model section 2; #37 | Medium |
| F-11 | Several stale or undecided PRs (#4, #19, #23, #43, #44) overlap Epic 0 content. The tracker records #4 as Checker FAIL and #19 as stale. Nobody has recorded accept, supersede or close decisions. | PR list; tracker #3 | Medium |
| F-12 | Age handling is now a **launch assessment gate** (OD-D), and it is not commissioned or done. Controller analysis, Article 6 and Article 9 basis, DPIA, processors, transfers, Online Safety Act and Children's Code applicability are unresolved. This paper gives no legal conclusion on any of them. | #37 OD-D | High (launch gate) |

## 4. Proposed Epic 0 child stories (proposal only; no issue created)

Recommendation: the Owner confirms this split before any issue is opened. Each would be `Proposed`, planning or documentation only, and independently checked.

| Proposed ID | Outcome | Depends on | Tier |
|---|---|---|---|
| E0.1 | Governance adoption: decision-log row for the Operating Model (resolves F-01), and a tracked plan to bring the Owner decisions in F-02 into `DECISIONS.md` without duplicating Epic 1's #50 | Owner | T1 |
| E0.2 | Reconcile #6, #15, #17 text with the adult-only decision (F-03) | Owner authorisation exists (#37, 16:51Z); coordinate with the Epic 1 coordinator | T1 |
| E0.3 | Repository protection: Owner-verified ruleset state, review-count and Checker-evidence policy, security features checklist (F-04, F-05, F-06) | Owner actions | T1 |
| E0.4 | Engineering foundations: testing strategy and evidence requirements, secrets and configuration handling, environment separation, CI extension proposals (F-05, F-08) | E0.3, ADR-001 status | T1 |
| E0.5 | Operations: backup and recovery principles, incident and breach procedure, cost-control and spend-approval procedure (F-08, F-09) | Owner decisions, OD-D | T1 |
| E0.6 | Privacy and legal assessment commissioning pack: question list for qualified advisers, decision register (F-12) | Owner commissions adviser | T1 |
| E0.7 | Licence and public-repository decision paper (F-07) | Owner | T1 |
| E0.8 | Disposition of stale PRs #4, #19, #23, #43, #44 (F-11) | Owner | T3 |

## 5. Owner decisions needed

1. Confirm adoption of the Operating Model and AGENTS.md overlay by a decision-log row (F-01).
2. Confirm whether the Epic 0 child breakdown in section 4 is wanted, and who opens the issues.
3. State whether the `main` ruleset is applied, and whether to require a review count above zero (F-04).
4. Decide the licence question, or defer it explicitly (F-07).
5. Name the Checker for T1 reviews in Epic 0, or confirm that a fresh same-model Claude session is acceptable here as in O-6 (F-10).
6. Decide accept, supersede or close for the stale PRs (F-11).
7. Commission, or defer, the legal and privacy assessments (F-12).

## 6. Dependencies affecting Epic 1

- **Adult-only first release (Q3)** is already applied in Epic 1. E0 text still disagrees (F-03).
- **OD-D** assessments gate any real user or data for both epics.
- **Backup targets (O-5) and the deletion journal (O-9, Q6)** depend on E0.5 and on plan limits that were not verified.
- **CI and ruleset** changes (E0.3, E0.4) would change what Epic 1 PRs must pass. They should not be applied while Epic 1 PRs are in flight without notice.
- **Decision-log rows** from Epic 1's #50 and any from E0.1 must not collide on IDs.

## 7. Limits

- GitHub settings (ruleset, secret scanning, private reporting) cannot be read with the tools available in this session. Their state is unverified.
- No provider documents were fetched. No claim about provider limits, terms or data location is made.
- This paper is not legal advice and gives no conclusion on UK GDPR, the Children's Code or the Online Safety Act.
- The review of this paper by an independent Checker is recorded on its PR, against the exact head commit, not in this file.
