# Open-source readiness audit

**Repository:** `kamilshah/global-salawat-web-app` (private when the evidence was gathered, about 17:20 to 17:55 UTC. **It was made public at about 17:52 UTC the same day**, by the Owner according to the body of PR #19; see the update below)
**Audit date:** 26 December 2026 (UTC)
**Baseline:** default branch `main` at `2a247db63c2774baaf6661b66dc6f12b3bfa3c69`
**Author:** Builder (an AI coding agent). This is the Builder's own work. It is **not** independent verification; the Checker review is requested separately (section 11.4).
**Update after the Checker review (18:00 UTC):** the repository is now **public**. The Builder did not change visibility and only learned of it from the Checker. Everything this report calls an exposure "on a flip" is therefore **live**, and its "before publication" items are now urgent. The text below is otherwise unchanged and still describes the state of the evidence when it was gathered. Corrections found by the Checker are marked **[corrected]**.

**Owner-reported changes after this audit (26 December 2026, evening).** These were reported to the Builder in conversation. The Builder could not see Cloudflare, Google or GitHub app settings, so each is **Owner-reported, not verified**, unless marked otherwise. This section was added in a follow-up PR; the findings below are otherwise the snapshot at audit time.

| Change | Status | Effect on findings |
|---|---|---|
| Trial Cloudflare Worker and its D1 database deleted by the Owner | Owner-reported | F-D1 (production branch), F-D2 (database ID in `wrangler.jsonc`) and F-D3 (real names and emails in the test database) no longer describe a live deployment. The ID and the setup guide remain in public history. Whether the old `workers.dev` address stopped responding was not checked |
| Cloudflare GitHub app access to the repository | **Not confirmed done.** The Owner was told how to remove it | F-C9 and the Cloudflare PR comments (F-S3) stay open until it is removed. The Cloudflare account ID in those comments is still public |
| Google OAuth client and test users | **Not confirmed** | F-D7 stays open until the client is deleted or its secret rotated |
| `salawat.jpg` deleted from `claude/small-test` (`9650351`), `claude/group-admin-fixes` (`fd26ddb`) and `claude/adr-001-review` (`619a48d`), by new commits (verified by the Builder: no file in those trees) | **Verified** (Builder made the commits) | F-A1 is **contained, not resolved**: the file stays in earlier commits, PR refs and any copies already taken, so it is still publicly retrievable. Purging it needs a history rewrite or a fresh repository (OD-1). The earlier commit `d15fcbd` still contains it |
| `claude/small-test` retired without merging; record PR #21 opened and closed unmerged; branch **not** deleted | Verified by the Builder (PR state) | The audit's evidence pointers to `d15fcbd` still resolve. Decision is Owner-directed in conversation, not in the decision log |
| PR #20 (this audit's first version) merged to `main` at `ab9dd80` | Verified | Checker verdict PASS on that head: documents accurate and qualified, not a readiness approval |

Still open after these changes: no ruleset on `main`; private vulnerability reporting, secret scanning and push protection off; `[TBD]` security and conduct contacts; session links in 25 commits and the bodies of PRs #18 and #19; no `LICENSE` on `main`; the image's Canva terms unverified.

**Status:** Evidence and recommendations. It is not an approval to publish, deploy, spend, change DNS or process real-user data. Nothing in it is an Owner decision.

Secret values, full Cloudflare account identifiers, full database identifiers and full Claude session identifiers are deliberately **not** reproduced in this report. They are truncated or described by type.

---

## 1. Executive recommendation

# NOT READY

> **Containment note.** Because the repository is already public, section 13 is now a *containment* list, not a pre-publication list. The first decision is whether it stays public while the exposures below are fixed, or is made private again (which limits further exposure but cannot recall copies). OD-1 below must be read with that in mind: option A ("fresh repository") now means *creating a clean public repository and retiring this one's public visibility*, not "stay private".

**At the time of the evidence the repository was private, and the recommendation was not to make it public as it stands. It has since been made public by the Owner (see the update above); this PR does not change visibility.** Read the rest as: what is exposed now, and what to contain.

What the audit found, in one paragraph: no credential was found anywhere in the Git history or in the GitHub issue, PR and comment text, which is the best news in this report. But the repository is not safe to flip to public, because visibility exposes **every branch and every commit, not just `main`**. Those include an image whose redistribution rights the Owner has not confirmed (F-A1, High), a Claude session link in the commit message of the **only commit on `main`** and 23 others (F-P1), unfixed, publicly-describable security defects in a deployed test (F-D4), a Cloudflare production-branch designation on a Claude-authored branch (F-D1), branch protection that GitHub is not enforcing today (F-C1), and an application with no approved launch decision. Several of these cannot be fixed without rewriting history or creating a fresh repository, which the Builder is not permitted to do and the Owner must decide.

| Question | Answer |
|---|---|
| Any confirmed secret in history, issues, PRs or comments? | **No.** Evidence is a scan, not a guarantee (section 3). |
| Can `main` alone be published safely? | **Not as it stands.** Its single commit carries a session link, it has no `LICENSE`, and it is the unfinished template (section 10). |
| Can the repository be flipped to public as-is? | **No.** See F-A1, F-P1, F-D1, F-D3, F-D4, F-C1. |
| What is the smallest safe route? | Owner decision OD-1 (section 12): publish a **fresh repository** seeded from a reviewed tree, rather than flipping this one. Details in section 13. |
| Would the result be "READY WITH OWNER ACTIONS"? | Yes, once the blocking Owner actions in section 13 are done and the Checker has passed this report. |

### Severity summary

| ID | Severity | Status | Finding | Owner approval needed |
|---|---|---|---|---|
| F-A1 | **High** | Confirmed | `claude/small-test:src/web/public/salawat.jpg` has unconfirmed redistribution rights and is in history on 3 branches | Yes |
| F-P1 | **Medium** (blocks flip-as-is) | Confirmed | Claude session link in 24 commit messages, including the only commit on `main` | Yes |
| F-C1 | **High** | Confirmed | Branch ruleset exists only as a file; GitHub is not enforcing it | Yes |
| F-D1 | **High** | Confirmed (config), Unverified (live state) | Cloudflare production branch is `claude/small-test` | Yes |
| F-D3 | **High** | Confirmed (design), Unverified (who is listed) | Test sign-in stores real names and emails, against the "synthetic data" rule | Yes |
| F-D4 | **Medium** | Confirmed | Unfixed defects in the deployed test are described in public-to-be issues and PRs | Yes |
| F-L1 | **Medium** | Confirmed | No `LICENSE` on `main`; AGPL-3.0 exists only on unmerged branches | Yes |
| F-G1 | **Medium** | Confirmed | Decision log on `main` has one row with `[TBD]` fields; G-002 to G-018 live on unmerged branches | Yes |
| F-C5 | **Medium** | Confirmed, then **[corrected]** | CI could not start while the repository was private (account billing gate). After it became public the `check` job passed (reported by the Checker on `7db15d8` and `2bd715b`; `npm test` is skipped for docs-only changes) | Yes (account) |
| F-C2 | **Medium** | Confirmed | Ruleset targets only the default branch, not the Cloudflare production branch | Yes |
| F-C9 | **Medium** | Confirmed (builds PR branches); fork behaviour **unverified** | Cloudflare Workers Builds app comments on and builds PR branches; with the repository public, fork behaviour now matters | Yes |
| F-S2, F-S3 | Low | Confirmed | Cloudflare D1 and account identifiers in repo and PR comments (not credentials) | Yes |
| F-P2, F-P5 | Low to Medium | Confirmed | Further session links in the bodies of PRs #18 and #19 and in a later commit; private-conversation quotes in the decision log | Yes |

---

## 2. Branch and commit coverage

### 2.1 Baseline (all values read on 26 December 2026)

| Item | Value | How obtained |
|---|---|---|
| Repository | `kamilshah/global-salawat-web-app` | GitHub API |
| Visibility | **private** at 17:23 UTC; **public from about 17:52 UTC** | GitHub API, unauthenticated-style read through the session proxy |
| Default branch | `main` | GitHub API |
| `main` SHA | `2a247db63c2774baaf6661b66dc6f12b3bfa3c69` ("Start from project template") | `git rev-parse` after full clone |
| Clone completeness | Full (`--is-shallow-repository` = `false`), plus `refs/pull/{1,4,18,19}/head` fetched | `git` |
| Commits reachable from `main` | **1** | `git rev-list --count origin/main` |
| Commits in the repository (all refs) | **37** | `git rev-list --all --count` |
| Commits **not** reachable from `main` | **36** | `git rev-list --all --not origin/main` |
| Tags | none | GitHub API and `git tag` |
| Releases | none | GitHub API |
| Issues and PRs | 19 total, **all open**; none closed | GitHub API (`state=all`) |
| Forking allowed | `true` (`allow_forking`) | GitHub API |
| GitHub licence detection | none | GitHub API (`license: null`) |
| Wiki / Pages | off / off | GitHub API |

### 2.2 Branches

| Branch | SHA | Ahead of `main` | Contains | Linked PR |
|---|---|---|---|---|
| `main` | `2a247db` | 0 | Project template: process docs, guardrail scripts, CI, ruleset JSON. No application code, no licence | |
| `T-1-adr-001-expanded-review` | `2a247db` | 0 | Identical to `main`; stale | none |
| `T-1-product-governance` | `d8b494d` | 7 | Completed `AGENTS.md`, proposed product brief and epic plan, epic template | #4 (draft) |
| `claude/product-brief` | `589aec6` | 11 | Early brief, ADR-001, decisions G-002 to G-013, `LICENSE` (AGPL-3.0). Ancestor of `claude/small-test` | none |
| `claude/small-test` | `d15fcbd` | 23 | **Application code**, tests, migrations, `wrangler.jsonc`, `salawat.jpg`, `LICENSE`, `claude/small-test:docs/operations/TEST-SETUP.md`, decisions to G-018. Designated Cloudflare production branch | none |
| `claude/group-admin-fixes` | `5e50a0e` | 24 | `claude/small-test` plus one commit (group handover and deletion) | none |
| `claude/adr-001-review` | `2290d75` | 26 | `claude/group-admin-fixes` plus ADR-001 architecture review | #18 (draft) |
| `origin/docs/independent-audit-2026-12-26` | `2b5bf8f` at audit time (later `7db15d8`, 3 ahead) | 2 | One audit document | #19 (draft) |
| `dependabot/github_actions/actions-321546ba53` | `88ed8a5` | 1 | One-line action pin bump | #1 |

Ancestry was checked with `git merge-base --is-ancestor`: `claude/product-brief` ⊂ `claude/small-test` ⊂ `claude/group-admin-fixes` ⊂ `claude/adr-001-review`.

Where things live:

| Kind of content | Branch(es) |
|---|---|
| Application code | `claude/small-test`, `claude/group-admin-fixes`, `claude/adr-001-review` |
| Governance and product documents | `main` (process docs only), `T-1-product-governance`, `claude/*` |
| Audit material | `origin/docs/independent-audit-2026-12-26` (PR #19); this PR |
| Deployment configuration | `wrangler.jsonc` and `claude/small-test:docs/operations/TEST-SETUP.md` on the three application branches |
| CI | `.github/workflows/ci.yml` on all branches (extended on application branches) |

### 2.3 What becomes public that is not on `main` (snapshot before publication; all of it is now live)

Changing visibility publishes **all 36 commits not reachable from `main`**, all 9 branches, and `refs/pull/*/head` for each PR. Concretely:

- The full application source, tests, migrations and the Cloudflare deployment guide (three branches).
- `salawat.jpg` (F-A1).
- The session link in commit trailers (F-P1). The one on `main` is also in every other branch.
- A hard-coded D1 database identifier in `wrangler.jsonc` (F-S2).
- All 19 issue and PR bodies and comments, including the Cloudflare bot comments (F-S3) and the AI review comments describing unfixed defects (F-D4).
- Forks. With `allow_forking: true`, anyone can fork the full history the moment it is public; deleting a branch afterwards does not recall it.

**Making `main` clean would not make the repository safe**, and `main` is not clean (F-P1).

Not verifiable from here: objects that exist on GitHub but are unreachable from any ref (for example after a force-push or deleted branch). The Builder cannot list them; GitHub support can. `refs/pull/*` refs also persist after a PR branch is deleted, so deleting branches is not by itself a remedy.

---

## 3. Historical secret-scan findings

### 3.1 Method and coverage

| Scan | Command | Scope | Result |
|---|---|---|---|
| Full-history secret scan | `gitleaks git --log-opts="--all" --redact --no-banner .` (Gitleaks 8.28.0, default ruleset) | 37 commits, every branch and every fetched PR ref | **0 findings** |
| Working-tree scan | `gitleaks dir --redact --no-banner .` | `main` tree | **0 findings** |
| Issue, PR and comment text | `gitleaks dir --redact --no-banner` over JSON dumps of all 19 issues and PRs, 11 issue comments, 0 review comments | GitHub-side text | **0 findings** |
| Targeted regex search over every ref | `git grep` for: session URLs, `database_id`, `account_id`, `client_id`, `client_secret`, UUIDs, email addresses, `workers.dev`, `pages.dev`, private key headers, AWS, GitHub and Slack token prefixes, internal-looking URLs | Every branch and PR ref | 90 hits, all reviewed (3.2) |
| Binary and file inventory | `git log --all --name-only`, `git ls-tree -r -l`, magic-byte check | Every path ever tracked | One media file (`salawat.jpg`); no `.env`, dump, backup, key or certificate file ever tracked |
| Arabic or religious text | `git grep -P '[\x{0600}-\x{06FF}]'` plus keyword search for hadith, Quran, surah, yasin | Five representative refs, `src`, `tests`, `migrations` | **0** text files contain Arabic script; no Quran or hadith text in code |

### 3.2 Classification of every hit

| ID | What | Where | Classification | Severity | Action |
|---|---|---|---|---|---|
| F-S1 | `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=`, `BETTER_AUTH_SECRET=` with **no value** | `.env.example`, `claude/small-test:src/worker/auth.ts`, `claude/small-test:docs/operations/TEST-SETUP.md` (app branches) | **False positive** (names only) | None | None |
| F-S1b | `synthetic-secret-for-tests-only-…`, `GOOGLE_CLIENT_ID: 'x'` | `claude/small-test:tests/unit/app.test.mjs` | **False positive** (synthetic test values) | None | None |
| F-S1c | `one@example.com` and similar | tests | **False positive** (reserved domain) | None | None |
| F-S1d | the Owner's GitHub no-reply address (which contains the public numeric user ID), Anthropic's and Dependabot's no-reply addresses | Commit author fields | **Harmless public identifier** (GitHub no-reply form, includes the public numeric user ID) | None | Owner may wish to know the numeric ID is visible |
| F-S2 | Cloudflare **D1 `database_id`** (`8875ffd1-…`) and name `global-salawat-test` | `wrangler.jsonc` on 3 app branches | **Harmless public identifier** per the file's own comment and Cloudflare's model (an identifier, not a credential). It still names real infrastructure. **Confirmed** | Low | Owner: move to per-environment configuration or accept (F-D2). Not a rotation matter |
| F-S3 | Cloudflare **account ID** inside dashboard URLs and a base64 blob (`c0e4…`) | Bot comments on PRs #4, #18, #19. **Not in Git history** | **Harmless public identifier** (not a credential) but account-identifying. **Confirmed** | Low | Owner decision: leave, or hide those bot comments as "off-topic" before publication. Do not delete history. I did not alter them |
| F-S4 | Owner's own Google or Cloudflare credentials | Nowhere | **None found** | | |

### 3.3 Credentials: conclusion

- **Confirmed secret: none.** No rotation or revocation is recommended **on the evidence found**.
- Rotation is nevertheless **cheap hygiene** for `BETTER_AUTH_SECRET` and the Google OAuth client secret if the Owner is unsure they were never typed into a chat, a ticket or a terminal log during setup (the setup guide says never to; the Builder cannot verify what happened in other sessions). That is an Owner call and an account-owner action.
- **Not scanned, not scannable from here** (stated so no one reads "0 findings" as more than it is):
  - GitHub Actions run logs (not retrieved; the jobs never started, so they would hold no step output, but logs of other runs were not examined).
  - Cloudflare build logs, deployed bundle, dashboard variables and secrets.
  - Google Cloud console contents.
  - Unreachable Git objects held by GitHub.
  - Other Claude sessions, local machines and chat transcripts.
- A successful scan is evidence, not a guarantee.

---

## 4. Asset and copyright findings

| Path | Apparent source | Existing attribution or licence | Redistribution rights confirmed? | Action |
|---|---|---|---|---|
| `claude/small-test:src/web/public/salawat.jpg` (JPEG, 1024×1280, 91,820 bytes, SHA-256 `ea29ae5f…96b8b7`; added by commit `8030116`; on `claude/small-test`, `claude/group-admin-fixes`, `claude/adr-001-review`; **not on `main`**) | Supplied by the Owner (decision G-018). Composite artwork: a green-domed mosque illustration, Arabic calligraphy, an English translation line and a textured paper background. Origin of each element is **unverified**. The Owner says the image was created in Canva; which elements are library items, uploads or AI-generated is not known | **None.** Metadata holds only a 2025-12-27 timestamp and a generic editor marker; no author, licence or source | **No.** G-018 itself says "re-use rights for the artwork are not confirmed". **Owner statements (26 Dec, in conversation, not recorded in the decision log):** the image "can be open source", is "royalty free", and was "created in Canva". These are the Owner's statements; the element-level licence terms (library illustration, fonts, any upload) and redistribution rights were **not** verified. Royalty-free use inside a design does not by itself permit redistributing the file or relicensing it under an open licence | **Do not publish.** See F-A1 |
| `LICENSE` (app branches only) | GNU AGPL v3 text | Free Software Foundation text | **Yes, as text.** I compared it with the SPDX `AGPL-3.0-only` reference text: identical after whitespace normalisation | None for the text; see section 8 for the licence decision |
| Fonts, icons, audio, favicon | None tracked | | n/a | None |
| Arabic, Quran, hadith, transliteration text | None in any text file | | n/a | None |
| Dependencies (`package-lock.json`, app branches) | 98 packages installed; the licence tally below covers 173 lockfile entries | SPDX tags tallied below | Not individually reviewed | See below |

### F-A1: `salawat.jpg` (High, confirmed)

- **Evidence:** commit `8030116`; G-018 text; file bytes inspected (visible content: Arabic salawat formula, its English translation, mosque illustration).
- **Why it matters:** providing an image to a project does not grant an open-source redistribution licence. AGPL-3.0 on the code does not license this artwork. Publishing it, or leaving it in public history, may infringe the rights of whoever made the illustration, the calligraphy font or the translation.
- **Religious content:** the image carries Arabic religious text and an English translation. The Builder did not alter it and has **not** verified the Arabic or translation (the project rule is that only text approved by the Owner or a named scholar is used). Who approved the wording is unrecorded (brief open question 4, still `[TBD]`).
- **Recommended action (Owner approval required):**
  0. **Owner statement recorded:** created in Canva, royalty-free, Owner willing to publish. Status: *provenance and redistribution terms unverified*. Until the Canva terms for each element are checked, keep the file out of the public source tree (serve it from private storage at deploy time, or replace it). Note it is **already public** in the history of three branches and in PR #18's ref, so this is containment, not prevention. Whether the app may keep displaying it also depends on the unchecked Canva terms (Canva's Content License Agreement: https://www.canva.com/policies/content-license-agreement/ ; the Builder did not read its full text, and a search summary suggests Pro content is licensed per design and not for standalone distribution).
  1. Establish provenance of each element (illustration, calligraphy or font, translation, background) and record it, or
  2. Replace with an asset whose licence is confirmed, or exclude it from the public tree and serve it from private storage at deploy time, and
  3. Decide how history is handled (section 2.3). The image is in history on three branches and would be public in any flip. A fresh repository avoids this without rewriting anything.
- **Not done by the Builder:** the image is not on `main`, so this PR neither contains nor removes it. Nothing was deleted.

### Dependency licences (suspected-safe, not a legal review)

From `package-lock.json` on `claude/small-test` (`d15fcbd`), by SPDX string: MIT 112; Apache-2.0 21; MPL-2.0 12; LGPL-3.0-or-later 10; "MIT OR Apache-2.0" 7; "Apache-2.0 AND LGPL-3.0-or-later" 3; BSD-3-Clause 2; ISC 2; one each of "Apache-2.0 AND LGPL-3.0-or-later AND MIT", CC0-1.0, BSD-2-Clause, 0BSD.

- Runtime dependencies are `better-auth`, `hono`, `react`, `react-dom` (and their transitive packages); the LGPL and MPL entries are all **development** dependencies (`sharp-libvips-*` platform binaries and `lightningcss-*`, pulled in by Wrangler and Vite) and are not shipped in the built bundle. This is from lockfile metadata, not from inspecting the bundle.
- No GPL-incompatible licence tag was found. Apache-2.0 is generally regarded as compatible with GPL-3.0 and AGPL-3.0 as an inbound licence. That is a common reading, not legal advice.
- `npm audit` (registry advisory database as of 26 December 2026): **0 vulnerabilities**, production and full.
- Not done: no licence-notice bundle generated; no per-package licence text review; transitive tags are only as accurate as package metadata.

### Name and branding

"Global Salawat" and any future logo are not licensed by AGPL (ADR-001 says so). No logo is tracked. Whether to register or restrict the name is an Owner decision (OD-9).

---

## 5. Claude session and private-link findings

| ID | Finding | Where | Sev. | Status | Recommended action | Owner approval |
|---|---|---|---|---|---|---|
| F-P1 | **`Claude-Session: https://claude.ai/code/session_01Uhqs…` trailer on 24 commits at the time of audit (one session ID repeated), including `2a247db`, the only commit on `main`, so it is in every branch.** The Checker found two further, different sessions' links elsewhere: see F-P2 | Git commit messages | Medium; it blocks the flip-as-is route | Confirmed | Do not publish this history. Fresh repository (OD-1) or an Owner-approved history rewrite. I cannot judge whether that link is world-readable and did not open it | **Yes** |
| F-P2 | **[corrected]** Further session links: a different one in the **body of PR #18**, and, per the Checker, another in the **body of PR #19** and in commit `7db15d8` (three distinct session IDs in total: the 24 commits; PR #18's body; and `7db15d8` plus PR #19's body. 25 commits now carry links) | PR #18 and #19 descriptions; a later commit | Medium | Confirmed | Owner edits each body to remove the link (editing, not deleting, the PR). Not done by the Builder | **Yes** |
| F-P3 | Generic `https://claude.ai/code` footer link ("Generated by Claude Code") | Comments on #2 and #19 | Low | Confirmed | None; a public product URL, not a conversation | No |
| F-P4 | `Co-Authored-By: Claude …` (with Anthropic's no-reply address) and `AI-Role` / `AI-Tool` trailers | Commits | Low | Confirmed | Harmless and consistent with the project's AI-disclosure rule. Owner decides whether to keep | No |
| F-P5 | Decision-log rows cite and quote the Owner's words "in the Claude Code session of 24/25 December 2026", and G-002 names an affiliated organisation | `DECISIONS.md` on app branches | Low to Medium | Confirmed | Owner confirms the quotes may be public; the transcript is not in the repo | **Yes** |
| F-P6 | Issue text discloses that AI tools (Claude, and ChatGPT in a "planning role") wrote parts of the plan | Issues #3, #5 and others | None | Confirmed | Leave unchanged; it is accurate disclosure | No |

No private repository links, internal dashboards, personal telephone numbers or addresses, or personal email addresses were found. Cloudflare dashboard links in bot comments are covered in F-S3.

**A note on this PR:** the environment asks Builders to end commits and PR bodies with a `Claude-Session` link. This PR **omits** that link on purpose, because adding another private link is the opposite of what this audit recommends. It keeps the `AI-Role` and `AI-Tool` trailers required by `AGENTS.md`.

---

## 6. GitHub Actions and permissions findings

### 6.1 Workflows reviewed

Two workflows exist: `CI` (`.github/workflows/ci.yml`, file in repo) and `Dependabot Updates` (GitHub-managed, dynamic).

| Check | Result |
|---|---|
| Trigger | `pull_request` and `workflow_dispatch` only. **No `pull_request_target`**, no `workflow_run`, no `issue_comment` trigger |
| Fork PR behaviour | `pull_request` from a fork runs with a read-only token and **no repository secrets**. The workflow references no secrets at all. Suspected safe; the repository-level "approval for outside contributors" setting could not be read (F-C8) |
| Token permissions | `permissions: contents: read` at workflow level (least privilege) |
| Checkout | `persist-credentials: false` |
| Third-party actions | Only `actions/checkout` and `actions/setup-node` (GitHub-owned), **pinned by full commit SHA** with version comments. Dependabot PR #1 keeps the SHA form |
| Timeouts and concurrency | `timeout-minutes: 15`; per-ref concurrency with cancel-in-progress |
| Dependency installation | On `main`: none (no dependencies). On app branches: `npm ci` **with lifecycle scripts enabled**. With no secrets and a read-only token the exposure is small, but see F-C4 |
| Secrets in logs | Could not be checked (Actions logs blocked from this environment) |

### 6.2 Findings

| ID | Finding | Sev. | Status | Action | Owner approval |
|---|---|---|---|---|---|
| **F-C1** | **Branch protection and rulesets are not being enforced.** *(Checker, 18:00 UTC, after the repository became public: rulesets are `[]` and `main` reports "Branch not protected". Private vulnerability reporting, secret scanning, push protection and Dependabot alerts and security updates are all disabled. The access token the Checker used reports admin rights on the repository.)* `.github/rulesets/main.json` is a file; GitHub answered the ruleset and branch-protection API calls with "Upgrade to GitHub Pro or make this repository public to enable this feature". `setup-repo.sh` itself warns of this. So today nothing prevents a direct push to `main` or a force-push by any holder of write access, including AI sessions that carry a write token. ADR-001 states the same limitation. | High | Confirmed | Owner applies the ruleset **now** (the repository is already public). Verify enforcement by reading the ruleset back and attempting a rejected push to a throwaway branch matching it, not by trusting the JSON | **Yes** |
| F-C2 | The ruleset's condition is `~DEFAULT_BRANCH` only. The Cloudflare **production branch** (`claude/small-test`) and any future deploy branch are not covered, so a push there deploys without review | Medium | Confirmed | Add a second ruleset for the production or deploy branch; see 6.4 | Yes |
| F-C3 | The ruleset requires 0 approving reviews, squash-only, linear history, required check `check`, no bypass actors, blocks deletion and force-push. This is sensible for a sole maintainer but is **not** a review policy | Low | Confirmed | See 6.4 | Yes |
| F-C4 | App branches run `npm ci` (lifecycle scripts on) in CI. I installed with `--ignore-scripts` and the tests, type check and build all passed | Low | Confirmed | Consider `npm ci --ignore-scripts` in CI; it is a CI change, so Owner approval | Yes |
| **F-C5** | **[corrected] While the repository was private, no CI run succeeded on a PR; since it became public the `check` job passes (`npm test` is skipped for docs-only changes).** Snapshot before publication: 8 of 8 PR-triggered `CI` runs concluded `failure`. For the latest run (`2b5bf8f`) I read the check-run annotation, which says, verbatim: "The job was not started because recent account payments have failed or your spending limit needs to be increased." The only green run, at that time, was Dependabot's own dynamic job on `main` | Medium | Confirmed | See 6.3. `check` now passes on the public repository, so F-C1's ruleset can be applied. If the repository is made private again, CI may stop and a required check could block merges | Yes (account) |
| F-C6 | Dependabot covers `github-actions` only (monthly). The app branches add npm dependencies; with no npm entry they would receive no version updates | Low | Confirmed | Add an `npm` entry when application code reaches `main`, and enable Dependabot alerts and security updates | Yes |
| F-C7 | No code scanning or secret scanning is configured in the repository files; GitHub's secret scanning and push protection are free on public repositories but are settings | Low | Confirmed (files); **settings now read by the Checker: all disabled** | Enable now | Yes |
| F-C8 | **Repository Actions settings could not be read** (the session proxy refuses `actions/permissions`; GitHub returned 403 for collaborators, rulesets, environments, secrets, webhooks, security alerts: HTTP 403). Not verified: default `GITHUB_TOKEN` permission, whether outside-contributor workflows need approval, allowed actions, secrets or variables defined, webhooks, deploy keys, collaborators | Medium | Unverified | Owner reads these settings (checklist, section 13) | Yes |
| F-C9 | The **Cloudflare Workers Builds** GitHub App (`cloudflare-workers-and-pages[bot]`) is installed and posts a build status comment on each PR, with a "Failed / Not deployed" row for PR heads. Whether it builds, or is permitted to build, code from **fork** PRs, and what variables the build has, is unknown. Builds of PR branches by the app are **confirmed** (PR heads were attempted and failed) | Medium | Confirmed (builds); fork behaviour unverified | Owner checks the Worker's Builds settings: non-production branch builds, fork handling, build variables. Do not change from the repository | Yes |
| F-C10 | Issue and PR templates exist (`bug`, `story`; `epic` on a branch). The PR template demands an operating-model evidence block, which an outside contributor will not understand. There is no `config.yml` routing security reports away from public issues | Low | Confirmed | Add `config.yml` with a security-advisory contact link and a short outside-contributor note after Owner approval | Yes |
| **F-C11** | **[added from the Checker review]** Now that the repository is public, strangers can open issues and comments that AI agents may read, while an agent's token can have admin rights and `main` is unprotected. Prompt-injection through public issue text is a realistic route to an unwanted push or setting change | Medium | Suspected | Limit agent tokens to the minimum (no admin, no direct push to `main`); keep agents to issues the Owner marks `ready` (the operating model already says so); consider GitHub interaction limits while the settings are fixed | Yes |

### 6.3 The CI runner and billing problem (snapshot before publication; after the repository became public the `check` job runs and passes)

What the evidence shows:

- **Confirmed.** The failure is an **account-level billing gate**, not a workflow or code error. The job never started (the latest run lasted 7 seconds), and the annotation names failed payments or the spending limit. I read that annotation on the latest run only; the PR #19 Checker reports the same text for the PR #4 and #19 runs, and I did not read the other runs' annotations. The YAML and scripts were not what failed.
- **Confirmed** (by the 403 text above): the account does not have private-repository rulesets, which is consistent with a Free personal account. The Builder cannot read the plan or billing page, so the actual plan, budget and payment state are **unverified**.
- **Whether publication would fix it: not verified.** GitHub's published pricing says standard GitHub-hosted runners are free for public repositories, which suggests that Actions on a public repository would no longer consume the private-repository allowance or a spending budget. But the message mentions *failed payments*, and an account-wide payment hold might still block job start even for public repositories. The Builder could not test this, did not read the billing page, and will not claim either outcome. **The only reliable evidence is a CI run after the repository becomes public, or a read of the Billing and plans page by the account owner.**
- **Do not** add paid or larger runners, self-hosted runners or paid services to work around this. This PR adds none.
- Recommended order for the Owner: (1) look at Billing and plans for the cause; (2) if it is the spending limit or a failed payment, decide whether to fix it, since that is a spending decision; (3) do not depend on publication to fix it, and do not apply a ruleset requiring `check` until a run has passed (or accept a documented, time-limited Owner bypass).
- *Snapshot before publication.* While CI could not run, every "tests passed" claim in this repository's PRs rests on someone's local run. Section 11 records what I ran myself.

### 6.4 Recommended protection policy

| Control | `main` | Deploy or production branch (when one exists) |
|---|---|---|
| Require pull request | Yes | Yes. Never push directly |
| Required checks | `check` (CI now runs on the public repository) | Same |
| Direct pushes | None | None |
| Force-push and deletion | Blocked | Blocked |
| Linear history, squash-only | Yes (already in the JSON) | Yes |
| Review | Sole maintainer: 0 approvals but PR mandatory and Owner is the only merger. **From the second maintainer: 1 approval plus code-owner review** | Owner only, plus T1 Checker evidence recorded in the PR |
| Bypass actors | None; document any exception in the decision log | None |
| Sensitive paths (`.github/`, `SECURITY.md`, `LICENSE`, `docs/governance/`, `wrangler.jsonc`, `AGENTS.md`) | Code-owner review by the Owner (CODEOWNERS already says `*` → Owner) | Same |
| Who may merge | Owner only; AI agents never merge (already `AGENTS.md` rule) | Same |
| Settings | Outside-contributor workflow approval for **all** outside contributors; default token read-only; allow GitHub-owned and SHA-pinned actions only; secret scanning, push protection, Dependabot alerts and security updates, private vulnerability reporting on | |

The Builder changed **no** account or repository setting.

---

## 7. Cloudflare and deployment exposure findings

Everything below is from repository files, PR bot comments and Owner-supplied descriptions. **No Cloudflare, Google or DNS setting was inspected or changed**, and the live deployment was not opened.

| ID | Finding | Sev. | Status | Recommended action | Owner approval |
|---|---|---|---|---|---|
| **F-D1** | `claude/small-test:docs/operations/TEST-SETUP.md` on the app branches instructs: Worker named `global-salawat-web-app`, **production branch `claude/small-test`**, build `npm run build`, deploy `npx wrangler deploy`. Cloudflare's own PR comments link to `…/global-salawat-web-app/production`. The Checker reports a successful build of `d15fcbd` on 25 December, so a version was probably deployed. **Preserved distinction:** the Owner designated that branch "production" for a limited technical test; this is **not** approval of a public product launch. The word "production" in Cloudflare labels a role, not an approval | High | Confirmed (config); live state **Unverified** | Before publication the Owner inspects, in Cloudflare: project type, production branch, whether auto-deploy is on, deployment history, the `workers.dev` address and whether it is reachable, any custom domain or route, Access policy. Preserve, do not delete (consistent with PR #19's recommendation) | Yes |
| F-D2 | `wrangler.jsonc` hard-codes this account's D1 database ID and name. A public fork cannot use the ID without account credentials, so this is not an access risk, but it ties the public repository to one account's test infrastructure and invites accidental deploys of someone else's fork against it (which would fail) | Low | Confirmed | Replace with per-environment placeholders or an untracked override when the Owner agrees an environment plan | Yes |
| **F-D3** | Sign-in with Google stores **real names and email addresses** in D1. G-012 and `AGENTS.md` rule 1 say synthetic data only. The setup guide itself warns "signing in stores your name and email address, so list only yourself and people who have agreed". Issue #2 states the conflict. Who is listed in `ALLOWED_EMAILS` is unknown to the Builder | High | Confirmed (design); **Unverified** (who is listed) | Owner decides: list only the Owner, or approve a privacy notice and basis for others. The README tells people to use only their own account when running the prototype, and states it stores a real name and email. It makes **no claim** about who is currently listed | Yes |
| **F-D4** | Public issues and PRs describe **unfixed defects** in the deployed test: no sign-in rate limiter in the built app, a save in flight during account deletion can leave a record, group admins see all-time member totals despite G-013's window, individual entries are hidden not deleted (G-005), 100,000-per-save cap with no per-user limit, and a single 23 ms CPU reading against a 10 ms limit | Medium | Confirmed | Fix, or take the test down, or accept disclosure and say so. Do not edit or delete the issues | Yes |
| F-D5 | **[corrected]** I wrongly stated that `GET /api/invites/:code` is unauthenticated. The Checker probed it and got 401 without a session. I had inferred it from reading code and did not test it. Invite codes are also random UUIDs (122 bits) | None | Checker-tested | None | No |
| F-D6 | `preview_urls: false`, per-request logs off, EU D1 jurisdiction, sign-in allow-list with an empty-list-lets-nobody-in default, 400-day sessions (G-016) and the origin check on writes were seen in code. These are design positives; they are **not** a security assessment | Info | Confirmed | None | No |
| F-D7 | Google OAuth: the redirect is the Worker address plus `/api/auth/callback/google`; the consent screen was set up "for external users". Publishing status, test-user list and authorised domains were not seen | Medium | Unverified | Owner checks that the OAuth app is in a Testing state with named test users, or that any move to In production is a decision they intend | Yes |
| F-D8 | Email provider: none configured. G-003 mentions emailed links, but the code has Google sign-in only | Info | Confirmed | None | No |

### Recommended environment separation (a recommendation, not a decision)

| Environment | Purpose | Data | Code source | Cloudflare resources | Google OAuth client | Who can deploy |
|---|---|---|---|---|---|---|
| **Local** | Development and tests | Synthetic only | Any branch | Local D1 via `wrangler dev --local`; untracked `.dev.vars` | Dummy or a throwaway test client | Anyone, on their own machine |
| **Test** | Closed technical tests, G-012 | Synthetic only; no real religious-recitation data | A dedicated `test` branch protected like `main` (not a `claude/*` branch) | Separate Worker name and separate D1 database; no custom domain | A separate OAuth client in Testing state | Owner approval per release |
| **Production (future)** | Public service | Real users, after privacy gates | `main` only, via reviewed and tagged releases | Separate Worker, separate D1 in the chosen jurisdiction, custom domain with DNS under Owner control, its own secrets | Its own client | Owner only, with an explicit decision-log row. Not before the gates in the epic plan (privacy notice, DPIA assessment, deletion, retention) |

Configuration the Owner **must inspect before publication**: the Cloudflare project's production branch and auto-deploy, Workers Builds fork and non-production build settings, `workers.dev` enablement and reachability, D1 contents (any non-synthetic rows), Worker secrets and variables, Google OAuth publishing status and redirect URLs, who is in `ALLOWED_EMAILS`.

---

## 8. Licence recommendation

### 8.1 State of the repository today

| Observation | Evidence |
|---|---|
| `main` has **no licence file**. GitHub detects no licence | `git ls-tree origin/main`; API `license: null` |
| The AGPL-3.0 licence file, `"license": "AGPL-3.0-only"` in `package.json`, and decision G-010 all exist only on unmerged branches | Branch diffs |
| The `LICENSE` text matches the SPDX `AGPL-3.0-only` text | Normalised diff, 0 differences |
| G-010 records "AGPL-3.0-only" and "does not by itself make the repository public". Because it is not in the decision log on `main`, **it is not an approved decision in the authoritative log**, though the Owner is quoted as agreeing | `DECISIONS.md` on `main` has G-001 only |
| No copyright holder line, no SPDX file headers, no contribution policy, no DCO or CLA, no mention in the `main` README | Files |
| Dependencies: no licence conflict seen (section 4) | Lockfile tally |

**Conclusion: AGPL-3.0 is not consistently applied.** It is a proposal on branches. A public repository with no licence is "all rights reserved": it would be viewable but not open source. Do not change the licence without the Owner; this PR adds no licence file.

### 8.2 Comparison

This is a plain-language comparison for decision-making, **not legal advice**.

| | **AGPL-3.0** | **Apache-2.0** | **MIT** |
|---|---|---|---|
| Type | Strong copyleft, with a network clause | Permissive | Permissive |
| **Commercial use** | Allowed, including selling and hosting, but derivatives must remain AGPL | Allowed with no obligation to share | Allowed with no obligation to share |
| **Redistribution** | Must pass on source and the same licence | Keep notices and licence; may relicense derivatives | Keep copyright and licence notice |
| **Modification** | Modified versions must be offered under AGPL with source | Allowed; changes must be marked | Allowed |
| **Network-hosted services** | **Section 13:** anyone running a modified version for users over a network must offer those users the source. Closes the "SaaS loophole" | No such duty; a competitor can host a closed fork | Same as Apache-2.0 |
| **Patents** | Express patent grant from contributors (in v3), with retaliation if you sue | **Explicit patent grant and retaliation clause**, the clearest of the three | No express grant (implied at most, uncertain) |
| **Contributor expectations** | Inbound = outbound is normal; contributors know improvements stay open. Some companies and employers forbid contributing to AGPL | Familiar and corporate-friendly; contributors' patents are licensed | Lowest friction |
| **Compatibility** | Can include MIT, Apache-2.0, BSD code. Cannot be combined into Apache-2.0 or MIT-only projects | Can be included in GPLv3 or AGPLv3 works | Can be included almost anywhere |
| **Fit with Global Salawat's stated aims** | Strong for "nobody should be able to run a closed commercial copy of a community service". Weak if the aim is maximum adoption by organisations that avoid AGPL | Strong for wide reuse with patent clarity | Strong for simplicity and reuse; weakest on protection |

### 8.3 Recommendation

**Keep AGPL-3.0-only (as proposed in G-010)**, **subject to** the Owner confirming it knowingly, because the project is a hosted community service and AGPL's network clause is the only one of the three that stops a closed hosted clone. The cost is lower corporate adoption and some contributors who refuse AGPL.

Whichever licence is chosen, these must be settled and are **not** covered by the licence file (Owner decisions):

1. **Assets and religious content.** A code licence does not license `salawat.jpg`, the name, a logo, or any approved Arabic or translation text. Either exclude them, or give them separate, explicit terms once provenance is known (F-A1). Do not apply the code licence to material the Owner does not own.
2. **Who holds the copyright.** G-004 says the Owner personally for now; an organisation may follow. A copyright notice naming the holder must exist before publication.
3. **AI-assisted code.** A large share of the code and documents was written by AI sessions. The copyright position of AI-generated material varies by jurisdiction and is not settled. Take legal advice before relying on the Owner holding all copyright, and before any dual-licensing plan.
4. **Contribution terms.** Recommend a Developer Certificate of Origin (sign-off) if inbound = outbound is intended. A Contributor Licence Agreement is needed only if the Owner wants to relicense or dual-license later. Decide before accepting any outside contribution.
5. **`-only` or `-or-later`.** G-010 chose `-only`; confirm.
6. **User data is out of scope for the licence.** Publishing code does not publish data, and the licence does not make the service compliant with anything.

The contributing document in this PR says outside contributions are **not yet accepted** until items 2 to 4 are decided.

---

## 9. Public issue and PR findings

All 19 items are open; there are no closed issues or PRs. Comments were read (11 issue-level comments; no review comments or reviews exist). No credentials, personal data, or real-user data was found in any of them. "Edit" below means the Owner edits an existing body or comment; **no item should be deleted or have its history rewritten**.

| # | Title (short) | Finding | Action before publication | Why |
|---|---|---|---|---|
| 1 | Dependabot: `setup-node` 7.1.0 → 7.2.0 | Third-party changelog text with GitHub handles of upstream authors. SHA-pinned bump. CI never ran (billing) | **Leave unchanged.** Merge only after a real CI run | Public upstream information; merge needs evidence |
| 2 | T-1 Review hosting and stack (ADR-001) | Two AI review comments with test results. They disclose unfixed defects (F-D4) and that real names and emails are stored (F-D3). The first comment carries a correction pointer. Links to commits in a private repository | **Leave unchanged** (history stays), but resolve F-D3 and F-D4 first, or accept disclosure | Accurate and useful; the risk is timing, not wording |
| 3 | Master tracker | Persistent index, must never be deleted or rewritten (`AGENTS.md`). References ChatGPT "planning role". Entries accurate to my reading | **Leave unchanged.** Add a line recording this audit and its outcome after Owner review | Governance record |
| 4 | PR T-2: project instructions and epic plan | Draft; brief proposes a broader first release than #17's Ramadan MVP; CI failed to start; Cloudflare bot comment contains the account ID (F-S3); PR evidence quotes a stale SHA per PR #19 | **Leave unchanged; Owner may hide the bot comment.** Do not merge until reconciled (section 10) | Avoid presenting a superseded plan as final |
| 5 | T-2 Complete project instructions (task issue) | Proposed; no unapproved claim | **Leave unchanged** | |
| 6 to 10 | E0 to E4 epics | Marked "Proposed", planning containers, no ready work | **Leave unchanged** | They already say "no implementation is authorised"; keep that wording prominent |
| 11 to 16 | ADR-001a to f evidence tasks | Proposed; scoped to G-012 | **Leave unchanged** | |
| 17 | T-3 Ramadan 2027 MVP | Proposed planning; external Ramadan date cited with a source and caveat; 8 to 12 person-week estimate with a delivery-risk warning | **Leave unchanged.** Keep the caveat; make clear it is a recommendation, not scope | Honest about uncertainty |
| 18 | PR T-1 architecture review | Body contains a **private session link** (F-P2); describes unfixed defects; Cloudflare bot comment (F-S3) | **Edit the body** to remove the link; leave the rest | Private link; everything else is accurate |
| 19 | PR independent audit (#19) | Draft; the Checker reported FAIL on two heads; its docs check was failing at audit time (fixed in a later commit); unresolved items | **Leave unchanged until the Owner decides** to merge, supersede or close it, but **edit its body to remove the session link the Checker found**. Do not delete | It is the Owner's record; this audit supplements it |

Statements to watch across items: none claim legal, privacy or security compliance. Several correctly say "not approved", "Proposed", "not a legal approval". Keep that.

**Transfer:** nothing needs transferring. If OD-1 is a fresh repository, issues are **not** copied automatically; the Owner chooses which to recreate (the tracker, epics, ADR evidence tasks) so that planning history is not lost.

---

## 10. Governance and documentation consistency findings

### 10.1 What is where

| Category | What exists | Where | Status |
|---|---|---|---|
| **1. Owner-approved decisions** | G-001 (adopt operating model) with `[TBD]` date and source | `main` | **Not actually approved on `main`**: fields incomplete (F-G1) |
| | G-002 to G-018 | `claude/small-test` and later branches only | **Recorded on unmerged branches**. Each cites an Owner statement in a session transcript that is not in the repository, so I cannot verify it. They are **not** in the authoritative log |
| **2. Proposed decisions** | Product brief (age model revision, retention detail, public groups, purposes, Dua, shared library); epic plan; ADR-001 (Proposed except G-012); Ramadan MVP | PR #4 branch; issues #6 to #17; PR #18 | Proposed |
| **3. Technical findings** | CPU reading, rate-limit finding, deletion race, count integrity, retention not enforced | Issues #2, PR #18, PR #19 | Findings, some reproduced locally by AI sessions; not independently verified on Cloudflare |
| **4. Unresolved questions** | Age model; sign-in without account; languages; **who approves religious wording**; WhatsApp assumptions; data-protection assessment; hosting cost; Ramadan scope | Briefs and issues | Open |
| **5. Implemented, not approved for production** | Closed test app: Google sign-in, counter, groups, invites, admin view, deletion, WhatsApp share, image | App branches | **Experimental.** G-012 approves a *small synthetic-data test* only |

### 10.2 Reconciliation required

| ID | Conflict | Evidence | Sev. | Recommended action |
|---|---|---|---|---|
| **F-G1** | `main`'s decision log has one row with `[TBD]` fields; `AGENTS.md` on `main` still has `[TBD]` in the project scope, tracker and area table; the README tells the reader to "finish the setup" | Files on `main` | Medium | Do not publish `main` unfinished. Merge the proposal PRs after reconciliation |
| F-G2 | **Age model.** G-009 says 18 and over and G-008 says children have no accounts. The Owner's latest preferred direction (PR #4 brief §5, issue #17) removes the blanket 18+: 13 to 17 may hold accounts subject to a safeguards assessment, and under-13 participation is through a parent's account. The brief states it does not supersede G-009 until recorded | `d8b494d` vs G-008, G-009 | Medium | Owner records one new row superseding G-009, naming it. **I have not merged or chosen between them** |
| F-G3 | **Scope.** The PR #4 brief puts groups, custom types, shared library and Dua in the "core release"; issue #17 recommends deferring all of them for a Ramadan 2027 MVP, with groups only "if genuinely needed"; the prototype implements groups, invites and admin views (G-014) | `d8b494d`, #17, app branches | Medium | Owner decides MVP scope; until then no document should call any of it "the plan" |
| F-G4 | **Retention.** G-005: entries kept about a month then aggregated. The implementation hides old entries but does not aggregate or delete them | PR #19 §5.1, code | Medium | Technical gap against a recorded decision; tracked in issue #14 and #15 |
| F-G5 | **Synthetic data.** G-012 says synthetic data; sign-in stores real names and emails | F-D3 | High | Owner decision |
| F-G6 | **Group admin visibility.** G-013 limits individual figures to the retention window, then monthly totals; the admin endpoint exposes all-time member totals per PR #19 | PR #19 §5.3 | Medium | Align code or decision |
| F-G7 | **Sessions.** G-016 (stay signed in 400 days) was reconfirmed; PR #19 notes shared-device and cross-account risks with the local queue | PR #19 §5.2 | Medium | Assessment before real users |
| F-G8 | `T-1-adr-001-expanded-review` equals `main`; PR #19 has an unresolved Checker FAIL; PR #4's evidence is stale | Branch and PR state | Low | Owner housekeeping; do not delete |
| F-G9 | `ADR-001` was written by a Claude session and reviewed by another instance of the same model. Both say they are not independent | Issue #2 comments | Info | Independent human or separate-model review remains outstanding |

**What this PR does about it:** it states the position in the public README and the new status document, **without** adding any decision to the log, editing `DECISIONS.md`, or touching `AGENTS.md`. Nothing from the unmerged branches is promoted to approved.

---

## 11. Tests and evidence

### 11.1 Commands and results

Environment: Node `v22.24.0`, npm 10.9.9, Linux container, 26 December 2026. "Passed" means I ran it and read the result.

| # | Target (commit) | Command | Result |
|---|---|---|---|
| 1 | `main` (`2a247db`) | `npm run check` (= `npm test` + `npm run docs:check` + `npm run privacy:scan`) | **Passed.** 3 of 3 tests, "Docs check passed.", "Privacy scan passed." |
| 2 | `claude/small-test` (`d15fcbd`) | `npm ci --ignore-scripts` | **Passed.** 98 packages installed |
| 3 | same | `npm run check` (= `tsc --noEmit`, 15 tests, docs check, privacy scan) | **Passed.** 15 of 15 tests; docs and privacy checks passed |
| 4 | same | `npm run build` (Vite) | **Passed.** `dist/` produced |
| 5 | same | `npm audit --omit=dev` and `npm audit` | **Passed.** 0 vulnerabilities |
| 6 | all refs | `gitleaks git --log-opts="--all" --redact` | **Passed.** 0 findings, 37 commits |
| 7 | `main` tree; issue, PR and comment dumps | `gitleaks dir --redact` | **Passed.** 0 findings |
| 8 | all refs | Targeted regex searches (3.1) | Completed; all 90 hits classified (3.2) |
| 9 | this PR's head | `npm run check` | See 11.3 |
| 10 | `claude/group-admin-fixes` (`5e50a0e`), `claude/adr-001-review` (`2290d75`) | Not run | **Not tested** by the Builder |
| 11 | Dependency licence audit | Lockfile SPDX tally only (section 4); no licence-checker tool or legal review | **Partial** |
| 12 | Application behaviour on Cloudflare, live site, Google console, GitHub repository settings (Actions, rulesets, alerts, collaborators, secrets), Cloudflare dashboard, Actions logs | Not reachable from this environment (proxy refusal or HTTP 403) | **Blocked** |
| 13 | GitHub Actions `CI` | Not runnable while private | **Blocked** by the account billing gate at audit time (6.3); the Checker later reports `check` passing once public (tests skipped for docs-only changes). **Not claimed as passed anywhere** |

### 11.2 Reproduce

```bash
git clone https://github.com/kamilshah/global-salawat-web-app && cd global-salawat-web-app
git fetch origin '+refs/pull/*/head:refs/remotes/origin/pr/*'
gitleaks git --log-opts="--all" --redact --no-banner .
git rev-list --all --count; git rev-list --all --not origin/main | wc -l
git checkout origin/main && npm run check
git checkout origin/claude/small-test && npm ci --ignore-scripts && npm run check && npm run build && npm audit
git log --all --format=%B | grep -c 'Claude-Session'
```

### 11.3 This PR

This PR changes only documentation files. The head commit and the result of `npm run check` on that exact head are recorded in the PR description, because a document cannot truthfully contain its own commit hash. It changes no workflow, script, configuration, dependency, Cloudflare setting or application code.

### 11.4 Independent Checker

**Not yet done.** The Builder (this document's author) is not an independent verifier. The PR is a draft until a separate Checker reviews the exact head. The Checker should, at minimum: re-run the gitleaks command above and compare coverage; independently list all refs and commits; confirm the PR diff touches only the files named in its description and no workflow, script or configuration; confirm no credential, token, email or full identifier was introduced; re-verify each licence and asset claim as qualified; re-check this report's counts against the live repository; and look for exposure risks this report missed (for example the GitHub settings the Builder could not read).

---

## 12. Outstanding Owner decisions

| ID | Decision | Why it matters | Builder's default proposal |
|---|---|---|---|
| **OD-1** | **How to publish:** (A) a fresh public repository seeded from a reviewed tree; (B) rewrite this repository's history and remove branches and PR refs; (C) flip this repository as it is | History and branches carry F-A1, F-P1 and more. (B) is destructive and may not remove `refs/pull/*`; (C) is not recommended | **A.** Nothing is rewritten; this repository is made private again as the working record, and a clean one is published |
| OD-2 | `salawat.jpg`: provenance, replace, exclude, or license | F-A1 | Exclude from the public tree until rights are confirmed |
| OD-3 | Licence: confirm AGPL-3.0-only (record G-010 on `main`), copyright holder, `-only` vs `-or-later`, DCO or CLA, separate terms for assets and name | Section 8 | AGPL-3.0-only, DCO, assets excluded |
| OD-4 | Session links: edit PR #18; decide on history (via OD-1) | F-P1, F-P2 | Fresh repository; edit #18 |
| OD-5 | Cloudflare: inspect production branch, auto-deploy, reachability, secrets, fork builds; adopt the environment separation | F-D1, F-D2, F-D7, F-C9 | Create a protected `test` branch and a separate Worker and D1 |
| OD-6 | Real names and emails in the closed test | F-D3 | Owner-only sign-in until a privacy notice is agreed |
| OD-7 | Fix or accept public disclosure of known defects (F-D4) | Publication timing | Fix before publication, or take the test down |
| OD-8 | Apply the ruleset on publication; add the deploy branch; resolve the billing gate | F-C1, F-C2, F-C5 | Apply on day one; bypass only as documented |
| OD-9 | Name and branding rights | Section 4 | Decide before launch; the code is already public |
| OD-10 | Reconcile the decision log: merge G-002 to G-018 individually, record the age-model supersession, decide MVP scope | Section 10 | One row per PR; none via this PR |
| OD-11 | Contact addresses for security reports and conduct enforcement; enable private vulnerability reporting | New documents carry placeholders | Dedicated project address, not a personal one |
| OD-12 | Legal advice on AI-generated code ownership and on UK GDPR special-category handling before any real users | Sections 8.3 and the brief | Obtain advice |
| OD-13 | Whether the Owner's quotes and the affiliated-organisation mention in the decision log may be public (F-P5) | Privacy of the Owner and affiliates | Owner confirms or paraphrases |
| OD-14 | Whether to rotate the Google OAuth secret and `BETTER_AUTH_SECRET` | Hygiene | Rotate if any doubt |

---

## 13. Publication checklist

"Blocks" means: do not flip visibility (or create the public repository) until done. Owner = the Repository Owner or the account holder. Nothing here has been done by the Builder.

### A. Decide (Owner)

- [ ] **Blocks.** OD-1 publication route chosen and recorded in the decision log.
- [ ] **Blocks.** OD-2 image resolved.
- [ ] **Blocks.** OD-3 licence confirmed; copyright holder named.
- [ ] **Blocks.** OD-6 and OD-7 resolved for the closed test.

### B. Content and history

- [ ] **Blocks.** Public tree contains no `salawat.jpg` until rights are confirmed.
- [ ] **Blocks.** Public history contains no `Claude-Session` link (fresh repository, or approved rewrite).
- [ ] Re-run Gitleaks over the exact tree and history that will be published; read the result.
- [ ] Run the privacy scan and `npm run check` on the exact public head.
- [ ] Edit the descriptions of PRs #18 and #19 to remove the session links (if issues and PRs are kept). Commits `7db15d8` and the 24 earlier ones also carry links.
- [ ] Decide whether to hide the Cloudflare bot comments (account ID).
- [ ] Add `LICENSE` and a copyright notice, only after OD-3.

### C. GitHub settings (Owner)

- [ ] **Blocks.** Read the Actions, collaborators, secrets, variables, webhooks and deploy-key settings that the Builder could not (F-C8). Remove stale ones.
- [ ] **Blocks.** At publication, apply the `main` ruleset, read it back, and prove enforcement with a rejected push to a test branch.
- [ ] Add a ruleset for the deploy branch.
- [ ] Set outside-contributor workflow approval to "all"; default `GITHUB_TOKEN` to read-only; restrict allowed actions.
- [ ] Enable private vulnerability reporting, secret scanning, push protection, Dependabot alerts and security updates.
- [ ] Add an `npm` Dependabot entry when application code lands.
- [ ] Review who has write access, including AI-agent tokens, and remove what is not needed.

### D. CI

- [ ] Read Billing and plans; fix or document the cause (a spending decision).
- [ ] After the repository is public (or billing is fixed), confirm one successful `CI` run on a PR. Do not apply a required check that can never pass.
- [ ] Do not add paid or self-hosted runners.

### E. Cloudflare and Google (Owner, no repository change)

- [ ] **Blocks.** Inspect the production branch, auto-deploy, reachability, fork-build settings and secrets (F-D1, F-C9).
- [ ] Confirm the D1 database holds no non-synthetic data beyond what OD-6 allows.
- [ ] Check the Google OAuth consent status and test users.
- [ ] Create the separate test environment before any public contribution flow; point nothing public at the existing one.
- [ ] Do not set a public production branch, DNS, or billing without a decision-log row.

### F. Documents

- [ ] README states the application is not approved for production (done in this PR, Owner to confirm each current-state claim).
- [ ] SECURITY has a real, monitored contact.
- [ ] Code of Conduct has a real enforcement contact.
- [ ] CONTRIBUTING states what is and is not accepted and which licence terms apply.
- [ ] Decision-log reconciliation merged as separate PRs (OD-10).

### G. Checker and sign-off

- [ ] Independent Checker reviews the exact head of this PR (11.4) and reports PASS, FAIL, BLOCKED or NOT TESTED with evidence.
- [ ] Owner reads this report, records the decision (public or not, which route) and merges or closes this PR.
- [ ] Only then does the Owner, personally, change visibility or create the public repository.
