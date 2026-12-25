# Decision log

The single, append-only record of Repository Owner decisions (Engineering Operating Model §3).

- A row is added in a PR. The Owner approves it by merging, or by stating the decision in an attributable Owner–AI conversation, which the row then cites.
- Rows are never rewritten; a later row supersedes an earlier one and names it.
- A decision approves exactly its stated scope. It is not approval to implement, spend, deploy or merge unless the row says so.

| ID | Date | Decision | Scope and conditions | Source |
|---|---|---|---|---|
| G-001 | [TBD] | Adopt the Engineering Operating Model version 1.0 and the overlay in `AGENTS.md` | This repository | [TBD: the PR that adds this row] |
| G-002 | 2026-12-24 | Global Salawat is a separate project, not a Mercy Welfare Trust one | Who is responsible for users' data is still open | Owner, in the Claude Code session of 24 December 2026: "It's a separate project, and sign in with Google or email link" |
| G-003 | 2026-12-24 | Sign-in is by Google or an emailed link | Method only; the provider and any service or cost still need approval | As G-002 |
| G-004 | 2026-12-24 | The Owner is personally responsible for users' data for now | May move to an organisation later, by a new row; users would need to be told | Owner, in the Claude Code session of 24 December 2026: "Me personally for now, but I might create an organisation for it" |
| G-005 | 2026-12-24 | Individual recitation entries are kept for about a month, then aggregated | Group and global totals are not affected. The exact window and level of aggregation are proposed in `docs/product/BRIEF.md` | Owner, in the Claude Code session of 24 December 2026: "I think we should keep personal records for last month then we should aggregate beyond that" |
| G-006 | 2026-12-24 | Anyone can create a group, and a person can belong to several | How one count applies across several groups is still open | Owner, in the Claude Code session of 24 December 2026: "yes to both, but we need to figure out how individual counts are split if you are in multiple groups" |
| G-007 | 2026-12-24 | Each count goes to one group of the person's choosing, or is kept personal | It is counted once in the global total. The app remembers the last group used. Completes G-006 | Owner, in the Claude Code session of 24 December 2026: "A", choosing option A of three put to them |
| G-008 | 2026-12-24 | Children do not have accounts; a parent counts for them | The app holds no data about children. First-name labels on a khatm juz are not decided | Owner, in the Claude Code session of 24 December 2026: "Yes, a parent counts for the children" |
| G-009 | 2026-12-24 | Accounts are for people aged 18 or over | How age is confirmed at sign-up is not decided | Owner, in the Claude Code session of 24 December 2026: "18+ is fine, and go with AGPL-3.0" |
| G-010 | 2026-12-24 | The project is licensed under AGPL-3.0 | Recorded as AGPL-3.0-only. Does not by itself make the repository public | Owner, in the Claude Code session of 24 December 2026: "18+ is fine, and go with AGPL-3.0" |
| G-011 | 2026-12-24 | People can see their own lifetime total | Visible only to that person | Owner, in the Claude Code session of 24 December 2026: "Yes to lifetime totals, and approve the stack for a small test" |
| G-012 | 2026-12-24 | The stack in ADR-001 is approved for a small test | A bare sign-in page and counter, with synthetic data, to measure the free plan CPU limit, including the libraries the ADR names. Not approval for the full build, spending or real users. Deployment setup is still to be agreed | Owner, in the Claude Code session of 24 December 2026: "Yes to lifetime totals, and approve the stack for a small test" |
| G-013 | 2026-12-24 | Group admins can see who has added and how much each gave to their group | Own group only; never personal counts or other groups. Members are told when joining and must agree. Individual figures cover the retention window in G-005 and monthly totals after it | Owner, in the Claude Code session of 24 December 2026: "B", choosing option B of two put to them |
| G-014 | 2026-12-24 | The test is extended with more features before it is deployed | Widens G-012. The Builder chose features already decided: groups, invite links, group totals, the admin view and removing mistakes. Still closed; no real users or spending | Owner, in the Claude Code session of 24 December 2026: "Can you add a few more features before I set up a cloudflare account and Google oauth." |
| G-015 | 2026-12-25 | The test gets sign out and account deletion, and per-request logs are turned off | How deletion treats totals and group admins is the Builder's proposal in `docs/product/BRIEF.md` | Owner, in the Claude Code session of 25 December 2026: "yes", to that question |
