# Builder and Checker contracts

The one place that says what a Builder and a Checker do on an issue here. Issues, prompts and guides link to it instead of repeating it.

It adds no authority. `AGENTS.md` and the [Engineering Operating Model](OPERATING-MODEL.md) ("the model") hold the rules; if this page differs from them, they apply. If an issue asks for more than this page, do that too. Many issues written before this page carry their own copy of these steps; those copies still apply.

## What to read for each role

| | Builder | Checker |
|---|---|---|
| `AGENTS.md` | All | All |
| The model | §2 to §8, §10 to §12 | §1, §2, §6, §8, §11 |
| `.github/pull_request_template.md` | All | All |

## May I start?

These are four different things. None of them stands in for another.

| | What it means | What it doesn't mean |
|---|---|---|
| **Readiness** | The issue is labelled `ready`: the Owner accepts it as specified, with nothing blocking it (model §5) | That anyone may start |
| **Owner instruction** | The Owner asks you, explicitly, to build one named issue | That an issue without `ready` may start, or that its label changes |
| **Standing authorisation** | A row in the decision log allows a defined kind of work, such as a named epic's `ready` issues (model §4) | Anything outside the row's scope. A comment or tracker line isn't one |
| **One-off exception** | The Owner explicitly lets one issue skip one named step, such as `ready` (model §4) | Any other issue or step. It never changes a label |

You need **readiness, and either an instruction or a standing authorisation**. If something is missing, only a one-off exception lets you start. Record it on the issue **before you start**, and in the PR: source, date and exact scope.

A request to review, investigate, plan or improve an issue isn't an instruction to build it. If you aren't sure which one you have, ask.

## Keep reading light

For Builders and Checkers. It changes how to read, never **what** must be read or checked.

- **One session for one issue or review.** What a session has read tends to be carried into its later steps, so start a new one for a new task. Don't rely on what it remembers: it can be shortened or out of date, so re-open the source and check the repository's current state before acting or reporting.
- **Search the decision log; don't load it whole.**
- **Read long documents by section.** List the headings first (`grep -n '^#' <file>`), then read the sections the task needs.
- **Leave generated files out of diffs,** but read every file a person or a migration depends on.

## Builder

**Before you start**
1. **Check you may start**, as above, against the live issue. Every "Needs first" issue is verified on `main`. Every approval it lists is recorded. No merged PR already does it, and no plan comment or open PR shows someone else on it. If any of these fails, stop and say which.
2. **Read** in the order in `AGENTS.md` §1. Read the issue's comments too: decisions made after its text was written are there.
3. **Post a short plan** on the issue: files, tests, open questions, and any split needed to stay near 400 changed lines a PR. `AGENTS.md` §6 says who changes the labels.

**While you build**

4. **Test first.** Write a test for each criterion, see it fail for the right reason, then make it pass. If that makes no sense for the change, say why.
5. **Stop and ask** in every case in `AGENTS.md` §5, and also if a rule can't be met, two rules disagree, or you need a package, service, or workflow that isn't approved.
6. **Stay in scope.** Follow `AGENTS.md` §2 and §4. Update the docs in the same PR.

**Hand over**

7. Run `npm run check` and the project's own tests (`AGENTS.md` §3), and read the results.
8. Open the PR with the evidence block from the PR template. State the tier and anything not verified.
9. When the PR is out of draft and its required checks are green, post the "Ready for Checker" comment naming the exact head commit (model §5 and §8). A new push needs a new comment.
10. Answer each finding FIXED, DISAGREE or NOT FIXED, with evidence (model §8).
11. After the Owner merges, verify on `main` and close, as `AGENTS.md` §6 sets out.
12. If you stop part-way, post a handover (model §12).

Never merge, enable auto-merge, deploy, or change a database or service that isn't throwaway.

## Checker

1. **Be independent** (model §2). You built none of the change and haven't seen the Builder's conversation or private notes. For T1 the Owner names the Checker. If you can't meet this, say so and stop.
2. **Fix the commit.** Review the exact head named in the latest "Ready for Checker" comment. Confirm yourself that it is still the head and that the required checks are green.
3. **Read** in the order in `AGENTS.md` §1, from the repository and GitHub, not from the PR description. Open the original source of each Owner decision the change relies on.
4. **Report each acceptance criterion** as PASS, FAIL, BLOCKED or NOT TESTED, with evidence. Missing evidence is NOT TESTED, never PASS (model §1).
5. **Test the protections.** For each security rule, remove the protection in a throwaway copy and confirm that a test fails.
   **Judge the test selection** yourself from what the code reaches, not from the file names or the Builder's account.
6. **Look for what the criteria miss:** a broken hard rule (`AGENTS.md` §2), an unapproved package, service or decision, work outside the issue, or a document that no longer matches. Confirm the open-source assessment where one is needed (`docs/engineering/OPEN-SOURCE-FIRST.md`).
7. **Write one report** on the PR in the format in model §8: commit, what you inspected, commands you ran, findings, limits and an overall verdict.
8. **After a new push,** review the changes since your commit. If they touch a T1 area, review everything again (model §6).

A PASS is evidence, not approval. Never waive a criterion, change a label, push to the PR or merge.
