import { betterAuth } from 'better-auth';

export interface Env {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  ALLOWED_EMAILS?: string;
}

/** The test is closed: nobody outside the list gets in, and an empty list lets nobody in. */
export function isAllowed(email: string, list: string | undefined): boolean {
  return (list ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());
}

export function authOptions(env: Env) {
  // Google's tokens are not used after sign-in, so they are not stored.
  const noTokens = async (account: object) => ({ data: { ...account, accessToken: null, refreshToken: null, idToken: null } });
  return {
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    socialProviders: { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } },
    // People stay signed in until they sign out (G-016). Browsers keep a cookie for 400 days at most,
    // so opening the app (at most once a day) starts the 400 days again.
    session: { expiresIn: 400 * 86_400, updateAge: 86_400 },
    // A failed sign-in returns to the app, which explains it, instead of the library's error page.
    onAPIError: { errorURL: `${env.BETTER_AUTH_URL}/` },
    // The library allows 5 minutes to finish at Google; a first sign-in with verification can take longer.
    advanced: { cookies: { state: { attributes: { maxAge: 600 } } } },
    databaseHooks: {
      user: { create: { before: async (user: { email: string }) => (isAllowed(user.email, env.ALLOWED_EMAILS) ? { data: { ...user, image: null } } : false) } },
      account: { create: { before: noTokens }, update: { before: noTokens } },
      session: { create: { before: async (session: object) => ({ data: { ...session, ipAddress: null, userAgent: null } }) } },
    },
  };
}

const instances = new WeakMap<Env, ReturnType<typeof create>>();
const create = (env: Env) => betterAuth(authOptions(env));

/** Built once per Worker instance: building it on every request costs CPU time. */
export function getAuth(env: Env) {
  let auth = instances.get(env);
  if (!auth) instances.set(env, (auth = create(env)));
  return auth;
}
