# Epic readiness reports (E0 to E4)

> _AI-written (Claude Code, 2026-12-27). **Proposed.** This work did not mark any issue Ready and did not edit any issue body or label. Issue #25 **already carries the `ready` label** (meaning "Accepted by the Owner (Owner only)"), applied under the Owner's delegation before this work; #25 itself says revisions 7 and 8 changed the specification after the label was applied, so a Builder must re-read the live body and the Owner may wish to re-confirm. This PR does not change that label. Issue #25 is otherwise excluded. "Refinement" below is text the Owner may paste into issues._

Format for each epic: state, what is already decided (with source), gaps, proposed child stories (not created; creating issues was not attempted, and duplicates must be avoided), blockers, fast-follow.

## E0 Foundation (#6)
**State:** Proposed. **No child stories exist** (`has_children: false`); the work is spread over #2, #5, #11 to #16, #17. Readiness: **not ready**.
**Decided (sources):** minimal identity (no legal identity, documents or date of birth; self-declaration) in #15 Owner direction 2026-12-26; stay signed in until sign-out, cookie at most 400 days renewed on open (#3 comment, 2026-12-26); stack for synthetic work only (OD-A); legal, privacy and safeguarding assessments are a launch gate (OD-D); age model is a direction only (G6 in `01-...`).
**Gaps and proposed stories (draft titles; acceptance, failure, security, test notes):**
| Proposed story | Must specify | Failure behaviour | Security / privacy | Tests |
|---|---|---|---|---|
| E0.1 Sign-in and session specification | Method (Google, emailed link, passkey: **undecided**), session storage, revocation, shared-device protection for a 400-day session, sign-out semantics with an offline queue (#25 TD-15) | Provider outage: user can still read local pending queue, cannot submit; clear message, nothing falsely confirmed | No raw tokens stored; cookie flags; CSRF; enumeration-safe responses; rate limits | Session expiry, revocation, cookie flags, enumeration, 2 devices |
| E0.2 Account lifecycle and deletion | Create, change display name and time zone, delete (#25 TD-10), recover, 6-month inactivity (#41) | Deletion interrupted: resumes; ops after deletion return `ACCOUNT_DELETED` | Deletion of keys, sessions, email records; backups retain data up to 7 or 30 days (Time Travel) and must be disclosed | Synthetic suite already models deletion and restore re-purge |
| E0.3 Age and safeguarding assessment pack (#15 exists) | Evidence and options for D-02, D-03 | n/a | Children's Code, Online Safety Act applicability, Art 6 and 9: **qualified advice needed** | Review, not code |
| E0.4 App shell and accessibility baseline | Mobile-first shell; target WCAG 2.2 AA (a recommendation recorded only on branch PR #23, **not approved**); English only | Offline shell loads; clear offline state | No third-party scripts without approval | Keyboard, screen-reader, contrast, 200% zoom, reduced motion |
| E0.5 Operations: observability, backup/restore, cost alerts, incident process | Events without personal data (#25 TD-17), restore drill with the re-purge step | Quota exhaustion: safe degraded mode, no silent drop | Log redaction tests; no ids or counts in logs | Restore drill on synthetic data (needs a platform: not yet authorised beyond local) |
| E0.6 Abuse and rate limiting | Exact per-account caps in the data layer plus approximate edge limiting (Cloudflare binding is approximate and per location) | Reject with a retryable code; rejection never consumes an op | Multi-account burst alert | Cap boundary, zone hopping |
| E0.7 Privacy notices and data inventory | Inventory per #15 table; notices at sign-up, counting, group join | n/a | Dua and recitation data treated as sensitive | Doc check plus Owner review |
**Blockers:** D-01 sign-in method, D-02 age model, D-03 controller and lawful basis (qualified advice), D-04 production platform, D-05 scheduler and email provider. **Unaffected:** E0.4, E0.7 drafting, E0.5 design.
**Fast-follow candidates (none approved):** passkeys, multi-language. In-app inactivity warnings are **deferred and not an approved fast-follow**; the first-release inactivity warning is by email at five months (#37), and email sending needs a provider that is not yet approved (D-05).

## E1 Counting and Global total (#7), excluding #25
**State:** most-refined epic. Owner-approved semantics are in the #7 and #37 addenda; design in #25 (a design task, now at revision 8, excluded from this work and not yet complete). Readiness of #26 to #35, #40, #41: **not ready**, gated on completion and Owner acceptance of the #25 design task and on a merged PR carrying its documents and decision-log rows.
**Requirements coverage check against the mission list (source in brackets):**
personal counting and tap (#28); manual entry (#28; separate source flag per #25); multiple devices (#27, #30, tested in synthetic suite); offline and idempotency (#27, #30, #25 TD-03/15); corrections before month-end only, compensating entries (#37 addendum, #31); daily and lifetime totals in the account IANA zone (#37, #29); Gregorian month-end aggregation with verification (#37, #34, #25 section 8); account time zone (#37); Global total and wording (#37, #32); reconciliation (#40, #33); retention and deletion (#37, #34); inactivity (#37 addendum, #41).
**Gaps found (candidates for issue refinement text):**
1. **Salawat wording** is not specified anywhere: counter UI copy must be Owner-supplied (D-09).
2. **Public total after corrections (superseded finding F-01).** The revision 7 I8 bound was invalid (also found by the #25 Checker as C-026). The Owner accepted C-024 Option 1: the public figure is a rounded, batched view of the current corrected total and a later batch may decrease it. #25 revision 8 replaces I8 with I8a to I8d and withdraws the monotone-publication design. #32 and #40 must follow; the new invariants still need independent mathematical and test verification.
3. **Cohort threshold versus deletion:** deleting an account removes it from the distinct-contributor cohort in the synthetic model; whether that is intended (it can hide the public total in a small pilot) is a design question for #32 (not decided; synthetic suite documents it as untested).
4. **Display of late attribution** (#25 TD-04): wording needs Owner review (user-facing).
5. **Backups hold deleted data** for 7 or 30 days (Time Travel): add to #34 and the privacy assessment.
6. **Scheduler absence:** until D-05, automatic month fold and inactivity deletion cannot run; OD-C already says deletion must not be automatic without the five-month email.
7. **Hot-row write throughput** is unmeasured (`03-...` section 4); a performance acceptance criterion is missing from #27 and #35.
8. **Test requirement for every E1 story:** the current #25 invariants (I1 to I7 and I8a to I8d) run after every operation in the story's tests; mutation check per AGENTS.md section 4. The synthetic checker in PR #43 was updated to #25 revision 8 / C-024 (head `ef116ca`); it is unreviewed and must be re-reconciled with the accepted design.
**Not re-read this session:** #26 to #36, #38, #41. Their detail refinement is **NOT DONE**; apply the eight points above when each is re-read.
9. **Claimed client time is untrusted.** #25 revision 8 states that the age check bounds only the *claimed* age; an expired-key retry is validated as a new operation (normally `OP_TOO_OLD`), and a deliberate client or one whose clock moved back can obtain a second acceptance within the caps (residual risk; tests OF-06 and OF-10 specified, not implemented). #27, #30, #34 and #41 must repeat the same wording.
**Fast-follow (from approved text):** group notifications (email and in-app together, #37), public groups, custom types, opening balances. In-app **inactivity** warnings are deferred, not an approved fast-follow.

## E2 Groups (#8, #42)
**State:** minimal private invite-only groups approved (addendum); #42 specifies them well (create, invite tokens at least 128 bits stored hashed, join, leave, owner removal, last-owner rule, deletion, abuse safeguards, acceptance criteria). Readiness: **not ready**; blocked by child safeguarding (13 to 17 in member-visible groups), display-name rules and moderation route.
**Additions proposed for #42 (not yet in it):**
- Group **activity log** retention: entries visible to members until month fold, then removed (approved); add the failure case "fold interrupted: log never shows rows that the ledger has deleted".
- **Owner change** and last-owner concurrency test (already in #42) plus "owner deleted account": if the sole owner's account is deleted or inactive-deleted, define the group's fate (**undecided**, D-10; default proposal: group deleted per the group inactivity rule only, otherwise members' oldest member is not auto-promoted).
- **Privacy controls:** member contribution list uses display names; display name change policy (retroactive or not) is undecided (D-11).
- **Abuse:** creation limits `[TBD]` from #12/#14 evidence; invitation link guessing and enumeration tests; report route owner named by the Owner.
- **Contract with E1:** membership validated inside the count-accept transaction (#25 TD-08) and covered by the synthetic suite (`GROUP_MEMBERSHIP_INVALID`, leave and remove).
**Fast-follow:** public groups, notifications (email plus in-app), join approval, WhatsApp share text, moderator roles.

## E3 Recitation library (#9)
**State:** Proposed; **not in the first release** per #17 and the Owner's minimal-groups decision (custom types excluded). Readiness: specification only.
**Content governance workflow (proposal; requires Owner naming the approving authority, D-12):**
1. Supplied text enters as a *draft* with required fields: source reference (book or person), supplier, date, language, and licence or permission to use.
2. Draft is read-only for the platform: the application never edits, normalises, auto-translates or transliterates (hard rule 6). Storage is byte-exact; tests compare a hash of the stored text with the supplied hash.
3. A named human approver (Owner or a named scholar) approves a specific version: approval record holds approver, date, version hash, scope.
4. Publication only of approved versions; each change creates a new version; adopters accept versions explicitly; old versions remain readable for adopters until they accept or the version is withdrawn.
5. Withdrawal and correction: a reporter files a request; approver decides; a withdrawn version is hidden, adopters are told, counts stay scoped to the adopting group.
6. Search and navigation by title and type only; no ranking by popularity.
7. Accessibility: right-to-left rendering, language tags, font and size choices, screen-reader behaviour for Arabic; tested with Owner-supplied sample text only.
**Gaps:** approving authority and evidence standard (D-12); provenance field schema; audio is deferred (default recommendation); Yasin and Khatam need their own specs (Khatam is a structured progress workflow, not a counter).
**Tests (when built):** exact-text round trip, version immutability, no silent update to adopters, takedown propagation, group scoping of counts.
**Never invented here:** no Arabic text, translation or transliteration appears in these reports.

## E4 Dua (#10)
**State:** Proposed; #17 defers all Dua requests; E4 depends on E1, E2, E3 and moderation capacity. Readiness: specification only.
**Proposal (private by default, public is a separate future feature):**
- First possible release: **private requests only**: a request visible to the requester and to people the requester explicitly invites through an existing private group; **no public visibility**. Public requests need their own decision, moderation operation, child-safety assessment and Online Safety Act analysis (D-13).
- Fields: short text with a stated length cap `[TBD]`, visibility (default private), optional suggested type (default Salawat only), no name, contact, health or circumstances fields; guidance text discouraging them (wording needs Owner review).
- Participation without a count is allowed and invisible to the requester (proposal); participation never grants group membership.
- Removal: requester withdraws; retention `[TBD]` (proposal: delete the text 30 days once the request is closed, keep nothing personal); reported items are held for review separately; no deletion of count history.
- Moderation: reporting, a named responder, access logging, urgent-safety route, appeal path: all undecided (D-13).
- Failure behaviour: report-while-withdraw race keeps the evidence snapshot; moderation tooling absent means requests stay disabled.
**Tests (when built):** private request not readable by non-invitees (identifier manipulation), free-text leakage through logs, withdrawn text not in exports, retention job idempotent.
