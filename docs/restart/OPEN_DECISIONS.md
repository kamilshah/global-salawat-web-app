# Open decisions

**Phase 1 restart baseline, document 7 of 7.** Labels are defined in PROJECT_HISTORY.md. Every recommendation here is **[Rec]**. **No decision below is made, and none is marked approved.** IDs use the prefix OD-R so they do not collide with the OD-1 to OD-14 list in the readiness audit (`docs/audit/open-source-readiness.md`).

## 1. Decisions the Owner needs to make

"Needed by" refers to the phases in RECOMMENDED_ROADMAP.md.

### Product and scope

| ID | Question | Options | Recommendation | Needed by | Source |
|---|---|---|---|---|---|
| OD-R01 | Confirm a restart from scratch, and which recorded decisions carry over | Carry G-002 to G-013 as the baseline; re-ask all; start with none | Carry G-002 to G-013, re-record each on `main` as its own row, **except G-008 and G-009, which follow OD-R02**; re-ask G-014 to G-018 (OD-R15) | Phase 2 | PR 21; audit OD-10 |
| OD-R02 | Age model. **Current Owner direction [Direction]**: 13 to 17 may have their own accounts with age-appropriate privacy protections; under-13s take part through a parent-managed adult account, with no child account or profile; teen registration is gated on the privacy, legal and child-safety assessment and an explicit Owner decision. **Recorded decision**: G-008 and G-009 (no child accounts, 18+), on a branch only, now under reconsideration | Record the direction and supersede G-009 (teen registration still gated); keep G-009 as the rule; use an adult-only (18+) pilot as an approved fallback only | Record the direction as the preferred position and record a new row naming G-009 when the Owner decides. Specify the teen journey but do not enable it. An adult-only pilot is a **fallback that needs explicit Owner approval**, not the default. This is not authorisation to enable teen registration | Phase 2 | Issue 15; issue 17; G-009; Owner review of PR 23 |
| OD-R03 | First-release scope | Counter and global total only; plus intention; plus groups; all five epics | Counter, personal totals, global total, corrections, offline. Defer groups and everything else unless named indispensable | Phase 2 | Issue 17; PR 4 |
| OD-R12 | Intention (purpose): free text, fixed choices, or none at first | Defer; fixed list; short private text | Defer to a second slice; if included, private only, short, never shown to anyone else | Phase 2 | Brief; issue 15 |
| OD-R26 | Can someone count without signing in? | No; local only, no sync; yes, anonymous | No for the first release. Public reading of the global total needs no sign-in | Phase 2 | Older brief open question 2 |
| OD-R17 | Languages at launch | English; English plus others | English; plan text for translation | Phase 2 | Older brief |
| OD-R18 | Accessibility standard | WCAG 2.2 AA; lower | WCAG 2.2 AA as the target | Phase 2 | Brief principle |

### Identity, privacy and legal

| ID | Question | Options | Recommendation | Needed by | Source |
|---|---|---|---|---|---|
| OD-R04 | Sign-in method | Email link only; Google only; both | Email as the primary route **[Proposed]**: the Phase 1 brief given to this review is understood to prefer it, but issue 15 names only a "login email or provider subject identifier" and G-003 allows both, so no repository source records a method decision. Decide whether Google is a second route after measuring the email limits (see cost document). Record that this changes G-003 only if Google is dropped | Phase 2, ADR-003 | G-003; issue 15 |
| OD-R05 | Age entry. Issue 15 says not to collect an age band or a year of birth until the assessment explains why it is necessary and the Owner approves | Age-band declaration (under 13, 13 to 17, 18 or over) without birth year; year of birth; none | Compare the two as issue 15 asks. If any age is collected, an unverified declaration, stored only if a need is shown. Nothing is built until the Owner approves | Phase 2 | Issue 15 (including its addendum on age band and year of birth) |
| OD-R06 | Controller and legal route | Owner personally; a new organisation; the Trust | Decide early. If personal, tell users (G-004). Buy a short legal review of L1 to L7 before real users | Phase 2 | G-004; security review |
| OD-R11 | Visibility rules: display name; what group admins see | Names to admins only; nicknames; all-time versus window | Names visible to the person and, if groups ship, group admins only; admin figures follow the retention window | Phase 2, if groups | G-013; PR 19 5.3 |
| OD-R23 | Real data in tests; treatment of anything already stored | Synthetic accounts only; named adult testers with a notice; none | Synthetic only until the privacy gates are met; the Owner checks whether the retired trial held real names and emails and records the outcome | Now | Issue 2; audit F-D3 |

### Counting rules

