# Decision log

The single, append-only record of Repository Owner decisions (Engineering Operating Model §3).

- A row is added in a PR. The Owner approves it by merging, or by stating the decision in an attributable Owner–AI conversation, which the row then cites.
- Rows are never rewritten; a later row supersedes an earlier one and names it.
- A decision approves exactly its stated scope. It is not approval to implement, spend, deploy or merge unless the row says so.

| ID | Date | Decision | Scope and conditions | Source |
|---|---|---|---|---|
| G-001 | [TBD] | Adopt the Engineering Operating Model version 1.0 and the overlay in `AGENTS.md` | This repository | [TBD: the PR that adds this row] |
| G-002 | 2026-12-27 | Agents may create pull requests and edit PR descriptions without a permission prompt in cloud sessions: `mcp__github__create_pull_request`, `gh pr create` and `gh pr edit` | This repository, via `.claude/settings.json` (T-7, #46, PR #45). Not approved: merging, auto-merge, closing a PR, marking a draft ready for review or changing a PR base (`merge_pull_request`, `update_pull_request`, `gh pr merge`); these keep prompting. Does not change the AGENTS.md rule that the Owner decides and merges. Takes effect only when the Owner merges PR #45. | Owner instruction in the Claude Code session of 2026-12-27 (https://claude.ai/code/session_01KnYg9AYSAKKpdezexKDWve); PR #45 |
| G-003 | 2026-12-27 | Agents may post new issue comments and create or edit issues without a permission prompt in cloud sessions: `mcp__github__add_issue_comment` and `mcp__github__issue_write` | This repository, via `.claude/settings.json` (T-8, #47). `issue_write` is one tool for create and update, so this also allows editing an issue body and closing or reopening an issue without a prompt; AGENTS.md rules still bind (tracker #3 is never closed, replaced or rewritten; issues are closed only after verification on `main`). Not approved: `mcp__github__update_issue_comment` (rewriting an existing comment), `gh api`, merging, closing a PR, marking a draft ready for review, changing a PR base. Builds on G-002; does not change the rule that the Owner decides and merges. Takes effect only when the Owner merges the T-8 PR. | Owner instruction in the Claude Code session of 2026-12-27 (https://claude.ai/code/session_01KnYg9AYSAKKpdezexKDWve); #47 |
