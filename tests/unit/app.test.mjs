import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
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
  for (const file of readdirSync('migrations').sort()) {
    const sql = readFileSync(`migrations/${file}`, 'utf8').replace(/^--.*$/gm, '');
    for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) await env.DB.prepare(statement).run();
  }
  for (const u of [one, two]) await env.DB.prepare("INSERT INTO user VALUES (?1, ?1, ?2, 1, null, '', '')").bind(u.id, u.email).run();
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
  assert.deepEqual(await totals(one), { mine: 100, global: 105, groups: [] });
  assert.deepEqual(await totals(two), { mine: 5, global: 105, groups: [] });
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

const call = (user, method, path, body) => as(user).request(path, { method, headers: { origin: ORIGIN, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) }, env);
const groupOf = async (user, id) => (await totals(user)).groups.find((g) => g.id === id);
const newGroup = async () => (await (await call(one, 'POST', '/api/groups', { name: 'Family', consent: true })).json()).id;
const join = async (user, id) => call(user, 'POST', `/api/invites/${(await groupOf(one, id)).invite}`, { consent: true });

test('G-006, G-007: joining needs consent, and a count reaches only the chosen group', async () => {
  assert.equal((await call(one, 'POST', '/api/groups', { name: 'Family', consent: false })).status, 400);
  const id = await newGroup();
  const other = await newGroup();
  const invite = (await groupOf(one, id)).invite;
  assert.equal((await call(two, 'POST', `/api/invites/${invite}`, {})).status, 400);
  assert.equal((await save(two, { id: crypto.randomUUID(), n: 1, group: id })).status, 404);
  assert.equal((await join(two, id)).status, 200);
  const before = (await totals(one)).global;
  await save(two, { id: crypto.randomUUID(), n: 40, group: id });
  assert.equal((await groupOf(one, id)).total, 40);
  assert.equal((await groupOf(one, other)).total, 0);
  assert.equal((await totals(one)).global, before + 40);
  assert.equal((await groupOf(two, id)).invite, null);
});

test('G-013: only an admin sees members, and only what each gave to that group', async () => {
  const id = await newGroup();
  await join(two, id);
  await save(two, { id: crypto.randomUUID(), n: 7, group: id });
  await save(two, { id: crypto.randomUUID(), n: 900 });
  const members = await (await call(one, 'GET', `/api/groups/${id}/members`)).json();
  assert.equal(members.find((m) => m.userId === 'u2').total, 7);
  assert.equal(JSON.stringify(members).includes('@'), false);
  for (const [method, path] of [['GET', `/api/groups/${id}/members`], ['POST', `/api/groups/${id}/invite`], ['DELETE', `/api/groups/${id}/members/u1`]]) {
    assert.equal((await call(two, method, path)).status, 404, path);
  }
});

test('admins can remove people and reset the link; a group keeps an admin', async () => {
  const id = await newGroup();
  await join(two, id);
  const old = (await groupOf(one, id)).invite;
  assert.equal((await call(one, 'DELETE', `/api/groups/${id}/members/me`)).status, 409);
  assert.equal((await call(one, 'DELETE', `/api/groups/${id}/members/u2`)).status, 200);
  await call(one, 'POST', `/api/groups/${id}/invite`);
  assert.equal((await call(two, 'POST', `/api/invites/${old}`, { consent: true })).status, 404);
  assert.equal((await call(one, 'DELETE', `/api/groups/${id}/members/me`)).status, 200);
});

test('G-005: you can remove your own recent entry once, and a late retry does not bring it back', async () => {
  const id = await newGroup();
  const entry = { id: crypto.randomUUID(), n: 25, group: id };
  await save(one, entry);
  const before = await totals(one);
  assert.equal((await call(two, 'DELETE', `/api/entries/${entry.id}`)).status, 404);
  assert.equal((await call(one, 'DELETE', `/api/entries/${entry.id}`)).status, 200);
  assert.equal((await call(one, 'DELETE', `/api/entries/${entry.id}`)).status, 404);
  await save(one, entry);
  const after = await totals(one);
  assert.deepEqual([after.mine, after.global, (await groupOf(one, id)).total], [before.mine - 25, before.global - 25, 0]);
  const old = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO entry (id, user_id, n, day) VALUES (?1, 'u1', 1, '2020-01-01')").bind(old).run();
  assert.equal((await call(one, 'DELETE', `/api/entries/${old}`)).status, 404);
});

