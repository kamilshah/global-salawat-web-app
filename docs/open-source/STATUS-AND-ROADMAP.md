# Project status and roadmap

**Status of this document:** a snapshot of 26 December 2026. It describes what exists and what has been proposed. It is **not** a commitment, a delivery date, or an approval. Where it says "Proposed", the Owner has not approved it.

**The application is not approved for production use.** Nothing here claims legal, privacy or security compliance.

## How to read the labels

| Label | Meaning |
|---|---|
| **Approved** | Recorded as a decision in the decision log **on `main`** |
| **Recorded, unmerged** | Written as a decision on a branch that has not been merged. Not in the authoritative log |
| **Proposed** | Suggested in a brief, plan, ADR or issue; awaiting the Owner |
| **Finding** | A technical observation from a review or test; not a decision |
| **Unresolved** | An open question |
| **Built, not approved for production** | Code exists, but only as an experimental closed test |

## What exists today

| Item | Label |
|---|---|
| Engineering Operating Model, Builder and Checker contracts, privacy scan, docs check | On `main`. Its adoption row in the decision log is incomplete (see the audit, F-G1) |
| Closed technical test: Google sign-in, tap counter, groups and invite links, group admin view, correction of mistakes, account deletion, WhatsApp share button | **Built, not approved for production.** Lives on unmerged branches. Approved only as a small test using synthetic data (decision G-012 and G-014, recorded, unmerged) |
| Licence: AGPL-3.0-only | **Recorded, unmerged** (G-010). Not yet in effect on `main` |
| Hosting on Cloudflare, with Better Auth and D1 | **Proposed** (ADR-001), approved only for the small test |

## Decisions: where they stand

| Topic | State |
|---|---|
| Adopt the operating model (G-001) | On `main`, with placeholder fields |
| Separate project; sign-in method; data responsibility; retention; groups; counting rules; minimum age 18; licence; lifetime totals; stack for a small test; group admin visibility; sign-out and deletion; staying signed in; group handover; use of a supplied image (G-002 to G-018) | **Recorded, unmerged** |
| Age model: 13 to 17 with safeguards, under-13 through a parent's account | **Proposed.** It conflicts with the recorded "18 or over" rule, and nothing has superseded it |
| First-release scope | **Unresolved.** A broader plan and a narrower Ramadan 2027 plan both exist as proposals |

## Roadmap (all Proposed)

No date below is a promise. Sequencing, scope and any launch need explicit Owner decisions recorded in the decision log.

1. **Make the repository safe to publish.** Resolve the Owner actions in the [readiness audit](../audit/open-source-readiness.md): asset rights, licence, history, branch protection, Cloudflare separation.
2. **Reconcile decisions.** Merge or supersede the recorded-but-unmerged decisions one at a time; settle the age model and first-release scope.
3. **Evidence for the platform choice.** The ADR-001 follow-up tasks: provider limits, capacity, a synthetic-data proof of concept, count-write integrity, privacy and security, cost and alternatives.
4. **A tightly scoped first release** (proposal for Ramadan 2027): minimal sign-in, personal salawat counting and totals, a global total, reliable and correctable saves, essential privacy and security work. Groups, other recitations, shared library and Dua requests are proposed for later unless the Owner decides otherwise. The proposal itself warns that one engineer is unlikely to finish this safely by the proposed internal target.
5. **Before any real user:** privacy notice, lawful basis and special-category assessment, account deletion and data-subject handling, a data-protection impact assessment decision, retention enforced in code, and the trustees' signed assessments in place of an outside legal review (G-093). None is done.

## Known gaps (Findings)

From issue 2, the architecture review and the independent audit; most are from AI-written or AI-assisted reviews and were reproduced only locally, not on a live deployment:

- No sign-in rate limit in the built prototype.
- Retention in the decision log (entries kept about a month, then aggregated) is not enforced in code.
- A save in flight during account deletion can leave a record for the deleted user.
- Group admins can see more than the recorded visibility rule allows.
- Unsent counts and sessions: the shared-device and account-switch behaviour has not been assessed.
- One authentication CPU measurement was above Cloudflare's free-plan limit; it is a single reading.
- Signing in to the test stores a real name and email address, though the test was approved for synthetic data only.

## What is deliberately out of scope

Donations, chat, public social feeds, leaderboards, messaging automation, and any religious text that the Owner or a named scholar has not approved.
