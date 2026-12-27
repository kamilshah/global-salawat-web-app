# Product scope and plan index

**Status: Proposed. An index, not a decision.** It records where the current product scope and the Owner decisions it relies on live, so nobody has to rebuild them from comments. It approves nothing, marks nothing `ready` and authorises no implementation, spend, deployment or real data. If this page and an issue or the decision log disagree, the issue or the decision log wins and this page is wrong.

Written by an AI Builder (Claude Code, Epic 0 session) for issue #5. Read the live issues before relying on any row; they are still being edited. **Facts about issue and PR state below were read on 2026-12-27 (UTC) and may have changed.** This PR does not edit the `AGENTS.md` section 1 table, which still says no `docs/product/` folder exists on `main`; once this page is merged that one row is out of date until the Owner approves an `AGENTS.md` change (only the Owner may approve changes to `AGENTS.md`). Until then, read that row as describing the state before this page.

## 1. What the product is

The project description is in [`AGENTS.md`](../../AGENTS.md) (section "Project"). In short: a simple web application for recording Salawat recitations and viewing personal and shared totals, reliable and accessible rather than competitive, collecting as little as possible. This page does not restate it.

## 2. Where decisions are recorded

| Source | What it holds | Status |
|---|---|---|
| [`docs/governance/DECISIONS.md`](../governance/DECISIONS.md) | The append-only decision log. Today only G-001 (adoption, `[TBD]`), G-002 and G-003 (agent tool permissions). | Authoritative once an Owner-merged row exists |
| [#37 decision register](https://github.com/kamilshah/global-salawat-web-app/issues/37) | Owner decisions stated in attributable sessions (R-rows, OD-A to OD-D, O-1 to O-13, Q-answers), recorded by AI sessions. Not yet rows in the log. | Recorded, not yet logged; the Owner approves each by merging its row |
| [#3 master tracker](https://github.com/kamilshah/global-salawat-web-app/issues/3) | A one-line index of events. | Index only |

The retired trial branch's G-004 to G-018 are not authority (#37 R34).

## 3. Decisions this plan relies on

Each is recorded in #37 as an Owner decision, with its limits. None is a decision-log row yet. Open the row for the exact wording and limits.

| Topic | Where |
|---|---|
| First release is adult-only (18+); sign-up confirmation; no age data stored beyond that it was given and when; under-18 arrangements deferred and barred by AGENTS.md rule 11 | #37 R25 to R27 |
| First release includes minimal private invite-only groups | #37 R20, R21 |
| Salawat is the only counted type in the first release | #37 R01 |
| An accepted submission counts once; group attribution is not a second global contribution | #37 R02 |
| ADR-001 stack accepted for **synthetic, non-production** work only; a synthetic ledger spike on a **local** runtime only | #37 R30, R31 |
| No scheduler and no email provider approved | #37 R19 |
| Legal, privacy and safeguarding assessments are launch gates, not commissioned | #37 R32 and section 4 |
| "Stay signed in" (cookie at most 400 days, renewed on use), implementation unspecified | #37 R33 |
| No leaderboards, rankings or streak pressure; no identity verification | `AGENTS.md` rules 9 and 12 |

Also recorded in #37 (section 3a and comment 8122279635): O-11 (three gates G1-core, G1-life, G1-pub), O-12 (#36 split; #58 is #36b) and O-13 (a sole group owner must hand over or delete the group before deleting their own account). On 27 Dec the Owner stated, as recorded in tracker #3 (comment 8128176170): "O-11 to O-13 stand as recorded." They are cited here as recorded in #37, not as decision-log rows; Epic 1's #50 carries the drafts. This creates or changes no gate.

## 4. Epics and the proposed first release

| Epic | Issue | Status | In the proposed first release? |
|---|---|---|---|
| E0 Platform foundation and launch safeguards | [#6](https://github.com/kamilshah/global-salawat-web-app/issues/6) | Proposed | Yes, as the foundation (proposal in #17) |
| E1 Salawat counting and the Global Salawat total | [#7](https://github.com/kamilshah/global-salawat-web-app/issues/7) | Proposed | Yes (proposal in #17) |
| E2 Groups and community participation | [#8](https://github.com/kamilshah/global-salawat-web-app/issues/8) | Proposed | Minimal private groups only (#37 R20) |
| E3 Recitation types and shared library | [#9](https://github.com/kamilshah/global-salawat-web-app/issues/9) | Proposed | No: deferral proposed in #17, not approved |
| E4 Dua requests and participation | [#10](https://github.com/kamilshah/global-salawat-web-app/issues/10) | Proposed | No: deferral proposed in #17, not approved |

The Ramadan 2027 scope and delivery plan is [#17](https://github.com/kamilshah/global-salawat-web-app/issues/17) (Proposed, planning only). Epic 1's work-package plan is [#49](https://github.com/kamilshah/global-salawat-web-app/issues/49). As of 2026-12-27 Epic 0 has twelve open child stories, E0-A to E0-L (#65 to #70 and #73 to #78), all labelled `Proposed`; the split they implement is proposed in open PR #60 (not merged), which is an assessment, not an approval.

## 5. What is not approved

Production deployment, DNS, any paid plan, provisioning of any service, a sign-in provider, an email provider, a scheduler, real participant or recitation data, public groups, notifications, custom recitation types, audio, Dua requests, Surah Yasin and Quran Khatam workflows, chat, comments, feeds and leaderboards. Religious content is supplied and approved by the Owner only (`AGENTS.md` rule 6).

## 6. Gates between a plan and a release

1. The Owner labels an issue `ready` (no AI does).
2. The Owner invokes a Builder for it (`AGENTS.md` section 6).
3. A T1 change gets an independent Checker review of the exact commit; a Checker PASS is evidence, not approval.
4. The Owner merges.
5. Before any real user or data: the external legal, privacy and safeguarding assessments (#37 R32) are done and recorded, and the Owner explicitly authorises launch.

## 7. Related open PR #4 (not assessed here)

Open PR #4 (draft) also proposes product documents (a brief and an epics page under `docs/product/` on its own branch), the same `.github/ISSUE_TEMPLATE/epic.md` path as this PR, and an `AGENTS.md` edit. It is being handled separately and this PR does not assess it. Only what is recorded: tracker #3 comment 8105060304 (2026-12-26, 22:36Z) recorded that PR #4 had a Checker FAIL and was undecided; PR #4 has since been revised, and a later Checker report comment on it (comment 8129979347, 2026-12-27, 20:40Z) records a FAIL verdict on its then head. Do not treat PR #4's text, nor this index, as approved scope. If both PRs are merged there is a file conflict on `epic.md` and overlapping `docs/product/` content; the Owner decides the order and whether PR #4 is closed (that question is carried in PR #60 as part of E0-K, #77).
