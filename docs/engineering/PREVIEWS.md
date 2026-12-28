# Previews of the prototype

Each proposed change of the clickable prototype gets its own link on Cloudflare Pages, and `main` has a steady one (Owner decision S-4, tracker #3; plan in #113). This is the prototype in `design/prototype` with made-up data. It is not the app that saves counts, and not production.

| What | Address |
|---|---|
| Pull request 12, if it changes the prototype | `https://pr-12.global-salawat-preview.pages.dev`, posted on the pull request |
| `main` | `https://prototype.global-salawat-preview.pages.dev` |

If the name is taken on `pages.dev`, Cloudflare adds a few letters to it. The link in the comment is always the right one.

**Anyone with a link can open it.** Cloudflare asks search engines not to list previews.

## How it works
`.github/workflows/preview.yml` starts when CI has passed for a pull request, when the prototype changes on `main`, or by hand on `main`. The work is done by `scripts/preview-site.mjs`:
1. **Which commit.** GitHub is asked which pull request the run belongs to. None from a fork or Dependabot, none that leaves the prototype alone, and only the newest commit.
2. **The check.** The files of the pull request are data: nothing of it is installed, built or run. Only a few plain `.html`, `.css`, `.js` and `.jpg` files go online. **A new or changed Salawat image is refused** until the Owner has merged it, so such a pull request gets no link.
3. **The page policy.** The copy gets a policy from `main`: its scripts can't send anything to another address. **It does not stop a script from opening another page,** with something typed in the address. So look at a change of the scripts before sharing its link widely.
4. **The upload,** with `wrangler` in `tools/deploy/`, one exact version and apart from the app. Nothing updates it by itself.

## What the Owner sets up, once
Before the workflow is merged or after it, in any order:
1. A free Cloudflare account for this project alone. The key below appears to work for every Pages site of its account.
2. In Cloudflare, an API token with **Account, Cloudflare Pages, Edit** and nothing else, for that account only.
3. In GitHub, **Settings, Environments**: an environment `preview` that only the branch `main` may use, with the secrets `CLOUDFLARE_PREVIEW_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Never put the token in a file, an issue or a chat.

Then:

4. In GitHub, **Settings, Rules, Rulesets**: a branch rule for `main` with **Restrict deletions**, **Require a pull request before merging** (0 approvals, all merge methods left on) and **Block force pushes**. Without it, whoever can push to `main` can use the key. Don't import `.github/rulesets/main.json` as it is: it also allows only squash merges.
5. Last, **Settings, Secrets and variables, Actions, Variables**: `PREVIEW_ENABLED` with the value `true`. Then start **Preview** once by hand under **Actions**, for the steady link.

## Switching it off
Delete the variable `PREVIEW_ENABLED`, or give it another value. Links that are online stay online.

If the token may have been seen by somebody, delete it in Cloudflare first.

## Taking something offline
Closing a pull request does not remove its link. Each upload also has a lasting address of its own, so all of them have to go. In Cloudflare, under **Workers & Pages**, `global-salawat-preview`, **Deployments**, delete every deployment of the branch `pr-12`. The dashboard may refuse the newest one. Then, on a computer with Node.js:

`npx wrangler@4.177.0 pages deployment delete <deployment id> --project-name=global-salawat-preview --force`

To take everything offline, delete the project.

**Not tried yet:** the steps on this page need the account. They are tried once with a test pull request before #113 is closed.
