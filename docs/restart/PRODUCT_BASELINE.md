# Product baseline

**Phase 1 restart baseline, document 2 of 7.** Labels are defined in PROJECT_HISTORY.md. Nothing here is approved unless marked **[Agreed]**, and an **[Agreed]** row that is not on `main` is called out. A **[Direction]** is the Owner's current preference and is not implementation authority; an **[Under reconsideration]** decision is not an established basis; everything marked **[Rec]** is this review's advice.

**Status of the sources, in one place**

| Source | Status |
|---|---|
| G-001 (on `main`) | [Agreed], with `[TBD]` fields still open |
| G-002 to G-013 (unmerged branches only) | [Agreed] as recorded, not yet re-recorded on `main` |
| G-008, G-009 (no child accounts; accounts 18 or over) | [Agreed] on a branch; **[Under reconsideration]** because of the Owner's current direction on age |
| G-014 to G-018 | Questioned by the audit; re-ask individually. G-016 (stay signed in until sign-out) is **[Agreed]** on a branch and the Owner confirmed on 26 December that it stands; not yet re-recorded on `main` |
| Issue 15 identity and age direction | **[Direction]**, 26 December |
| Issue 17 narrow MVP | [Proposed] (a planning recommendation) |
| The brief and epics in PR 4 | [Proposed]; PR 4 has a Checker FAIL |

## 1. Product in one paragraph

**[Proposed]** Global Salawat is a simple, accessible, mobile-first web app where people count salawat, see their own totals, and contribute to one public Global Salawat total. People can count with a group, and later with other recitations. Sources: the proposed brief on branch T-1-product-governance (PR 4, `d8b494d`), issue 17, issue 15, and the Owner's preferences in the Phase 1 brief.

**[Fact]** The earlier product brief (`claude/product-brief`) framed the problem differently: WhatsApp groups add up counts by hand and there is no shared total. The counter-first, global-total-first framing arrived on 25 and 26 December. The restart should use the later framing and keep the WhatsApp insight as a distribution channel, not as the product.

## 2. Preserved preferences

The Phase 1 brief lists these as established. Each is traced below to a source, or marked where the repository has no record.

| # | Preference | Status | Source and note |
|---|---|---|---|
| P1 | Simple, accessible experience | **[Proposed]** as a principle | Brief section 9. No accessibility standard is recorded. **[Rec]** adopt WCAG 2.2 AA as the target (OD-R18) |
| P2 | Salawat is the primary recitation, present for everyone, not removable | **[Proposed]** | Brief section 2 (PR 4) |
| P3 | A distinct public global Salawat counter | **[Proposed]** | Brief section 2. Only Salawat counts toward it. Eligibility and attribution rules are not approved. The prototype had no public endpoint: totals required sign-in (PR 19 section 5.1) |
| P4 | Personal counting; personal daily and lifetime totals | Lifetime total **[Agreed]** (G-011, branch only); daily total **[Proposed]** | Prototype showed a lifetime figure only; "daily" was never built and the day boundary is undefined |
| P5 | Groups and group totals | Groups, one group per count, children counted by a parent: **[Agreed]** G-006 to G-008 (branch only). Public and private groups, approval modes: **[Proposed]** | Issue 17 recommends deferring groups from the first release |
| P6 | Optional purpose or intention | **[Proposed]** | Brief section 2. Private by default. Never built. Free text about intentions may reveal sensitive information; see the privacy review |
| P7 | Offline submissions | **[Proposed]** | Prototype queued counts in browser local storage; no service worker, so the app shell does not load offline |
| P8 | Reliable counting and duplicate prevention | **[Proposed]** as a requirement; prototype used one id per save | Needs the count-integrity design in TECHNICAL_LEARNINGS.md |
| P9 | Corrections to contributions | **[Proposed]** | Prototype allowed removing one's own entry within the retention window, via a soft-delete flag; no audit relation |
| P10 | Multiple recitation types over time | **[Proposed]** | Brief section 3. A type does not feed the global total unless flagged eligible |
| P11 | Surah Yasin and Quran Khatam as fast follows | **[Proposed]** | Khatam is structured progress (parts claimed and completed), not a number. Needs its own spec. Religious text needs Owner or named-scholar approval |

## 3. Reconstructed requirements for the first release

This is the reconstruction **[Rec]** to take into Phase 2. Priority: M must, S should, C could, X not in the first release. No row is approved.

