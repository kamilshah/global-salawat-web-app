# Setting up the small test (G-012)

The test is a closed sign-in page, counter and groups, to measure CPU time on Cloudflare's free plan. Use test numbers only. Signing in stores your name and email address, so list only yourself and people who have agreed.

Menu names in Cloudflare and Google change, so some may differ slightly.

## 1. Cloudflare
1. Create a free account and turn on two-step verification.
2. Under **Storage & Databases → D1**, create a database named `global-salawat-test` and choose the **European Union** jurisdiction. It cannot be changed later.
3. Put its database ID in `wrangler.jsonc`, or send the ID to the Builder. It is not a secret.
4. In the database's **Console**, run the contents of `migrations/0001_initial.sql`, then `migrations/0002_groups.sql`.
5. Under **Workers & Pages**, create a Worker by connecting this GitHub repository:
   - name: `global-salawat-web-app` (must match `wrangler.jsonc`);
   - production branch: `claude/small-test`;
   - build command: `npm run build`;
   - deploy command: `npx wrangler deploy`.
6. Note the address ending in `workers.dev`, shown on the Worker's overview page or under **Settings → Domains & Routes**.

If the build says `Missing script: "build"`, it built `main`. Set the production branch under **Settings → Build**, then push to that branch; retrying the old build will not change its branch.

## 2. Google sign-in
1. In the Google Cloud console, create a project, then set up its consent screen for external users.
2. Create an OAuth client of type **Web application**.
3. Add the authorised redirect address: your Worker address followed by `/api/auth/callback/google`.

## 3. Secrets
In the Worker's **Settings → Variables and Secrets**, add each as a **Secret**. Never put them in the repository or a chat.

| Name | Value |
|---|---|
| `BETTER_AUTH_SECRET` | A random string of at least 32 characters, from a password manager |
| `BETTER_AUTH_URL` | Your Worker address, with no slash at the end |
| `GOOGLE_CLIENT_ID` | From step 2 |
| `GOOGLE_CLIENT_SECRET` | From step 2 |
| `ALLOWED_EMAILS` | Who may sign in, separated by commas |

## 4. Measure
1. Sign in, save several counts and try the WhatsApp button.
2. In the Worker's **Metrics**, read **CPU time**. The free limit is 10 ms a request.
3. Look under errors for requests that exceeded resources. Those matter most.

## Removing it
Delete the Worker and the database. Both belong only to this test.