| ID | Question | Options | Recommendation | Needed by | Source |
|---|---|---|---|---|---|
| OD-R07 | Unit, caps and day boundary | One tap equals one; caps per save and per day; UTC, account zone or device zone | Cap per save and per user per day (values set after the spike); store the device's local date and zone with each entry | ADR-002 | Prototype findings |
| OD-R08 | Retention, aggregation, deletion and anonymisation, across five categories (personal records; pseudonymised records and keys; anonymised aggregates; replay-prevention records; backups, exports and logs) | Keep per-user monthly totals; keep only global aggregates that pass the anonymity checks; coarser or delayed publication; remove a deleted person from aggregates or retain their count | Define each category and its deletion effect first (TECHNICAL_LEARNINGS.md section 3A). Do not call data anonymous until reversal, singling-out and differencing checks pass. Prefer not to create per-user monthly records after the window. **Needs independent review before any implementation** | ADR-002 | G-005 (Agreed, branch only); ADR review item 3; Owner review of PR 23 |
| OD-R09 | Global eligibility and attribution | Count only member-entered Salawat; include admin-entered opening totals | Member-entered only; opening totals shown separately if ever allowed | ADR-002 | Epics E1.5, E1.6 |
| OD-R10 | Correction policy | Window equal to retention; unlimited; support only | Compensating entries within the window; after it, a support route with no ledger edit | ADR-002 | G-005; brief |

### Platform, cost and operations

| ID | Question | Options | Recommendation | Needed by | Source |
|---|---|---|---|---|---|
| OD-R29 | May the synthetic-data ledger spike (500 concurrent saves, replay after purge, deletion during a save, offline queue, reconciliation, sign-in CPU) start? G-012 and G-014 (branch only) covered only a bare sign-in page and counter, and a widening of it | Approve a bounded spike; keep it as design only; wait until Phase 2 decisions | Approve a bounded synthetic-data spike only after OD-R02, OD-R03 and OD-R08 are decided, with no spend and no production, reviewed by a Checker. Until then no spike code is written | Phase 3 | G-012, G-014 (branch only); issues 13, 14 |
| OD-R27 | Session length and sign-in method, independent of cost. **Owner answer, 26 December:** G-016 stands (see PROJECT_HISTORY.md H12). Still open: how G-016 is implemented, shared-device protections (S8) and the sign-in method. | G-016 as recorded (signed in until sign-out; the browser keeps the cookie 400 days at most, renewed when the app is opened); shared-device protections; email only or email plus Google. The shorter and non-renewing lengths (7, 30, 90, 180 days) in the cost document are for information only: choosing one would **contradict G-016 and needs a new decision superseding it** | G-016 stands as the policy. What is open is its implementation and the shared-device protections (S8), then cost. **Do not change or fix the session length solely to make the free email tier work.** Email cost is a consequence to plan for | Phase 2, ADR-003 | G-016; cost document section 4; security review S8 |
| OD-R13 | May a paid plan or paid email be adopted if evidence requires it? | None; Workers Paid; Workers Paid plus email | Pre-authorise Workers Paid ($5 a month) if sign-in CPU needs it, with a spend cap and an alert, **not before the spike shows it is needed**. Decide email separately | Phase 3 | AGENTS.md; cost document |
| OD-R19 | Pilot size and audience | Invite-only, capped; open | Capped invited adults, for example 500, a switch-off. Adult-only is the **fallback scope** under OD-R02 and needs explicit Owner approval before it is used | Phase 3 | Cost document |
| OD-R20 | Recovery targets (RPO and RTO) | Daily export; point-in-time restore; none | Documented daily export to a store the Owner controls and a rehearsed restore | Phase 3 | Issue 15 |
| OD-R16 | Independent review | Human reviewer; a different-model session; same model | A human or different-model review for anything touching sign-in, sessions, deletion and privacy. **Owner answer, 26 December:** a Claude Checker session is acceptable for PR 23 (the answer is scoped to that PR) | Phase 3 | Audit F-G9 |
| OD-R25 | Ramadan option | A limited adult pilot; B read-only page and demo; C defer | A only if named capacity exists by 4 January and the legal route is chosen; otherwise B or C | By 4 Jan | Issue 17 |

### Content, repository and governance

| ID | Question | Options | Recommendation | Needed by | Source |
|---|---|---|---|---|---|
| OD-R14 | Who approves religious wording and Arabic text | Owner; named scholar; none (no text in app) | A named approver before any text is typed. Until then none | Phase 2 | Brief section 8 |
| OD-R15 | G-014 to G-018 | Accept each; re-ask each; discard | Re-ask each in a PR of its own; G-018 depends on the image rights | Phase 2 | Audit section 6 |
| OD-R21 | Repository history, the salawat image, the project name and branding | Keep history; fresh repository; exclude the image until rights are shown | Exclude the image; decide on history now because it holds the image and conversation links; settle name and branding rights before launch | Phase 2 | G-018; audit F-A1, F-P1 |
| OD-R22 | Immediate hygiene actions already in the audit | Do them; defer | Do them in parallel with Phase 2: confirm the Cloudflare GitHub app is removed; delete or rotate the Google OAuth client; apply the repository ruleset; turn on secret scanning, push protection and private vulnerability reporting; replace `[TBD]` contacts with a project address | Now | Audit OD-5, OD-8, OD-11, OD-14; PR 22 |
| OD-R24 | The two older private repositories | Review them for requirements; ignore | Owner decides; if reviewed, summarise only non-sensitive facts into the baseline. This review did not read them | Phase 2 | PROJECT_HISTORY.md |

