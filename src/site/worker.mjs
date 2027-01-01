// The private test site as a Cloudflare Worker: only what differs from any other host. Everything else is in site.mjs.
import { d1Database } from '../db/d1.mjs';
import { createSite } from './site.mjs';

/** Only the app's own lines are written, which hold fixed names. Cloudflare's line for each request is off (wrangler.jsonc). */
const log = (entry) => console.log(JSON.stringify(entry));

/** Cloudflare's limiter is a brake and no guarantee, so a fault of it lets the request through, and so does a plan without one. */
async function within(limiter, key) {
  try {
    return (await limiter.limit({ key })).success;
  } catch {
    log({ event: 'limiter', outcome: 'STOPPED' });
    return true;
  }
}

/** The switches for groups (#159): a kind is open only if its setting is exactly "on". */
export const groupKindsOf = (env) => ({ private: env.PRIVATE_GROUPS === 'on', public: env.PUBLIC_GROUPS === 'on' });

/** Who may open the operator's page (#165): the references of accounts, with commas between them, and the second code. Both are secrets; without them nobody can. */
export const operatorOf = (env) => ({ accounts: (env.OPERATORS ?? '').split(',').map((ref) => ref.trim()).filter(Boolean), code: env.OPERATOR_CODE });

const site = (env) => createSite({
  db: d1Database(env.DB),
  journal: d1Database(env.JOURNAL),
  files: (request) => env.ASSETS.fetch(request),
  code: env.SITE_CODE,
  open: env.OPEN === 'yes',
  groupKinds: groupKindsOf(env),
  operator: operatorOf(env),
  limits: {
    account: (id) => within(env.ACCOUNT_LIMIT, id),
    // The address is used here for this moment, and is neither stored nor logged by the app.
    signIn: (request) => within(env.SIGN_IN_LIMIT, request.headers.get('cf-connecting-ip') ?? 'unknown'),
  },
  log,
});

export default {
  fetch: (request, env) => site(env).fetch(request),
  scheduled: (_event, env) => site(env).tick(),
};