test('G-015: deleting an account removes the person, keeps totals and hands the group on', async () => {
  const gone = { id: 'u9', email: 'one@example.com' };
  await env.DB.prepare("INSERT INTO user VALUES ('u9', 'u9', 'nine@example.com', 1, null, '', '')").run();
  const shared = (await (await call(gone, 'POST', '/api/groups', { name: 'Shared', consent: true })).json()).id;
  const solo = (await (await call(gone, 'POST', '/api/groups', { name: 'Solo', consent: true })).json()).id;
  await call(two, 'POST', `/api/invites/${(await groupOf(gone, shared)).invite}`, { consent: true });
  await save(gone, { id: crypto.randomUUID(), n: 11, group: shared });
  await save(gone, { id: crypto.randomUUID(), n: 3, group: solo });
  const before = (await totals(two)).global;
  assert.equal((await call(gone, 'DELETE', '/api/account', {})).status, 400);
  assert.equal((await call(gone, 'DELETE', '/api/account', { confirm: true })).status, 200);
  const after = await groupOf(two, shared);
  assert.deepEqual([after.role, after.total, (await totals(two)).global], ['admin', 11, before]);
  const count = async (sql) => (await env.DB.prepare(sql).first()).c;
  assert.equal(await count("SELECT COUNT(*) AS c FROM user WHERE id = 'u9'"), 0);
  assert.equal(await count("SELECT COUNT(*) AS c FROM entry WHERE user_id = 'u9'"), 0);
  assert.equal(await count("SELECT COUNT(*) AS c FROM member WHERE user_id = 'u9'"), 0);
  assert.equal(await count("SELECT COUNT(*) AS c FROM total WHERE instr(scope, 'u9') > 0"), 0);
  assert.equal(await count(`SELECT COUNT(*) AS c FROM grp WHERE id = '${solo}'`), 0);
});

test('G-016: opening the app renews the sign-in for another 400 days', async () => {
  const soon = new Date(Date.now() + 86_400_000).toISOString();
  await env.DB.prepare("INSERT INTO session VALUES ('s9', ?1, 'tok9', '', '', null, null, 'u2')").bind(soon).run();
  const signature = createHmac('sha256', env.BETTER_AUTH_SECRET).update('tok9').digest('base64');
  const cookie = `better-auth.session_token=${encodeURIComponent(`tok9.${signature}`)}`;
  const res = await createApp().request(`${ORIGIN}/api/auth/get-session`, { headers: { cookie } }, env);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie') ?? '', /session_token=.*Max-Age=34560000/i);
  const { expiresAt } = await env.DB.prepare("SELECT expiresAt FROM session WHERE id = 's9'").first();
  assert.ok(new Date(expiresAt).getTime() > Date.now() + 399 * 86_400_000);
});

test('a failed sign-in comes back to the app, and there are 10 minutes to finish one', async () => {
  const app = createApp();
  const start = await app.request(`${ORIGIN}/api/auth/sign-in/social`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'google', callbackURL: '/' }) }, env);
  assert.match(start.headers.get('set-cookie') ?? '', /better-auth\.state=[^;]+; Max-Age=600/);
  const back = await app.request(`${ORIGIN}/api/auth/callback/google?state=unknown&code=x`, {}, env);
  assert.equal(back.status, 302);
  assert.match(back.headers.get('location') ?? '', new RegExp(`^${ORIGIN}/\\?error=`));
});

test('the last person leaving deletes the group, so its old link stops working', async () => {
  const id = await newGroup();
  const invite = (await groupOf(one, id)).invite;
  const entry = { id: crypto.randomUUID(), n: 9, group: id };
  await save(one, entry);
  const before = (await totals(one)).global;
  assert.equal((await call(one, 'DELETE', `/api/groups/${id}/members/me`)).status, 200);
  assert.equal((await call(two, 'POST', `/api/invites/${invite}`, { consent: true })).status, 404);
  assert.equal((await totals(one)).global, before);
  const listed = await (await call(one, 'GET', '/api/entries')).json();
  assert.equal(listed.find((e) => e.id === entry.id).groupName, 'deleted group');
});

test('G-013: only an admin can make a member an admin, and can then leave', async () => {
  const id = await newGroup();
  await join(two, id);
  const promote = (by, userId) => call(by, 'POST', `/api/groups/${id}/members/${userId}/admin`);
  assert.equal((await promote(two, 'u2')).status, 404);
  assert.equal((await promote(one, 'nobody')).status, 404);
  assert.equal((await promote(one, 'u2')).status, 200);
  assert.equal((await groupOf(two, id)).role, 'admin');
  assert.equal((await call(one, 'DELETE', `/api/groups/${id}/members/me`)).status, 200);
  assert.equal((await groupOf(two, id)).role, 'admin');
});
