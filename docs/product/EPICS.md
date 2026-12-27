# Proposed epic plan

**Status: Proposed. A pointer document, not a decision and not implementation authority.** It shows how the epics relate and which gates stand between a plan and a release. No epic or story is marked `ready` by this file, and finishing documentation never implies permission to implement, deploy, release, spend or use real data (`AGENTS.md` section 6). Scope is in [`BRIEF.md`](BRIEF.md) and, authoritatively, in the [Owner decision register #37](https://github.com/kamilshah/global-salawat-web-app/issues/37); stories are GitHub issues, so this file defines no story identifiers and does not list stories. Read the live issues before relying on this page; they are edited in place (state read: `main` at `cc04c32`, 2026-12-27).

## 1. Epics

| Epic | Issue | First release? | Notes |
|---|---|---|---|
| E0 Platform foundation and launch safeguards | [#6](https://github.com/kamilshah/global-salawat-web-app/issues/6) | Yes, as the foundation | Includes ADR-001 evidence ([#2](https://github.com/kamilshah/global-salawat-web-app/issues/2)), the privacy, security and recovery assessment ([#15](https://github.com/kamilshah/global-salawat-web-app/issues/15)), and sign-in, session and notice design, which must be reconciled with the adult-only (18+) confirmation (#37 R26). |
| E1 Salawat counting and the Global Salawat total | [#7](https://github.com/kamilshah/global-salawat-web-app/issues/7) | Yes | Counting, corrections, lifecycle and the public total. The Epic's own child table is authoritative for dependencies. |
| E2 Groups and community participation | [#8](https://github.com/kamilshah/global-salawat-web-app/issues/8) | **Minimal private invite-only groups only** (#37 R20, R21) | Safeguarding assessment is a blocker for [#42](https://github.com/kamilshah/global-salawat-web-app/issues/42). Public groups and notifications are deferred (#37 R22). |
| E3 Recitation types and shared library | [#9](https://github.com/kamilshah/global-salawat-web-app/issues/9) | No (deferral proposed in [#17](https://github.com/kamilshah/global-salawat-web-app/issues/17), not approved) | Depends on E1 and E2. Religious content is Owner-supplied only. Audio would need separate storage, cost and moderation approval. |
| E4 Dua requests and participation | [#10](https://github.com/kamilshah/global-salawat-web-app/issues/10) | No (deferral proposed in #17, not approved) | Needs its own visibility, moderation and retention decisions first. |

The Ramadan 2027 scope and delivery plan is [#17](https://github.com/kamilshah/global-salawat-web-app/issues/17) (Proposed, planning only). Epic 1's Builder work-package plan is [#49](https://github.com/kamilshah/global-salawat-web-app/issues/49).

## 2. Implementation gates (#37 O-11)

The three gates are distinct. Meeting one does not meet another, and none authorises work by itself: a Builder still needs the Owner's `ready` and an Owner instruction or standing authorisation (`AGENTS.md` section 6).

| Gate | Definition | Unlocks (see [#49](https://github.com/kamilshah/global-salawat-web-app/issues/49) §4 and the child table in #7) |
|---|---|---|
| **G1-core** | Decision-log rows ([#50](https://github.com/kamilshah/global-salawat-web-app/issues/50)) and ADR part 1 ([#51](https://github.com/kamilshah/global-salawat-web-app/issues/51)) merged by the Owner | The core counting issues |
| **G1-life** | G1-core and ADR part 2: retention, aggregation, deletion, restore, inactivity ([#52](https://github.com/kamilshah/global-salawat-web-app/issues/52)) | Lifecycle issues and groups |
| **G1-pub** | G1-core and ADR part 3: public total and privacy classification ([#53](https://github.com/kamilshah/global-salawat-web-app/issues/53)) | The public Global total |

G1-core depends only on #50 and #51. It is **not** blocked by the rest of Epic 1, by E0 launch safeguards, or by the external assessments. Those assessments (#37 section 4) gate any real user or real data, not synthetic implementation, except `AGENTS.md` rule 11. Which child issue waits for which gate is recorded in #7; this page does not copy it.

## 3. Launch gates (separate from the implementation gates)

Before any real user or participant data, all of the following are needed and none is done today:
- Legal, privacy and safeguarding assessments are commissioned, completed and recorded (#37 R32), including confirmation that the 18+ confirmation is sufficient.
- E0 sign-in, session, privacy notice and account-deletion design are approved and implemented.
- Backup, restore and deletion-journal feasibility is demonstrated against the design targets in #37 O-5 and O-9. The targets are not evidence.
- A scheduler and an email provider are separately approved before automatic inactivity deletion or warnings are enabled (#37 R19).
- The Owner explicitly authorises launch, deployment and any spend.

## 4. Cross-cutting requirements

Not separate systems; acceptance criteria inside the relevant issues: privacy by default and minimum data; accessible, mobile-first UI; idempotent, auditable count writes; safe pending and retry behaviour; retention that preserves count integrity; no unapproved dependency, service, schedule, spend, DNS or deployment.

## 5. Decisions the Owner still has to make

Taken from #37 (section 3a and the "not decisions now" list). This page decides none of them:
- The numeric parameters: public-total cadence and thresholds, count caps and rate limits, `MAX_OP_AGE`.
- Which of O-5, O-8, O-9 and O-10 remain provisional or conditional until the assessments and a tested design exist.
- Commissioning the external assessments; sign-in and session design; scheduler and email provider.
- Whether any deferred direction (BRIEF §3) enters a release, and when.
- Whether to merge this file at all. The same Owner question applies to [PR #62](https://github.com/kamilshah/global-salawat-web-app/pull/62), which proposes an overlapping scope index; the two should not both be merged without removing the overlap.
