# Global Salawat — product brief

**Status: Proposed.** This brief consolidates the product direction discussed with the Owner. It is not implementation authorisation. Decisions requiring approval remain subject to `docs/governance/DECISIONS.md`.

## 1. Purpose

Make it easy for individuals and communities to count Salawat together. The distinctive platform mission is one public **Global Salawat** total.

The experience should be simple for users, reliable behind the scenes and flexible enough to support other recitations without turning the app into a complicated social network.

## 2. Core experience

### Salawat counting
- Salawat is available by default to every user and group; it cannot be removed.
- Users can count with a tap counter or enter a number recited away from the app.
- Users can see their own daily and lifetime totals.
- A count may be personal or assigned to one group, never multiple groups; it contributes once to the global total.
- Users can correct mistakes through a traceable correction process.
- Offline counts must remain pending until the server confirms acceptance; retries must not duplicate counts.
- No leaderboards or rankings.

### Global Salawat
- One public total is displayed on the app's public landing page.
- It includes eligible personal Salawat and Salawat recorded for groups.
- It excludes other recitation types, including Surah Yasin and Quran Khatam.
- Each accepted contribution is included once only.
- Group-admin-entered contributions must be visibly distinguished from individual submissions and must not duplicate member-submitted counts.
- The precise eligibility and attribution rules require a technical design and Owner approval before implementation.

### Groups
- Anyone may create a group; a person may belong to several groups.
- Groups may be public or private.
- Public groups are discoverable. The group administrator controls whether joining is direct or requires approval.
- Private groups are not publicly discoverable and require an invitation or administrator approval.
- Group administrators manage membership and group recitation types.
- Group totals are visible to group members; individual contribution visibility follows the recorded consent and privacy decisions.
- Group totals and invitations may be shared through user-initiated WhatsApp share links or text. No WhatsApp messaging automation.

### Purposes and intentions
- A person or group may optionally add a short purpose/ intention to a recitation activity.
- A purpose is optional; ordinary counting must remain immediate and uncomplicated.
- Avoid asking for names or personal details that are not needed.
- Personal purposes are private by default. A group purpose is visible only according to the group's visibility and the creator's explicit sharing choice.

## 3. Recitation types and shared library

- Salawat is the centrally provided default type.
- Individuals may create personal recitation types; group administrators may create types for their groups.
- A custom type starts with a name and may include Arabic text, an audio recording, a description and translations.
- Group administrators may choose to publish a group-created type to a shared library.
- Other groups may discover and adopt shared types.
- The source creator controls the original shared item. Adopting groups choose when to accept updates; adoption does not merge counts between groups.
- Custom types do not become platform-wide types or contribute to Global Salawat merely because they use a similar name.
- Surah Yasin and Quran Khatam are planned fast follows. Their full workflows should be specified separately; do not force structured Khatam progress into a simple numeric counter.

## 4. Dua requests

- Users can submit a Dua request with a short description.
- The requester chooses public or private visibility; private is the safe default.
- A request may be Dua-only or suggest an available recitation such as Salawat, Surah Yasin or Khatam.
- People may respond by making Dua privately or participating individually or through a group recitation.
- Joining a request does not automatically join a private group.
- Requesters can close or withdraw their requests.
- No public comments, chat or social feed in the initial scope.
- Provide reporting/moderation controls before enabling public requests.
- Requests should be cleaned up regularly to limit storage and moderation burden. Exact retention periods and treatment of reported requests remain Proposed and need an Owner decision.

## 5. Data, privacy and retention

- Existing recorded G-009 says accounts are for people aged 18 or over. The Owner's preferred proposed revision is to remove the blanket 18+ restriction: people aged 13–17 may have their own accounts, subject to the assessment below; children under 13 do not have accounts and participate through a parent/guardian's own account. This proposed revision does not supersede G-009 until the Owner makes and records a formal decision.
- For under-13 participation, the parent/guardian records the child's recitation through the adult's own account. Do not create a child login or separate child profile, or collect the child's name, date of birth or other identifying details merely to record counts.
- Do not collect a full date of birth or identity documents. The age-entry method is unresolved: compare year of birth with an age-band declaration (under 13 / 13–17 / 18+) for necessity, accuracy, data minimisation and retention. Neither is approved for collection yet.
- Any 13–17 account capability is conditional on the privacy and child-safety assessment, including age-appropriate privacy defaults, group visibility, contact and interaction risks, reporting/moderation, UK GDPR Article 6/9 analysis, Children's Code applicability and Online Safety Act applicability. This brief is not legal approval or implementation authorisation.
- Recitation records linked to a person can reveal religious belief. Treat them as sensitive/special-category data.
- Collect only what is needed for sign-in, display, group membership, counting, corrections and requested features.
- Personal counts are visible to the individual. Group administrators may see contributions to their own group only where the member has been told and agreed. Other members and the public see totals only.
- Existing G-005 decision: individual recitation entries are kept for about one month and then aggregated; the proposed operational detail in the earlier brief is 31 days followed by monthly totals. Confirm exact retention and correction window before implementation.
- Do not delete count history solely to save storage if doing so would undermine the approved aggregate or reconciliation policy.
- Dua requests, invitations, audio files and temporary uploads need separate retention and size limits. These policies are not yet approved.
- Before real users, assess and document lawful basis and Article 9 condition, privacy notice, account deletion/data-subject processes, processor/subprocessor arrangements and whether a DPIA is required. Do not treat this brief as legal approval.

## 6. Delivery shape

**Core release focus:** sign-in, Salawat counting, personal totals, groups, purposes, Global Salawat, custom recitation types, shared recitation library basics and Dua requests.

**Fast follows:** Surah Yasin and Quran Khatam workflows.

The order and release boundary remain Proposed until the Owner approves the epic plan. Build only what is needed for the first usable release.

## 7. Cost and hosting direction

- Keep running costs as close to zero as practical; design for free-tier limits without compromising count integrity, privacy or security.
- Preferred direction discussed: Cloudflare for application infrastructure, with IONOS used only for domain registration and nameservers delegated to Cloudflare.
- This is not a final architecture decision. ADR-001 remains Proposed apart from the small synthetic-data test approved by G-012.
- No paid plan, service, provisioning, DNS change or production deployment without explicit Owner approval.

## 8. Out of scope

Donations, chat, public social feeds, leaderboards, WhatsApp reminders/messaging automation, and unapproved religious content. Avoid adding unrelated features or complex campaign-management workflows.

## 9. Product principles

1. Make Salawat counting effortless.
2. Keep purposes optional.
3. Keep group and personal experiences simple.
4. Count each eligible Salawat contribution once.
5. Protect personal and religious information by default.
6. Prefer small, understandable workflows over speculative configurability.
7. Keep costs low, but never trade away correctness or privacy to save a small amount.
