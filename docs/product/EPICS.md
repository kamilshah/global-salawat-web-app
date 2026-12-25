# Proposed epic plan

**Status: Proposed — for Owner review.** No story is ready for implementation. This plan must be independently checked against the live repository, `AGENTS.md`, the decision log and ADRs before Owner approval.

Keep the backlog small. Each story should be independently testable, have observable acceptance criteria, name dependencies and avoid duplicating another story. Split work so a PR is normally around 400 changed lines or fewer. Stories touching authentication, personal/religious data, permissions, retention, audio uploads or infrastructure are T1 unless the Owner explicitly determines otherwise.

## E0 — Foundation and launch safeguards

Purpose: establish only the foundations needed to deliver the product safely.

Proposed stories:
1. **E0.1 Confirm product scope and decision log** — reconcile the proposed brief with explicit Owner decisions; identify unresolved questions without converting proposals into approvals.
2. **E0.2 Validate the proposed hosting and stack** — complete issue #2, including the Workers CPU/authentication and D1 concurrency evidence; no production deployment or spend.
3. **E0.3 Implement approved sign-in** — Google and emailed-link sign-in only after provider, session, recovery, privacy and cost decisions are approved.
4. **E0.4 Build the mobile-first application shell** — accessible navigation and responsive layout without adding unapproved services or dependencies.
5. **E0.5 Complete pre-launch privacy and account controls** — approved privacy notice, account deletion and data-subject handling before real users.

Dependencies: E0.1 and E0.2 precede implementation authorisation for dependent stories. E0.3 and E0.5 are blockers to real-user launch.

## E1 — Salawat counting and Global Salawat

Purpose: make personal and group Salawat counting reliable and effortless.

Proposed stories:
1. **E1.1 Provide Salawat by default** — every user can access the platform's canonical Salawat type; it cannot be removed or replaced by a user-created lookalike.
2. **E1.2 Build the personal counter and manual entry** — tap to increment, enter an offline/manual amount, and see the user's own daily and lifetime totals.
3. **E1.3 Save counts safely, including offline retries** — pending local counts, server acknowledgement, idempotency and safe retry with no duplicate effect.
4. **E1.4 Correct a count** — corrections preserve an auditable relationship to the original and update affected totals consistently.
5. **E1.5 Display the public Global Salawat total** — aggregate eligible Salawat exactly once; do not include other recitation types or group opening balances unless separately approved.
6. **E1.6 Record group-admin contributions distinctly** — administrator-entered contributions are attributed as such and cannot be mistaken for, or duplicate, individual entries.
7. **E1.7 Reconcile count totals** — prove personal, group and global totals against accepted entries and corrections.

Dependencies: approved identity and data/privacy decisions; group contribution story depends on E2 group foundations. Global total must not be launched until attribution and reconciliation criteria are approved.

## E2 — Groups

Purpose: let people create, discover and participate in communities.

Proposed stories:
1. **E2.1 Create a group and appoint its creator as admin** — minimum group details and clear ownership.
2. **E2.2 Configure public or private visibility** — public groups are discoverable; private groups are not listed publicly.
3. **E2.3 Join a public group** — support direct join or admin approval according to the group's setting.
4. **E2.4 Invite people to a private group** — invitation-based access with expiry and revocation rules.
5. **E2.5 Manage group membership and admins** — add/remove members and transfer admin rights with clear permissions.
6. **E2.6 Show group Salawat totals** — members see group totals; individual contribution visibility follows the recorded consent rules.
7. **E2.7 Share group invitations and totals** — user-initiated WhatsApp share text/link only.

Dependencies: approved sign-in, privacy/consent rules and E1 count model.

## E3 — Recitation types and shared library

Purpose: let individuals and group admins add recitations without complicating Salawat counting.

Proposed stories:
1. **E3.1 Add a personal recitation type** — user-created type with a name and optional description, scoped to that user.
2. **E3.2 Add a group recitation type** — group admin creates a type with name, optional Arabic text, description and translations.
3. **E3.3 Add audio to a group recitation type** — upload or link only after storage provider, size/type limits, moderation and cost are approved.
4. **E3.4 Publish a recitation to the shared library** — creator chooses to share; preserve attribution and source.
5. **E3.5 Discover and adopt a shared recitation** — another group can adopt it without merging group data or counts.
6. **E3.6 Review and accept shared-content updates** — adopting group admin controls when updates are applied; preserve versions and source.
7. **E3.7 Add Surah Yasin support** — fast-follow workflow with approved religious content and its own totals.
8. **E3.8 Add Quran Khatam support** — fast-follow structured progress/assignment workflow; specify separately rather than forcing it into a simple count.

Dependencies: E1 generic count foundation and E2 group permissions. Religious content requires Owner or named-scholar approval. Audio storage requires explicit service/cost approval.

## E4 — Dua requests

Purpose: let people ask for Dua and optionally invite participation in a recitation.

Proposed stories:
1. **E4.1 Submit a Dua request** — short text, creator, status and private-by-default visibility.
2. **E4.2 Choose request visibility** — requester can make a request public or private; enforce access boundaries.
3. **E4.3 Suggest a recitation for a request** — optional link to an available type, or Dua-only.
4. **E4.4 Participate in a request** — allow a person to respond with private Dua or join a relevant individual/group recitation; joining does not grant access to a private group.
5. **E4.5 Close or withdraw a request** — requester can close or withdraw; state is clear.
6. **E4.6 Report and moderate a request** — minimum report and review workflow before public requests are enabled.
7. **E4.7 Automatically clean up stale requests** — scheduled housekeeping only after approval of the schedule/service, retention rules and free-tier cost impact.

Dependencies: approved identity, privacy, visibility and moderation rules. Public launch is blocked until moderation and retention policies are approved.

## Cross-cutting requirements

These are acceptance criteria within relevant stories, not extra standalone systems unless evidence justifies them:
- privacy-by-default and least data collection;
- accessible, mobile-first UI;
- idempotent count writes and auditable corrections;
- safe handling of offline/pending states;
- retention and cleanup that do not damage count integrity;
- monitoring of actual free-tier usage and clear failure behaviour;
- no unapproved dependencies, services, schedules, spend, DNS or deployment.

## Decisions still needed before stories can become ready

- Complete the architecture review and proof of concept in issue #2.
- Confirm exact count attribution and whether admin-entered contributions qualify for the Global Salawat total.
- Confirm group public-join approval modes and invitation expiry.
- Confirm personal/group recitation type ownership and shared-library update semantics.
- Approve religious content governance and audio storage approach.
- Define Dua request retention, moderation and reported-request handling.
- Confirm privacy, lawful basis, Article 9 condition, age assurance and deletion process before real users.
- Confirm release ordering and explicit Owner authorisation.
