// The made-up Google of the private test site: part of the site itself, with made-up people only. It is as strict as Google about what
// the app sends. It keeps nothing: what it must remember is in the code that it gives, sealed. So a code is good more than once in its
// few minutes. The app's own cookie of the attempt is what stops a second use, as with a real one.
import { open, seal } from './seal.mjs';

const CLIENT = { clientId: 'made-up-client', clientSecret: 'made-up-secret' };
const HOW_MANY = 10;
const LASTS = 5 * 60_000;
const PLACE = '/made-up-google';

const encode = (value) => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const challengeOf = async (verifier) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/** origin: the site's own address. secret: seals the codes. Gives what createOpenId needs, and page(query): the body of its page, or null. */
export function createMadeUpGoogle({ origin, secret, clock }) {
  const issuer = `${origin}${PLACE}`;
  const redirectUri = `${origin}/v1/sign-in/return`;

  async function page(query) {
    const right = query.get('client_id') === CLIENT.clientId && query.get('redirect_uri') === redirectUri && query.get('response_type') === 'code'
      && query.get('scope') === 'openid email' && query.get('code_challenge_method') === 'S256' && query.get('code_challenge') && query.get('state') && query.get('nonce');
    if (!right) return null;
    const back = (more) => `/v1/sign-in/return?${new URLSearchParams({ state: query.get('state'), ...more })}`.replaceAll('&', '&amp;');
    const link = async (n) => {
      const code = await seal(secret, 'code', btoa(JSON.stringify({ n, nonce: query.get('nonce'), challenge: query.get('code_challenge'), until: clock() + LASTS })));
      return `<li><a href="${back({ code })}">Made-up person ${n}</a></li>`;
    };
    const people = await Promise.all(Array.from({ length: HOW_MANY }, (_, i) => link(i + 1)));
    return `<h1>Made-up Google</h1><p>Only for this test site. Choose who signs in. Everybody who tests can be any of them.</p><ul>${people.join('')}</ul><p><a href="${back({ error: 'access_denied' })}">Cancel</a></p>`;
  }

  /** Answers the one request that the server makes to it, without a network in between. */
  async function token(address, { body }) {
    const answer = (status, value) => Response.json(value, { status });
    const fields = new URLSearchParams(body);
    if (address !== `${issuer}/token` || fields.get('client_id') !== CLIENT.clientId || fields.get('client_secret') !== CLIENT.clientSecret) return answer(401, { error: 'invalid_client' });
    const text = await open(secret, 'code', fields.get('code'));
    const given = text && JSON.parse(atob(text));
    const now = clock();
    const right = given && now < given.until && given.challenge === await challengeOf(fields.get('code_verifier') ?? '')
      && fields.get('grant_type') === 'authorization_code' && fields.get('redirect_uri') === redirectUri;
    if (!right) return answer(400, { error: 'invalid_grant' });
    const seconds = Math.floor(now / 1000);
    const claims = { iss: issuer, aud: CLIENT.clientId, sub: String(100000000000000000000n + BigInt(given.n)), nonce: given.nonce, iat: seconds, exp: seconds + 3600 };
    // Nobody checks a signature on this way (see openid.mjs), so it says that it is none.
    const idToken = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.${encode('not signed')}`;
    return answer(200, { access_token: 'made-up-access-token', token_type: 'Bearer', expires_in: 3600, id_token: idToken });
  }

  const server = { issuer, authorization_endpoint: `${issuer}/auth`, token_endpoint: `${issuer}/token` };
  return { page, openId: { ...CLIENT, server, redirectUri, fetch: token, onThisComputer: origin.startsWith('http://127.0.0.1:') } };
}
