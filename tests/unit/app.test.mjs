import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { getPlatformProxy } from 'wrangler';
import { createApp } from '../../src/worker/app.ts';
import { authOptions, isAllowed } from '../../src/worker/auth.ts';
import { shareUrl } from '../../src/web/share.ts';

const ORIGIN = 'http://localhost';
const one = { id: 'u1', email: 'one@example.com' };
const two = { id: 'u2', email: 'two@example.com' };
let proxy, env;

before(async () => {
  proxy = await getPlatformProxy({ persist: false });
  env = { ...proxy.env, BETTER_AUTH_SECRET: 'synthetic-secret-for-tests-only-0000000', BETTER_AUTH_URL: ORIGIN, GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', ALLOWED_EMAILS: 'one@example.com, two@example.com' };
  const sql = readFileSync('migrations/0001_initial.sql', 'utf8').replace(/^--.*$/gm, '');
  for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) await env.DB.prepare(statement).run();
});
after(() => proxy.dispose());

const as = (user) => createApp(async () => user);
const save = (user, body, origin = ORIGIN) => as(user).request('/api/count', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }, env);
const totals = async (user) => (await as(user).request('/api/totals', {}, env)).json();

test('G-007, G-011: a count adds once to the person and once globally, and a retry adds nothing', async () => {
  const body = { id: crypto.randomUUID(), n: 100 };
  assert.equal((await save(one, body)).status, 200);
  assert.equal((await save(one, body)).status, 200);
  await save(two, { id: crypto.randomUUID(), n: 5 });
  assert.deepEqual(await totals(one), { mine: 100, global: 105 });
  assert.deepEqual(await totals(two), { mine: 5, global: 105 });
});

test('invalid counts and requests from another site are refused', async () => {
  for (const n of [0, -1, 1.5, 100001, '10']) assert.equal((await save(one, { id: crypto.randomUUID(), n })).status, 400, String(n));
  assert.equal((await save(one, { id: 'not-a-uuid', n: 1 })).status, 400);
  assert.equal((await save(one, { id: crypto.randomUUID(), n: 1 }, 'https://other.example')).status, 403);
});

test('only listed people get in, and nobody without a session', async () => {
  assert.equal((await as({ id: 'u3', email: 'three@example.com' }).request('/api/totals', {}, env)).status, 401);
  assert.equal((await createApp().request('/api/totals', {}, env)).status, 401);
  assert.equal(isAllowed('one@example.com', ''), false);
  assert.equal(isAllowed('one@example.com', undefined), false);
});

test('sign-up refuses unlisted people and stores no Google tokens, address or picture', async () => {
  const hooks = authOptions(env).databaseHooks;
  assert.equal(await hooks.user.create.before({ email: 'three@example.com' }), false);
  assert.equal((await hooks.user.create.before({ email: 'one@example.com', image: 'p' })).data.image, null);
  const account = (await hooks.account.create.before({ accessToken: 'a', refreshToken: 'r', idToken: 'i' })).data;
  assert.deepEqual([account.accessToken, account.refreshToken, account.idToken], [null, null, null]);
  const session = (await hooks.session.create.before({ ipAddress: 'x', userAgent: 'y' })).data;
  assert.deepEqual([session.ipAddress, session.userAgent], [null, null]);
});

test('the share link opens WhatsApp with the total written and no phone number', () => {
  assert.equal(shareUrl(12500), 'https://wa.me/?text=Our%20total%3A%2012%2C500%20salawat');
});
