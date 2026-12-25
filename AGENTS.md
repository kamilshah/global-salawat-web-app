# AGENTS.md

Operating manual for AI coding agents and a summary for humans. Read this file before every task.

**Project:** Global Salawat is a mobile-first web app for individuals and communities to count Salawat together. Its central public measure is the Global Salawat total. People can also create and join groups, use other recitation types, share recitation material, and ask for Dua. Keep the experience simple. See `docs/product/BRIEF.md` and the proposed epic plan in `docs/product/EPICS.md`.

## 1. Read first, in this order
1. This file.
2. The issue being worked on: acceptance criteria, linked decisions and all comments.
3. Applicable decisions in `docs/governance/DECISIONS.md`. Search by issue number and subject; later rows supersede earlier ones.
4. The Builder or Checker contract in `docs/engineering/BUILDER-AND-CHECKER.md`, and the sections of `docs/engineering/OPERATING-MODEL.md` it names.
5. Task documents:

| Task | Read |
|---|---|
| Product features | `docs/product/BRIEF.md` and the relevant epic/issue |
| Architecture or stack changes | `docs/adr/README.md`, relevant ADR and `docs/engineering/OPEN-SOURCE-FIRST.md` |
| Privacy, security or retention | Product brief, applicable decision-log rows and relevant security/privacy documents |

If sources conflict, or a required decision is missing, stop and ask the Owner.

## 2. Hard rules (never break)
1. No real user or customer data in development, tests, fixtures or demonstrations. Synthetic data only.
2. No personal data in code, tests, fixtures, docs, logs, PRs or CI output. `npm run privacy:scan` enforces part of this.
3. No secrets in the repository. Variable names may go in `.env.example`; never include values.
4. Do not invent facts: rates, limits, prices or legal rules need a cited source or must be marked `[TBD]`.
5. Do not deploy from a laptop or to production without the Owner's explicit permission.
6. Do not write, amend or source religious content: Arabic text, Quran, hadith, translations, transliterations or rulings. Use only content supplied and explicitly approved by the Owner or a named scholar, exactly as supplied.
7. Recitation records can reveal religious belief and must be treated as sensitive. Collect the minimum necessary. Never expose an individual's count outside the visibility and consent rules recorded in the decision log. Group administrators' visibility is limited to their own group and the agreed retention window.
8. No accounts for people under 18 under the current recorded product decision. Do not add child profiles or child-specific personal data.
9. IONOS is for domain registration only. Nameservers may be delegated to Cloudflare. Do not use IONOS hosting, WordPress or IONOS databases for this project.
10. Do not add chat, social feeds, leaderboards, donations or WhatsApp messaging automation unless the Owner explicitly changes product scope.

## 3. Commands
Use Node.js 22 or later. The repository currently defines only these checks; do not claim build, lint or type-check commands exist until they are added and approved.

| Purpose | Command |
|---|---|
| Tests | `npm test` |
| Docs check | `npm run docs:check` |
| Privacy scan | `npm run privacy:scan` |
| All current checks | `npm run check` |

## 4. Workflow
- One issue per branch and PR. Use the issue's task identifier in the PR title (currently `T-n short description`). Aim for 400 changed lines or fewer.
- Add or update tests in the same PR. Tests should fail if the change is reverted.
- Keep docs accurate: update the product brief, ADR or decision log in the same PR when behaviour or a decision changes.
- Do not push to `main`, merge, deploy, change DNS/production settings, spend money, or add workflows, schedules, services or runtime dependencies without the relevant Owner approval.
- Do not change CI permissions or the privacy scanner unless the issue explicitly authorises it.
- AI-assisted commits carry `AI-Role: <role>` and `AI-Tool: <tool>` trailers.

## 5. Stop and ask
Stop and ask the Owner, with the exact question and a proposed default, when:
- A decision needed is missing, unresolved or marked Proposed.
- Work adds a dependency, service, paid plan, third-party script, scheduled job or external integration.
- Work touches personal data, religious/special-category data, retention, authentication, sessions, permissions, account recovery, audit or security controls.
- Work changes visibility of a person's identity, recitation, count, group membership or Dua request.
- Work changes religious text, translations, audio or interpretation.
- Work changes age eligibility, child-related behaviour, privacy notices, lawful basis or data-subject rights.
- Work changes architecture, data jurisdiction, hosting, DNS, backups or production operations.

## 6. Working model
This repository references the [Engineering Operating Model](docs/engineering/OPERATING-MODEL.md) and [Builder and Checker contracts](docs/engineering/BUILDER-AND-CHECKER.md). Their status and adoption must be read from the decision log; a Proposed document is not an approval.

- The Owner decides scope, priority, architecture, governance, spend and infrastructure; approves and merges PRs; approves releases.
- A Builder implements only work authorised under the recorded workflow, tests it, updates docs and opens a PR.
- A Checker independent of the Builder reviews the exact commit and reports PASS, FAIL, BLOCKED or NOT TESTED with evidence.
- Do not start implementation because an issue exists or a plan was discussed. The required Owner readiness and work authorisation must both be present.
- Plans covering multiple issues receive an independent Checker review before Owner approval.
- Every PR states its risk tier and includes the evidence block required by the PR template. Unclear risk is T1.
- No AI agent merges, enables auto-merge, deploys, changes production settings or spends money.

## 7. Tracker and governance
- Issue [#3](https://github.com/kamilshah/global-salawat-web-app/issues/3) is the persistent index of decisions and Owner actions. Keep it open. Add one concise line per event with a link to the source.
- The decision log is `docs/governance/DECISIONS.md` and is append-only. A tracker entry is an index, not an approval.
- Any change to roles, authority, lifecycle, review tiers or approval gates requires the Owner's explicit approval and takes effect only when the Owner merges it.