## 2. Analytical assumptions made in Phase 1

These let the work continue. None is an Owner decision.

1. The restart is a new application. The prototype is evidence only (PR 21).
2. Ramadan 2027 begins on 7 or 8 February 2027, as stated in issue 17.
3. The first release is the narrow scope in issue 17, not PR 4's five epics.
4. Decisions G-002 to G-013 stand as the Owner's recorded decisions on a branch until re-recorded on `main`, except G-008 and G-009, which are under reconsideration because of the age direction. G-014 to G-018 are treated as questioned, following the audit, except G-016, which the Owner confirmed stands on 26 December (not yet re-recorded on `main`).
5. The Owner's 26 December direction in issue 15 (minimal identity; the age model; the age-collection approach is not decided, OD-R05) is the **current preferred direction [Direction]**. It is not approved and gives no implementation authority.
6. Usage figures: 10 per cent daily active (25 per cent in a Ramadan peak), 3 saves and 300 units per active user a day, 5 per cent of users register on the busiest day.
7. Provider limits and prices are as stated in the cost document and unverified.
8. Phase 1 reviewed the public repository only.

## 3. AGENTS.md placeholders: proposed fills for Owner approval

`AGENTS.md` still has `[TBD]` fields, and the rules say any change to those instructions needs the Owner's explicit approval and takes effect only when the Owner merges it. This baseline therefore **does not edit AGENTS.md**. PR 4 proposed fills, but its Checker found that it also weakens existing rules while saying it does not, so it is not a safe vehicle. **Ready-to-paste replacement text for each placeholder is in `docs/restart/AGENTS_PLACEHOLDER_FILLS.md`** (Owner asked for full text on 26 December). It is Proposed and not applied; items that add a hard rule are marked as authority changes. Summary of what each fill is, for a separate, small placeholders-only PR. Only the fills marked as such in that file (items 2, 3 and 4) change no authority, lifecycle, tier or gate; items 1, 5, 6 and 7 need explicit approval (see OD-R28):

| Placeholder | Proposed fill **[Proposed]** | Note |
|---|---|---|
| Project description | A description reconstructed by this review from PRODUCT_BASELINE.md (counter, personal totals, public global total) and an out-of-scope list pending OD-R03 | The Owner should replace it with their own words if they prefer; it is not the Owner's text |
| Tracker issue `[TBD: #n]` | Issue 3 | Issue 3 exists and is open per the Checker on PR 4 |
| Documents table by task | Link each area to the matching document once Phase 2 ADRs exist | Depends on Phase 2 |
| Project-specific hard rule 6 | Candidates for the Owner: see item 6 in the placeholder file (religious text from a named approver; public total aggregate-only; no registration under 18 without a recorded decision; no anonymity claims without the checks) | A new hard rule is an authority change: Owner decides |
| Commands | Add dev, build, type check and lint when an application exists | None exist now |
| Stop-and-ask areas | Candidates: religious content; age and child-safety features; deletion or retention; anything shown on the public total (see item 5 of the placeholder file) | Owner decides; an authority change |

| ID | Question | Recommendation |
|---|---|---|
| OD-R28 | Approve each fill in `docs/restart/AGENTS_PLACEHOLDER_FILLS.md` (items 2, 3 and 4 change no authority; items 1, 5, 6 and 7 need explicit approval: 1 states scope, 5 to 7 are authority changes), or choose another route | A separate placeholders-only PR, reviewed by a Checker, after the Owner approves each fill |

## 4. Facts that need confirming

| Fact | Why it matters |
|---|---|
| Whether the trial Worker, database, GitHub app and OAuth client are really gone | Exposure and any stored personal data |
| Whether any real name or email was stored | Incident assessment (OD-R23) |
| Whether the claimed free-tier limits and prices still hold | Cost conclusions |
| Whether Ramadan 2027 starts on the date used | Calendar |
| Whether the account billing restriction has been lifted. CI has run and passed on the public repository (PRs 18, 19, 20, 22, 23, 24), but `npm test` is skipped for docs-only changes, so no test result comes from CI for those PRs | Review gates |
