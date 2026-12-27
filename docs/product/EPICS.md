# Proposed epic plan

**Status: Proposed. A pointer document, not a decision and not implementation authority.** It shows how the epics relate and which gates stand between a plan and a release. No epic or story is marked `ready` by this file, and finishing documentation never implies permission to implement, deploy, release, spend or use real data (`AGENTS.md` section 6). Scope is in [`BRIEF.md`](BRIEF.md) and, authoritatively, in the [Owner decision register #37](https://github.com/kamilshah/global-salawat-web-app/issues/37); stories are GitHub issues, so this file defines no story identifiers and does not list stories. Read the live issues before relying on this page; they are edited in place.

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

None of these is complete today. Sources are given for each; "proposed" means it is not an Owner decision.
- Legal, privacy and safeguarding assessments commissioned, completed and recorded before any real user or data, including whether the 18+ confirmation is sufficient (#37 R32, R26 and section 4: Owner decision).
- E0 sign-in, session, privacy notice and account-deletion design (proposed in [#6](https://github.com/kamilshah/global-salawat-web-app/issues/6); not an Owner decision).
- Backup and deletion-journal feasibility: O-5 targets are design targets only and technical feasibility stays explicit; the O-9 resurrection risk is not accepted until a design is implemented, tested and independently reviewed (#37 O-5, O-9: Owner decisions).
- A scheduler and an email provider approved separately before automatic inactivity deletion or warnings are enabled (#37 R19: Owner decision).
- The Owner's explicit authorisation of launch, deployment and spend (`AGENTS.md` sections 2 and 6).

## 4. Cross-cutting requirements

Not separate systems; acceptance criteria inside the relevant issues: privacy by default and minimum data; accessible, mobile-first UI; idempotent, auditable count writes; safe pending and retry behaviour; retention that preserves count integrity; no unapproved dependency, service, schedule, spend, DNS or deployment.

## 5. Decisions the Owner still has to make

Taken from #37 (section 3a and the "not decisions now" list). This page decides none of them:
- The numeric parameters: public-total cadence and thresholds, count caps and rate limits, `MAX_OP_AGE`.
- Which of O-5, O-8, O-9 and O-10 remain provisional or conditional until the assessments and a tested design exist.
- Commissioning the external assessments; sign-in and session design; scheduler and email provider.
- Whether any deferred direction (BRIEF §3) enters a release, and when.
