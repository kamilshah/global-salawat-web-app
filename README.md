# Global Salawat web app

Created from `kamilshah/project-template`. The application code is a small closed test: `docs/operations/TEST-SETUP.md`.

## Finish the setup
1. Replace every `[TBD]` (`grep -rn "\[TBD" .`), mostly in `AGENTS.md`.
2. Run `./scripts/setup-repo.sh OWNER/REPO` once, to create the labels, the tracker issue and branch protection (needs the `gh` CLI). Put the tracker's number in `AGENTS.md` §7.
3. In `docs/governance/DECISIONS.md`, adopt the operating model by merging its first row.
4. Run `npm run check`.

## What is here
| Path | Purpose |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | Instructions for AI agents |
| `docs/engineering/` | Operating model, Builder and Checker contracts, open-source-first |
| `docs/governance/DECISIONS.md` | Append-only decision log |
| `docs/adr/` | Architecture decision records |
| `.github/` | PR and issue templates, CI, Dependabot, branch ruleset |
| `scripts/` | Privacy scan, docs check, CI change detection, repository setup |

The privacy scan's postcode and address patterns are for the UK. Change `scripts/lib/privacy-patterns.mjs` if the project needs something else.
