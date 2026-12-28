// A made-up Google, so that signing in can be tried and tested on one computer (#112). It follows the parts of OpenID Connect
// that the app uses, with made-up people, and is as strict as Google about them. The app and the server never import this file.
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';

const HERE = '127.0.0.1';
export const CLIENT = { clientId: 'made-up-client', clientSecret: 'made-up-secret' };
export const PEOPLE = [
  { name: 'Made-up person 1', sub: '100000000000000000001', email: 'person-1@example.com' },
  { name: 'Made-up person 2', sub: '100000000000000000002', email: 'person-2@example.com' },
];

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function idToken(claims) {
  const text = `${encode({ alg: 'RS256', kid: 'made-up', typ: 'JWT' })}.${encode(claims)}`;
  return `${text}.${sign('sha256', Buffer.from(text), privateKey).toString('base64url')}`;
}

/**
 * wrong: only for tests, how it answers wrongly. claims(claims) changes the ID token, token(response) answers in place of a token.
 * Gives { url, asked, wrong, close }. asked: every request for a token, as its fields.
 */
export async function startMadeUpGoogle({ redirectUri, port = 0, env = process.env, clock = Date.now, wrong = {} }) {
  if (env.NODE_ENV === 'production') throw new Error('the made-up Google never runs as production');
  const codes = new Map();
  const asked = [];

  function signIn(query, response) {
    const right = query.get('client_id') === CLIENT.clientId && query.get('redirect_uri') === redirectUri && query.get('response_type') === 'code'
      && query.get('scope') === 'openid email' && query.get('code_challenge_method') === 'S256' && query.get('code_challenge') && query.get('state') && query.get('nonce');
    if (!right) return response.writeHead(400).end('Not a request that Google would take.');
    const back = (more) => `${redirectUri}?${new URLSearchParams({ state: query.get('state'), ...more })}`.replaceAll('&', '&amp;');
    const people = PEOPLE.map((person) => {
      const code = randomUUID();
      codes.set(code, { person, nonce: query.get('nonce'), challenge: query.get('code_challenge') });
      return `<li><a href="${back({ code })}">${person.name}</a></li>`;
    });
    return response.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Made-up Google</title><h1>Made-up Google</h1><p>Only for trying the app on this computer. Choose who signs in:</p><ul>${people.join('')}</ul><p><a href="${back({ error: 'access_denied' })}">Cancel</a></p></html>`);
  }

  async function token(request, response) {
    let body = '';
    for await (const chunk of request) body += chunk;
    const fields = Object.fromEntries(new URLSearchParams(body));
    asked.push(fields);
    if (wrong.token) return wrong.token(response);
    const given = codes.get(fields.code);
    codes.delete(fields.code); // a code works once
    const answer = (status, value) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    if (fields.client_id !== CLIENT.clientId || fields.client_secret !== CLIENT.clientSecret) return answer(401, { error: 'invalid_client' });
    const proved = given && createHash('sha256').update(fields.code_verifier ?? '').digest('base64url') === given.challenge;
    if (!proved || fields.grant_type !== 'authorization_code' || fields.redirect_uri !== redirectUri) return answer(400, { error: 'invalid_grant' });
    const now = Math.floor(clock() / 1000);
    const { sub, email } = given.person;
    const claims = { iss: url, aud: CLIENT.clientId, sub, email, email_verified: true, nonce: given.nonce, iat: now, exp: now + 3600 };
    return answer(200, { access_token: 'made-up-access-token', token_type: 'Bearer', expires_in: 3600, scope: 'openid email', id_token: idToken(wrong.claims?.(claims) ?? claims) });
  }

  let url;
  const server = createServer((request, response) => {
    if (request.headers.host !== new URL(url).host) return response.writeHead(403).end();
    const { pathname, searchParams } = new URL(request.url, url);
    if (request.method === 'GET' && pathname === '/auth') return signIn(searchParams, response);
    if (request.method === 'POST' && pathname === '/token') return token(request, response);
    return response.writeHead(404).end();
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(port, HERE, resolve); });
  url = `http://${HERE}:${server.address().port}`;
  const close = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  return { url, asked, wrong, close };
}
