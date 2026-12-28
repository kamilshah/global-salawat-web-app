# Global Salawat web app

> **Not approved for production use.** This project is in early development. Nothing in this repository is a launched service, and no part of it has been approved for real users or real religious-recitation data. It makes no claim of legal, privacy or security compliance.

## What Global Salawat is

Global Salawat is a planned web app where people count salawat (prayers on the Prophet Muhammad, peace be upon him), with running totals for their group and one shared global total. Later, the plan is to add other recitations and group Quran completion.

That description is the Owner's intent as recorded in the **proposed** [product brief (PR 4, commit `d8b494d`)](https://github.com/kamilshah/global-salawat-web-app/blob/d8b494d/docs/product/BRIEF.md) on a branch. It is **not** an approved specification. See [project status and roadmap](docs/open-source/STATUS-AND-ROADMAP.md) for what is decided, proposed, built and unresolved.

## Where things stand

| Area | State |
|---|---|
| `main` branch | Process guardrails, design documents, synthetic counting tests and a local database migration runner. **No usable app.** |
| Application prototype | Exists on separate, **unmerged** branches as a closed technical test (Google sign-in, a counter, groups, invite links, an admin view, account deletion, a WhatsApp share button). **Experimental.** It was approved only as a small test with synthetic data, not for real users, and that approval (decisions G-012 and G-014) is itself recorded only on unmerged branches |
| Production service | **Does not exist.** No public launch has been approved |
| Licence | **Not yet decided in this repository.** AGPL-3.0 has been proposed on the unmerged branches. Until a `LICENSE` file is merged on `main` the code is **not** open source |
| Outside contributions | **Not yet accepted.** See [CONTRIBUTING.md](CONTRIBUTING.md) |
| CI | A workflow runs the privacy scan and docs check on pull requests. It could not start while the repository was private (an account billing restriction) and has run since it became public. For docs-only changes the unit tests are skipped. Do not read a green check as approval |

The [open-source readiness audit](docs/audit/open-source-readiness.md) records, with evidence, what the Owner needs to fix now that this repository is public, and what was found.

## What currently works

On `main`:

- Documentation guardrails: a docs check for paths and links, and a privacy scan that blocks personal data patterns in the repository.
- Three tests for those guardrails.

The prototype's own test suite passes on its branch when run locally. That is the Builder's local result, not a CI result and not an approval of the prototype.

## What is experimental or incomplete

Everything about the application. In particular, known gaps reported in [issue 2](https://github.com/kamilshah/global-salawat-web-app/issues/2) and the audit include: no sign-in rate limit in the built app; no privacy notice or data export; retention rules recorded in the decision log are not yet enforced in code; and the age, group-visibility and Ramadan 2027 scope questions are unresolved. Do not rely on any of it.

## Run it locally

You need Node.js 22.16 or later (see `.nvmrc`). The screens need three packages (React and Vite), which `npm ci` installs. Some tests open pages in Chrome or Chromium: they use the one on your machine (or `CHROME_BIN`) and are skipped if there is none, except in CI.

```bash
git clone https://github.com/kamilshah/global-salawat-web-app
cd global-salawat-web-app
npm ci --ignore-scripts
npm run check
npm start             # the app so far, at http://127.0.0.1:4173
```

`npm start` runs an early version with test values for every limit. **Sign in with Google** leads to a made-up Google on your own computer, where you choose one of two made-up people; nothing is sent to the real Google. Only your own computer can open it. Use Chrome, Edge or Firefox: Safari may not keep you signed in, because the address has no HTTPS. What you count is kept in the folder `.local/`; delete it to start again. The shared total changes when a batch runs, at the start and each time you press Enter in the terminal, and only once both people have counted. **Use made-up data only.**

The same app can also run as a private test site on Cloudflare, behind a shared code and with made-up people only (issue 129; `src/site/`). **It is not online**, and only the Owner puts it there. `npm run test:d1` tries it, and the server's tests, on Cloudflare's own database engine on your machine. It needs Node.js 22.19 and, once, `npm ci --prefix tools/deploy --ignore-scripts`.

An older test application is not on `main` and is no longer developed. To look at it, check out the branch `claude/small-test` and read its setup guide, [TEST-SETUP.md at commit `d15fcbd`](https://github.com/kamilshah/global-salawat-web-app/blob/d15fcbd/docs/operations/TEST-SETUP.md). It needs your own Cloudflare account and Google sign-in credentials, and signing in stores a real name and email address, so use only your own account. **Use synthetic data only. Do not enter real recitation data.**

## Run the tests

```bash
npm test              # unit tests
npm run docs:check    # paths and links in documents
npm run privacy:scan  # personal-data patterns
npm run check         # all of the above
```

The prototype branch also has `npm run typecheck` and `npm run build`, after `npm ci`.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Today the project is run by its Owner with AI coding agents under the [Engineering Operating Model](docs/engineering/OPERATING-MODEL.md), and outside contributions are not yet being accepted. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

Two project rules apply to everyone:

- No real user data, personal data or secrets in code, tests, fixtures, docs, issues or logs.
- Nobody writes, changes or substitutes religious content (Arabic text, Quran, hadith, translations, transliterations). Only text the Owner or a named scholar has approved, exactly as given.

## Report a security vulnerability

**Do not open a public issue.** Follow [SECURITY.md](SECURITY.md).

## What is in this repository

| Path | Purpose |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | Instructions for AI agents |
| `docs/engineering/` | Operating model, Builder and Checker contracts, open-source-first, [previews of the prototype](docs/engineering/PREVIEWS.md), [the private test site](docs/engineering/TEST-SITE.md) |
| `docs/governance/DECISIONS.md` | Append-only decision log (see its status in the audit) |
| `docs/adr/` | Architecture decision records |
| `docs/audit/` | Open-source readiness audit |
| `docs/open-source/` | Public project status and roadmap |
| `.github/` | PR and issue templates, CI, Dependabot, branch ruleset file |
| `scripts/` | Privacy scan, docs check, CI change detection, repository setup |
| `src/db/` | Migration runner for a local SQLite database |
| `src/submissions/` | Accepting submissions and corrections, and reading own totals and entries |
| `migrations/` | Database tables and rules for counting (local SQLite only so far) |
| `src/client/` | Keeping counts on the device until they are saved |
| `src/signin/` | Signing in with Google, signing up and signing out |
| `src/deletion/` | Deleting an account, step by step |
| `src/total/` | The shared total: its batch and its public route |
| `src/app/` | The screens |
| `src/local/` | The test version on one computer, with a made-up Google |
| `src/site/` | The private test site on Cloudflare: the shared code in front, its made-up Google and its timer. Not online |

The privacy scan's postcode and address patterns are for the UK. Change `scripts/lib/privacy-patterns.mjs` if the project needs something else.
