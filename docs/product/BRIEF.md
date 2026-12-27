# Global Salawat — product brief

**Status: Proposed. A pointer document, not a decision and not implementation authority.** It summarises current product scope and says where each requirement is authoritatively recorded, so requirements live in one place. It records no Owner decision, marks nothing `ready`, and authorises no implementation, deployment, infrastructure, spend, real participant data or religious content.

**If sources differ,** this brief is the one that is wrong. The approved record is [`docs/governance/DECISIONS.md`](../governance/DECISIONS.md); the [Owner decision register #37](https://github.com/kamilshah/global-salawat-web-app/issues/37) is an AI-written record of Owner decisions not yet in the log, and is not itself an approval. If the log and #37 disagree, or #37 is unclear, stop and ask the Owner (`AGENTS.md` section 5). The issues are edited in place: read them live.

Repository-wide rules (synthetic data only, no invented religious content, no secrets, no deployment or spend without Owner approval) are in [`AGENTS.md`](../../AGENTS.md) and are not repeated here.

## 1. Purpose

Make it simple and reliable for people to count Salawat and to see one public **Global Salawat** total. The product is about accurate counting, not competition or social ranking, and collects as little about participants as possible (`AGENTS.md`, project description and rules 8, 9 and 12).

## 2. First-release scope, as currently recorded

Each row points to the authoritative record. Open it for the exact wording and limits. "R" and "O" ids are rows of #37. Many of these positions now also appear as rows G-040 to G-075 in `DECISIONS.md`, where they are labelled "Draft"; each "O" id above is the same "O-n" in that log, but the "R" ids are not all mapped to a row there, so open #37 for those. The Owner approves a row by merging it, and a row's presence is not by itself an implementation authority.

| Area | Current position | Recorded in |
|---|---|---|
| Who may use it | **Adult-only (18+).** The terms say so and sign-up needs a confirmation; nothing about age is stored beyond that the confirmation was given and when. Under-18 and parent-managed arrangements are **deferred** and remain barred by `AGENTS.md` rule 11 until the assessment and a separate Owner decision. | #37 R25–R27 |
| Identity | No real-world identity verification, identity documents, legal name or date of birth. Sign-in proves control of an account, not identity. | #37 R23 |
| What is counted | Only the default Salawat type counts; custom or other types are excluded from the first release. An accepted submission counts exactly once, across personal, optional single group and Global. | #37 R01, R02, R06 |
| Counting model | Self-reported; sign-in needed to submit, none to view the public total. Counting, retry, correction, aggregation, deletion and restore follow the rules in the specification, not this brief. | #37 R04, R07–R12; specification [#57](https://github.com/kamilshah/global-salawat-web-app/issues/57) |
| Public wording | "Salawat submitted by participants". Must not imply independently verified recitation. | #37 R03 |
| Public total | Counts only accepted contributions of the default Salawat type. A rounded, batched view of the current corrected total; a later batch may decrease after corrections. Cadence, thresholds and suppression values are unresolved. Not an anonymity guarantee. | #37 R28, R29 |
| Groups | Minimal **private, invite-only** groups only. Public groups, notifications and full Groups functionality are deferred. | #37 R20–R22; [#42](https://github.com/kamilshah/global-salawat-web-app/issues/42); [#36](https://github.com/kamilshah/global-salawat-web-app/issues/36) |
| Inactivity | Final warning by email at five months (in-app notifications deferred); deletion after six months without an accepted submission, plus the margin in OD-T1. No scheduler or email provider is approved. | #37 R15–R19 |
| Restore and deletion | Restore resets the inactivity baseline (O-10). An external, append-only deletion journal is required (O-9; design and local testing only; the resurrection risk is not accepted until a design is implemented, tested and independently reviewed). | #37 O-9, O-10 |
| Backups | RPO and RTO are **design targets**, not evidence of feasibility and not permission to provision or spend. The retention figure is whatever #37 O-5 currently says; read it there. O-5 also requires encrypted, access-controlled backups with restoration testing, and records that deleted personal data may remain in backups until expiry (to be covered by the privacy assessment). | #37 O-5 |
| Platform | The ADR-001 stack is accepted by the Owner for **synthetic, non-production** implementation only (the ADR document itself remains Proposed). No production, DNS, spend, provisioning, sign-in provider or email service. | #37 R30, R31; [ADR-001](../adr/ADR-001-hosting-and-stack.md) |
| Implementation gates | G1-core, G1-life and G1-pub are three separate implementation gates (not launch gates). | #37 O-11; [`EPICS.md`](EPICS.md) |

## 3. Directions not in the first release

Product ideas discussed with the Owner that are **not approved for the first release**. They are listed so they are not lost, not to schedule them. Each would need its own specification, Owner decision and (where noted) assessment.

- Public groups and notifications: fast-follow candidates only (#37 R22). Group discovery is excluded from the first release.
- Personal or group recitation types, a shared recitation library, optional purposes or intentions: deferral proposed in [#17](https://github.com/kamilshah/global-salawat-web-app/issues/17); not approved. Any religious text, translation or audio must be supplied and approved by the Owner (`AGENTS.md` rule 6).
- Dua requests (a different data class, with public-visibility and moderation questions), Surah Yasin and Quran Khatam workflows: later-phase ideas only. #17 defers them; no design or Owner decision exists.
- Under-18 participation (teen accounts, parent-managed counting): deferred, see §2.

## 4. External assessments (launch gates; none commissioned or complete)

Legal, privacy and safeguarding assessments are required before any real user or data (#37 R32, section 4; [#15](https://github.com/kamilshah/global-salawat-web-app/issues/15)). They cover at least the UK GDPR lawful basis and special-category condition, whether retained aggregates are anonymous, retention and backup consequences, and whether the 18+ confirmation is sufficient. Operational readiness (backup, restore and deletion-journal feasibility) is likewise unproven. This brief does not state or imply that any of these is done.

## 5. Not in scope of any current proposal

Identity verification, leaderboards, rankings, streak pressure, chat, comments and social feeds, messaging automation, and use of real participant or recitation data during development.
