# The private test site

The whole app on Cloudflare, so that it can be tried on a phone, **with made-up people and counts only** (#129; Owner decisions T-1 to T-3 on tracker #3). It is not the public app. Nobody signs in as themselves: a made-up Google offers ten made-up people, and everybody who tests can be any of them.

One shared code keeps it private. Whoever has the code can pass it on, so change it when somebody should no longer get in.

## What the Owner sets up, once
About 15 minutes. Never put the code or the key in a chat, an issue or a file.

1. **Look first.** In Cloudflare, open **Storage & databases, D1**. The list must be empty. **If any database is there, stop and ask.** The key of step 3 can read and change every D1 database in the account.
2. In Cloudflare, open **Workers & Pages** once. If it asks for a name for your `workers.dev` address, choose one. It is part of the address of the site.
3. In Cloudflare, **My Profile, API Tokens, Create Token, Custom token**, with two permissions and nothing else: **Account, D1, Edit** and **Account, Workers Scripts, Edit**. Under **Account Resources** choose this account only. Copy the key.
4. Let a password manager make the code: at least 22 letters and digits, no spaces. Keep it there.
5. In GitHub, **Settings, Environments, New environment**: `test-site`. Under **Deployment branches and tags** choose **Selected branches and tags** and add `main`. Then add three secrets:
   - `CLOUDFLARE_TEST_SITE_API_TOKEN`: the key of step 3
   - `CLOUDFLARE_ACCOUNT_ID`: the same as in the environment `preview`
   - `SITE_CODE`: the code of step 4
6. In GitHub, **Actions, Test site, Run workflow**, with **open**. It looks at the list of databases again and stops if there is any other. It makes two databases in the EU, puts the site online, and checks from outside that nobody gets in without the code.
7. The address is in Cloudflare: **Workers & Pages, salawat-private-test, Visit**. It is not shown in GitHub, as the logs there are public.

## Closing and opening
Run the workflow with **closed**. The screens still open, but nothing is taken or shown, and counts stay on the devices. Run it with **open** to go on.

**A new code:** change the secret `SITE_CODE` and run the workflow again. Everybody has to enter the new one.

## Going back to an earlier time
D1 can go back to any minute of the last 7 days. People who deleted their account since then would be in the database again, so the site deletes them again, from a second database that is never put back.

1. Write down the shared total that the app shows.
2. Run the workflow with **restore** and the time, such as `2027-01-31T10:00:00Z`. It closes the site first. It also notes how to undo it, as a "bookmark".
3. Wait for the timer, up to 15 minutes. In Cloudflare, **Workers & Pages, salawat-private-test, Logs**, look for a new line `{"event":"delete-again","outcome":"DONE"}`, later than the restore. **With `STOPPED`, or without a line, don't open the site.** Ask instead.
4. Run the workflow with **open**.
5. The shared total is the one of the earlier time. It goes on from there with the next batch, within 15 minutes. If the logs then say `"public-total"` with `FAULT`, ask.

Counts that were saved after that time are gone. The devices have already let go of them, as they were saved. That is why this is for the test site only; the public app needs a decision on it first (#33).

## If the key may have been seen by somebody
Delete it in Cloudflare first, then make a new one and change the secret.

## Taking everything offline
In Cloudflare, delete the Worker `salawat-private-test`, both databases (`salawat-private-test-main` and `salawat-private-test-journal`) and the key. In GitHub, delete the environment `test-site`. **Do this before the public app gets a database in the same account.**

**Not tried yet:** the steps on this page need the account. They are tried once when the site goes online, and corrected here.
