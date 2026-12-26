# Contributing

## Are outside contributions accepted yet?

**Not yet.** The project is not open source until the Owner has chosen and merged a licence, named the copyright holder, and decided the contribution terms (for example a Developer Certificate of Origin sign-off, or a Contributor Licence Agreement). Until those decisions are recorded in the [decision log](docs/governance/DECISIONS.md), please do not send code, assets or translations. You are welcome to read the code, and to report problems privately as described in [SECURITY.md](SECURITY.md). The readiness work is in the [open-source readiness audit](docs/audit/open-source-readiness.md).

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## The rules

The rules are in three places:
1. [Engineering Operating Model](docs/engineering/OPERATING-MODEL.md)
2. `AGENTS.md`: this project's hard rules, stop-and-ask list and tiers
3. [Decision log](docs/governance/DECISIONS.md)

The steps a Builder and a Checker follow are in [one page](docs/engineering/BUILDER-AND-CHECKER.md).

Branches are short-lived and squash-merged into `main` by the Owner. Every PR needs a green `check`, the review its tier requires, and the Owner's merge.

## Rules that apply to every contribution

- **No real user or personal data**, and no secrets, in code, tests, fixtures, documents, issues, PRs or logs. Use synthetic data. `npm run privacy:scan` catches part of this.
- **No religious content changes.** Do not write, alter, translate or transliterate Arabic text, Quran, hadith or rulings. Only text the Owner or a named scholar has approved, exactly as given.
- **No assets without a confirmed licence.** Do not add images, fonts, audio or copied text unless you can show you have the right to distribute them under the project's terms, and say where they came from.
- **A proposal is not a decision.** Documents marked "Proposed" are not approved. Do not present them as final, and do not add rows to the decision log yourself.
- **Say when AI helped.** AI-assisted commits carry `AI-Role` and `AI-Tool` trailers (see `AGENTS.md`). Do not put links to private AI conversations in commits, issues or PRs.
- **Do not deploy, change DNS or Cloudflare settings, or spend money** from a contribution.

## Before you open a pull request

```bash
npm run check
```

Run it and read the result. State in the PR exactly what you ran and what you did not. A green check from GitHub Actions covers only the privacy scan and docs check for docs-only changes; it is not a review.