| ID | Requirement | Priority | Basis |
|---|---|---|---|
| R1 | Sign up and sign in with an email address and a user-chosen display name | M | Minimal identity is **[Direction]** (issue 15). Email as the *method* is **[Proposed]**: issue 15 names no method and G-003 (Agreed, branch only) allows Google too (OD-R04) |
| R2 | Age: no date of birth and no documents. **Whether and how age is collected is not decided.** Issue 15 compares an age-band declaration (under 13, 13 to 17, 18 or over) with year of birth, and says not to collect either until the assessment explains why it is necessary and the Owner approves. Until then no age field is built. Any declaration must be described as unverified | M for the decision, not the field | **[Direction]** (issue 15). Declaration is unverified and must be described that way |
| R3 | Tap counter for Salawat; manual number entry | M | [Proposed] brief; issue 17 |
| R4 | Personal daily and lifetime totals | M | [Proposed] brief; G-011 (Agreed, branch only: lifetime) |
| R5 | Public Global Salawat total, readable without signing in. **An aggregate-only read surface**: it returns only the aggregate figure (and optionally when it was last updated). It must never expose personal contribution records, user or account information, display names, per-user or per-group figures, or anything from which an individual's contributions can be derived | M | [Proposed] brief; the privacy constraint is this review's requirement **[Rec]** |
| R6 | Server-authoritative saves with client operation ids; retries never double count | M | [Proposed] brief; issue 17 |
| R7 | Offline: counts queue on the device, show as pending until confirmed, sync later; queue belongs to one user | M | [Proposed] brief; prototype defect |
| R8 | Correct a contribution with a traceable compensating entry | M | [Proposed] brief; issue 17 |
| R9 | Reconciliation for the first release: **personal** totals and the **global** aggregate prove against accepted entries and corrections. No group figure exists in the first release, so none is reconciled | M | Epic E1.7, narrowed here **[Rec]** |
| R9b | Group reconciliation: group totals prove against accepted entries. **Only if** an approved group scope exists; it depends on R14 and is not part of the first release | S, only with R14 | Epic E1.7; depends on an Owner decision on group scope |
| R10 | Delete account. What happens to each category of stored data (personal records, pseudonymised records and linkage keys, anonymised aggregates, replay-prevention records, backups and exports) is specified in TECHNICAL_LEARNINGS.md section 3A. Retained totals are **not** called anonymous unless the design shows they cannot be linked back or singled out | M | G-015 (re-ask; branch only); UK GDPR questions in the security review. Design needs independent review before any build |
| R11 | Privacy notice and just-in-time explanations | M | [Proposed] brief section 5 |
| R12 | Abuse limits: per-save, per-user per-day and rate limits | M | Prototype accepted 50 saves of 100,000 [Fact] |
| R13 | Optional short intention on a count, private by default | S | [Proposed] brief. Defer if schedule is tight, because it adds free text |
| R14 | Groups: create, join by invite, group total, one group per count | S, **deferred by default**: not a dependency of any M requirement | G-006, G-007 (Agreed, branch only). Issue 17 says defer unless indispensable. Needs an approved group scope first |
| R15 | Group admin sees member contributions after the member agrees | S, only with R14 | G-013 (Agreed, branch only) |
| R16 | WhatsApp share of a total as text, no automation | C | ADR-001; brief |
| R17 | Public group discovery, group recitation types, shared library, audio | X | Issue 17 defers |
| R18 | Dua requests | X | Needs moderation; issue 17 defers |
| R19 | Surah Yasin; Quran Khatam | X for the first release; fast follows | Preferences P11 |
| R20 | Chat, comments, feed, leaderboards, donations, reminders by message | X | Brief section 8 |
| R21 | Under-13: no separate account or profile; participation is through a **parent-managed adult account**. The flow must not ask for a child's name or details | M, as copy and flow rules only | G-008 (Agreed, branch only; consistent); issue 15 **[Direction]** |
| R22 | 13 to 17 may have their own accounts, with age-appropriate privacy protections (high privacy defaults, minimal data, no direct messaging, no public profile) | **Gated**: teen registration is **not** enabled until the privacy, legal and child-safety assessment is complete **and** the Owner records an explicit decision superseding G-009. This row is **not** authorisation to enable it | Issue 15 and the Owner review of PR 23 **[Direction]**; issue 17 |
| R22a | Fallback: an **adult-only (18+) pilot** | Retained only as a fallback; needs explicit Owner approval before use. It is not the default | G-009 (under reconsideration); issue 17 |

## 4. Definitions the Owner must settle

**[Unresolved]** Each affects counts, so each must be fixed before build. They are carried into OPEN_DECISIONS.md.

1. **What counts as a Salawat unit.** One tap equals one salawat? Does a manual entry have a cap per entry and per day? (The prototype capped each save at 100,000 and nothing else.)
2. **Day boundary.** The prototype used the server's UTC date. A person in Indonesia or the United States will see a "day" that differs from theirs. Options: device local time recorded with each entry; account time zone; UTC with disclosure.
3. **Global eligibility.** In the first release only personal, member-entered Salawat feeds the global total. Whether admin-entered opening totals (a group feature) would ever count, and whether a deleted account's history remains in aggregates, are open (see TECHNICAL_LEARNINGS.md section 3A). **[Rec]** exclude opening totals from the global figure unless separately approved, because they cannot be checked and may duplicate member entries.
4. **Correction window.** G-005 limits corrections to about a month. Does a correction after aggregation exist at all?
5. **Intention.** Free text or fixed choices? Who can see it? Is it kept after the count?
6. **Name display.** Who sees a display name, and is it ever shown publicly?
7. **Trust model.** **[Proposed]** (default in the older brief) counts are self-reported and there are no rankings. Confirm that the Global total is explicitly "self-reported".

## 5. Product principles carried forward

**[Proposed]** from the brief: make Salawat counting effortless; keep intentions optional; keep group and personal experiences simple; count each eligible contribution once; protect personal and religious information by default; prefer small workflows to speculative configurability; keep costs low but never trade correctness or privacy for small savings.

## 6. Non-goals

Donations, chat, public social feeds, leaderboards, messaging automation, and any religious text the Owner or a named scholar has not approved. The prototype typed no Arabic, translation or transliteration (G-018 limits the image to the Owner's supplied artwork).

## 7. Gaps in the product record

- No user research, no usage evidence and no named target number of users. Every volume in COST_AND_SCALE_ASSESSMENT.md is an assumption.
- No content owner for religious wording (OD-R14).
- No language decision beyond a default of English in the older brief.
- No support, moderation or reporting process.
- The Ramadan 2027 start date is taken from issue 17 (expected evening of 7 February, subject to moon sighting). **[unverified]** by this review.
