# Proposed text for the AGENTS.md placeholders

**Status: [Proposed], for Owner approval. Not applied.** This file supplies ready-to-paste replacement text for each `[TBD]` in `AGENTS.md`. It does not edit `AGENTS.md`: that file's own rules say any change to its instructions needs the Owner's explicit approval and takes effect only when the Owner merges it. Approve, change or reject each item separately (OD-R28). Items 1 to 5 fill in facts and pointers and change no authority, lifecycle, tier or gate. **Items 6 and 7 add rules and so are authority changes** and need a separate, explicit yes.

How to apply after approval: a placeholders-only pull request that edits only the lines below, reviewed by a Checker. Nothing in it may touch sections 6 and 7 of `AGENTS.md`.

## 1. Project description (line 3)

Replace `[TBD: what it does, who it is for, and what is out of scope.]` with:

> Global Salawat is a simple, accessible, mobile-first web app where people count salawat, see their own totals, and add to one public Global Salawat total. The first release is intended for adults, with teen accounts gated on a recorded Owner decision (see `docs/restart/OPEN_DECISIONS.md`). **Out of scope until a separate decision:** groups and group totals, other recitation types, Surah Yasin, Quran Khatam, Dua requests, chat, comments or feeds, leaderboards, donations, messaging automation, and any religious text not approved by the Owner or a named approver.

Basis: `docs/restart/PRODUCT_BASELINE.md` sections 1, 3 and 6. The "intended for adults" wording is the fallback scope and must be approved by the Owner (OD-R02); delete the sentence if the Owner prefers not to state it yet.

## 2. Tracker (section 7, first bullet)

Replace `Issue [TBD: #n]` with `Issue #3`. Issue 3 exists and is open (confirmed by Checker reviews of PR 4 and PR 23).

## 3. Documents for the task (section 1 table)

Replace the `[TBD: area]` row with these rows. They point at the Phase 1 baseline, which is itself [Proposed] until the Owner accepts it:

| Task | Read |
|---|---|
| Product scope and requirements | `docs/restart/PRODUCT_BASELINE.md`, `docs/restart/OPEN_DECISIONS.md` |
| Privacy, security, age and child safety | `docs/restart/SECURITY_AND_PRIVACY_REVIEW.md`, `docs/audit/open-source-readiness.md` |
| Counting, deletion, offline and sign-in design | `docs/restart/TECHNICAL_LEARNINGS.md` |
| Hosting, limits and cost | `docs/restart/COST_AND_SCALE_ASSESSMENT.md`, `docs/adr/README.md` |

## 4. Commands (section 3 table)

Replace the `[TBD: dev server, build, lint, type check]` row with:

| Dev server, build, lint, type check | None yet: no application exists. Add each command when the first application task is approved, and run it in CI only after the Owner approves the workflow change |

## 5. Stop and ask (section 5, project-specific bullet)

Replace `[TBD: project-specific areas.]` with:

- The task touches religious content, age or child-safety behaviour, account deletion or retention, or anything shown on the public total.

This adds topics to the stop-and-ask list and so tightens it; it is listed here because it edits an instruction.

## 6. Hard rule 6: **authority change, needs explicit approval**

Replace `[TBD: project rules, for example tenant isolation, religious or legal text, payments.]` with the rules the Owner approves from:

6a. **Religious text:** do not type, translate, transliterate, reorder or alter any religious text or recitation wording. It enters the project only from an approver the Owner names, with the source recorded (OD-R14).
6b. **Public total:** the public global total is an aggregate-only read surface. It never returns personal contribution records, account information, display names or per-person or per-group figures.
6c. **Age gating:** do not enable registration for anyone under 18 until the Owner has recorded a decision that supersedes G-009 and the child-safety assessment is complete.
6d. **No anonymity claims:** do not describe stored data as anonymous unless the design shows it cannot be linked back, reversed or used to single out a person (`docs/restart/TECHNICAL_LEARNINGS.md` section 3A).

Basis: Owner review of PR 23; `docs/restart/SECURITY_AND_PRIVACY_REVIEW.md` sections 1 and 3. Rule 6c reflects the Owner's current direction that teen registration is gated; the Owner may phrase it differently.

## 7. Header line (line 3 of the file's introduction): **authority change**

The introduction says "Replace every `[TBD]` before the first task." Once items 1 to 6 are applied or rejected, the sentence can be deleted. Do not delete it while any `[TBD]` remains.

## What this proposal does not do

It does not change the roles, lifecycle, risk tiers, approval gates or merge rules in sections 6 and 7 of `AGENTS.md`. PR 4 also proposed edits there, and its Checker found they weaken existing rules; none are carried here.
