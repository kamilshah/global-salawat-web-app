# The private test site

The whole app on Cloudflare, so that it can be tried on a phone, **with made-up people and counts only** (#129; Owner decisions T-1 to T-3 on tracker #3). It is not the public app. Nobody signs in as themselves: a made-up Google offers ten made-up people, and everybody who tests can be any of them.

One shared code keeps it private. Whoever has the code can pass it on, so change it when somebody should no longer get in.

## What the Owner sets up, once
About 15 minutes. Never put the code or the key in a chat, an issue or a file.

**What the key of step 3 can do:** read, change and delete **every Worker and every D1 database in the Cloudflare account**, not only the ones of this site. Cloudflare can't limit a key to a Worker that is not there yet, nor to one database. So nothing else may be in the account, and step 1 comes before the key. The key has no right to Pages projects or domains.

1. **Look first,** in two places in Cloudflare. **If anything else is there, make no key, and ask.**
   - **Storage & databases, D1:** the list must be empty.
   - **Workers & Pages:** no Worker may be there. `global-salawat-preview` is a Pages project and may stay, like any other Pages project.
2. Still in **Workers & Pages**: if it asks for a name for your `workers.dev` address, choose one. It is part of the address of the site.
3. In Cloudflare, **My Profile, API Tokens, Create Token, Custom token**, with two permissions and nothing else: **Account, D1, Edit** and **Account, Workers Scripts, Edit**. (Cloudflare is [renaming the second one](https://developers.cloudflare.com/workers/authorization/workers/). If it isn't in the list, take **Workers, Admin**, as the first run has to make a new Worker.) Under **Account Resources** choose this account only. Copy the key.
4. Let a password manager make the code: at least 22 letters and digits, no spaces. Keep it there.
5. In GitHub, **Settings, Environments, New environment**: `test-site`. Under **Deployment branches and tags** choose **Selected branches and tags** and add `main`. Then add three secrets:
   - `CLOUDFLARE_TEST_SITE_API_TOKEN`: the key of step 3
   - `CLOUDFLARE_ACCOUNT_ID`: the same as in the environment `preview`
   - `SITE_CODE`: the code of step 4
6. In GitHub, **Actions, Test site, Run workflow**, with **open**. It looks at the lists of Workers and databases again, and stops if there is any other. It makes two databases in the EU, puts the site online, and checks from outside that nobody gets in without the code.
7. The address is in Cloudflare: **Workers & Pages, salawat-private-test, Visit**. It is not shown in GitHub, as the logs there are public.

**If it stops with "only one of its two databases is there":** the first run ended half way. Has the site never been online? Then nothing is in that database yet: delete it in **Storage & databases, D1** and run the workflow again. If the site has been online before, delete nothing and ask.

**As long as the key exists,** put no other Worker or D1 database into this account. The workflow then stops, but the key could still change them.

## Closing and opening
Run the workflow with **closed**. The screens still open, but nothing is taken or shown, and counts stay on the devices. Run it with **open** to go on. Closing also ends every invitation link to a group, so invite again after opening.

**A new code:** change the secret `SITE_CODE` and run the workflow again. Everybody has to enter the new one.

## Switching private and public groups on or off
The two settings are `PRIVATE_GROUPS` and `PUBLIC_GROUPS`, under `vars` in `src/site/wrangler.jsonc`. Only the value `on` opens a kind; missing or anything else is off. This site has made-up data only and has both `on`. A change takes effect at the next run of the workflow, and everything built later for public groups follows the same switch.

Switching a kind off is **not an emergency stop**. Nobody can then make, join, find or count into a group of that kind, or change its words. Those already in one still see it, with its names and numbers, so that they can leave it or delete it. Invitation links made before work again if the kind is switched on again, unless they were withdrawn or have ended.

## Counting without an account
The setting is `COUNT_WITHOUT_ACCOUNT`, in the same place, and only `on` turns it on ([ADR-003](../adr/ADR-003-counting-without-an-account.md)). It is `off` here until the Owner says otherwise. With `on`, the app shows Home, Count and About to everybody and nobody signs in, so groups and history can't be reached. Nor can what an account had counted on a phone and not yet submitted, signing out, taking back consent or deleting the account: settle these before it is `on` anywhere with real accounts. The server takes numbers from people who are not signed in, and the shared total changes at most once a day, after 5 separate additions, and after counts of 2 different accounts if anybody signed in has counted since. With `off`, nobody can add or take back that way, and what was added stays in the shared total. Its limits are in `ratelimits` in the same file and in `src/local/test-values.mjs`. All of them are test values.

## Going back to an earlier time
D1 can go back to any minute of the last 7 days. People who deleted their account since then would be in the database again, so the site deletes them again, from a second database that is never put back.

1. Write down the shared total that the app shows, and the number of people of the running period. For that one, open **Storage & databases, D1, salawat-private-test-main, Console** in Cloudflare and run `SELECT n FROM period_cohort`.
2. Run the workflow with **restore** and the time, such as `2027-01-31T10:00:00Z`. It closes the site first. It also notes how to undo it, as a "bookmark".
3. Wait for the timer, up to 15 minutes. In Cloudflare, **Workers & Pages, salawat-private-test, Logs**, look for a new line `{"event":"delete-again","outcome":"DONE"}`, later than the restore. **With `STOPPED`, or without a line, don't open the site.** Ask instead.
4. Run the workflow with **open**.
5. The shared total and the number of people (as in 1) are the ones of the earlier time. The total goes on from there with the next batch, within 15 minutes. If the logs then say `"public-total"` with `FAULT`, ask.

Counts that were saved after that time are gone. The devices have already let go of them, as they were saved. That is why this is for the test site only; the public app needs a decision on it first (#33). It also needs a real stop where this page only asks you to look: "open" itself does not check that the deletions were done again.

## If the key may have been seen by somebody
Delete it in Cloudflare first, then make a new one and change the secret.

## Taking everything offline
In Cloudflare, delete the Worker `salawat-private-test`, both databases (`salawat-private-test-main` and `salawat-private-test-journal`) and the key. In GitHub, delete the environment `test-site`. **Do this before the public app gets a database in the same account.**

**Not tried yet:** the steps on this page need the account. They are tried once when the site goes online, and corrected here.
