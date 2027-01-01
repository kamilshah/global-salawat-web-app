// The private test site (#129): who gets in, what it does closed, its timer, limits and log lines. In Node, on local SQLite; on
// Cloudflare's own engine in tests/d1/worker.mjs. Synthetic data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { localDatabase } from '../../src/db/local.mjs';
import { migrate } from '../../src/db/migrate.mjs';
import { createSite } from '../../src/site/site.mjs';
import worker, { groupKindsOf } from '../../src/site/worker.mjs';
import { JOURNAL_MIGRATIONS, MIGRATIONS } from '../db/lib/database.mjs';

const ORIGIN = 'https://site.example.com';
const CODE = 'made-up-code-for-the-tests';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const databases = () => [MIGRATIONS, JOURNAL_MIGRATIONS].map((migrations) => { const db = new DatabaseSync(':memory:'); migrate(db, migrations); return db; });

/** One site, and browsers that keep cookies. files: what the host keeps of the built app. */
function start({ code = CODE, open = true, files = { '/': '<p>the app' }, stores = databases(), limits, wrap = (db) => db, groupKinds } = {}) {
  const [sqlite, journal] = stores;
  const clock = { now: Date.now() };
  const logs = [];
  const given = { code, open };
  const site = () => createSite({
    db: wrap(localDatabase(sqlite)), journal: localDatabase(journal), ...given, limits, groupKinds, clock: () => clock.now, log: (entry) => logs.push(entry),
    files: async (request) => { const text = files[new URL(request.url).pathname]; return new Response(text ?? 'none', { status: text ? 200 : 404, headers: { 'cache-control': 'public, max-age=60', etag: 'x' } }); },
  });
  function browser() {
    const jar = new Map();
    let account;
    async function ask(path, { method = 'GET', html = false, body, headers = {} } = {}) {
      const response = await site().fetch(new Request(`${ORIGIN}${path}`, {
        method, body, headers: { cookie: [...jar].map((c) => c.join('=')).join('; '), accept: html ? 'text/html,*/*' : '*/*', ...(method === 'POST' && { origin: ORIGIN, 'content-type': 'application/json' }), ...(account && { 'x-account': account }), ...headers },
      }));
      for (const line of response.headers.getSetCookie()) { const [, name, value] = /^([^=]+)=([^;]*)/.exec(line); if (value) jar.set(name, value); else jar.delete(name); }
      const text = await response.text();
      return { status: response.status, to: response.headers.get('location'), headers: response.headers, text, body: response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null };
    }
    const enter = (given = CODE) => ask('/gate', { method: 'POST', html: true, body: new URLSearchParams({ code: given }), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    const people = async () => {
      const { to } = await ask('/v1/sign-in', { html: true });
      const page = await ask(to.slice(ORIGIN.length), { html: true });
      return Object.fromEntries([...page.text.matchAll(/<a href="([^"]+)">([^<]+)</g)].map(([, href, name]) => [name, href.replaceAll('&amp;', '&')]));
    };
    async function signIn(n = 1) {
      const { to } = await ask((await people())[`Made-up person ${n}`], { html: true });
      const name = to.split('/#confirm.')[1];
      if (name) assert.equal((await ask('/v1/sign-up', { method: 'POST', body: JSON.stringify({ for: name, adult: true, consent: true, zone: 'Europe/London', name: 'Blue Lantern' }) })).status, 201);
      account = (await ask('/v1/session')).body.account;
      return account;
    }
    const count = (units, op = crypto.randomUUID()) => ask('/v1/submissions', { method: 'POST', body: JSON.stringify({ op_id: op, units, source: 'TAP', claimed_occurred_at: new Date(clock.now).toISOString(), sent_at: new Date(clock.now).toISOString() }) });
    return { ask, enter, people, signIn, count, jar, forget: (name) => jar.delete(name) };
  }
  return { sqlite, journal, clock, logs, given, site, browser, tick: () => site().tick() };
}
const inside = async (s) => { const b = s.browser(); assert.equal((await b.enter()).status, 303); return b; };
const all = (db, table) => db.prepare(`SELECT * FROM ${table}`).all().map((r) => ({ ...r }));

const EVERYWHERE = ['/', '/index.html', '/assets/app.js', '/nothing', '/gate', '/made-up-google/auth', '/v1/sign-in', '/v1/sign-in/return?code=x&state=y', '/v1/session', '/v1/total', '/v1/me/totals', '/v1/nothing'];
test('without the code no address gives anything but the page that asks for it', async () => {
  const s = start({ files: { '/': 'the app', '/index.html': 'the app', '/assets/app.js': 'the app' } });
  for (const cookie of ['', '__Host-gate=', '__Host-gate=x', `__Host-gate=${Date.now() + DAY}.${'0'.repeat(64)}`, `__Host-gate=${CODE}`, '__Host-session=x']) {
    for (const path of EVERYWHERE) for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'OPTIONS']) {
      if (path === '/gate' && method === 'POST') continue;
      const b = s.browser();
      const page = await b.ask(path, { html: true, method, headers: { cookie } });
      const answer = await b.ask(path, { method, headers: { cookie } });
      assert.deepEqual([page.status, answer.status, page.to], [401, 401, null], `${method} ${path} ${cookie}`);
      if (method === 'GET') {
        assert.match(page.text, /<form method="post" action="\/gate">/);
        assert.deepEqual([answer.body.code, answer.body.retryable], ['LOCKED', true]);
      }
      assert.ok(!/the app|made-up person/i.test(page.text + answer.text), path);
      assert.equal(page.headers.getSetCookie().length, 0);
    }
  }
  assert.deepEqual(all(s.sqlite, 'accounts'), []);
});

test('the page for the code doesn’t keep an invitation, and says to open it again', async () => {
  const { text } = await start().browser().ask('/', { html: true });
  assert.match(text, /invitation to a group, open its link again/);
});

test('the right code lets a browser in until its time ends, and a wrong one says so', async () => {
  const s = start();
  const b = s.browser();
  for (const wrong of ['', 'x', CODE.slice(1), `${CODE}x`, CODE.toUpperCase()]) {
    const { status, text } = await b.enter(wrong);
    assert.deepEqual([status, b.jar.size], [401, 0], wrong);
    assert.match(text, /That isn’t the code/);
  }
  const { status, to, headers } = await b.enter(` ${CODE}\n`);
  assert.deepEqual([status, to], [303, '/']);
  assert.match(headers.get('set-cookie'), /^__Host-gate=[^;]+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
  assert.ok(!headers.get('set-cookie').includes(CODE));
  assert.equal((await b.ask('/')).text, '<p>the app');
  const end = Number(b.jar.get('__Host-gate').split('.')[0]);
  assert.equal(Number(headers.get('set-cookie').split('Max-Age=')[1]), Math.floor((end - s.clock.now) / 1000));
  assert.ok(end - s.clock.now >= 70 * DAY && end - s.clock.now < 98 * DAY, 'through a pilot of 10 weeks');
  s.clock.now = end - 1000;
  assert.equal((await b.ask('/')).status, 200);
  s.clock.now += 1000;
  assert.deepEqual([(await b.ask('/')).status, (await b.ask('/v1/session')).body.code], [401, 'LOCKED']);
});

test('people who enter within the same 4 weeks get the same cookie, so that it does not tell them apart', async () => {
  const s = start();
  const block = 28 * DAY;
  s.clock.now = Math.ceil((s.clock.now + 70 * DAY) / block) * block - 70 * DAY + 1; // just after one end is passed
  const first = [...(await inside(s)).jar.values()];
  s.clock.now += block - 1;
  assert.deepEqual([...(await inside(s)).jar.values()], first);
  s.clock.now += 1;
  assert.notDeepEqual([...(await inside(s)).jar.values()], first);
});

test('nobody can lengthen their time, and a new code locks everybody out at once', async () => {
  const s = start();
  const b = await inside(s);
  const [name, value] = [...b.jar][0];
  const [until, proof] = value.split('.');
  b.jar.set(name, `${Number(until) + DAY}.${proof}`);
  assert.equal((await b.ask('/')).status, 401);
  b.jar.set(name, value);
  assert.equal((await b.ask('/')).status, 200);
  s.given.code = 'another-code-for-the-tests';
  assert.equal((await b.ask('/')).status, 401);
});

test('without a code that is long enough it lets nobody in', async () => {
  for (const code of [undefined, '', 'short', 'x'.repeat(21)]) {
    const s = start({ code });
    const b = s.browser();
    assert.equal((await b.enter(code ?? '')).status, 401, code);
    assert.equal((await b.ask('/')).status, 401);
  }
});

test('locked out in the middle: the count is refused as locked, and is stored once after the code is entered again', async () => {
  const s = start();
  const b = await inside(s);
  await b.signIn();
  const op = crypto.randomUUID();
  b.forget('__Host-gate');
  assert.deepEqual([(await b.count(5, op)).body.code, all(s.sqlite, 'ledger').length], ['LOCKED', 0]);
  await b.enter();
  assert.deepEqual([(await b.count(5, op)).status, (await b.count(5, op)).status, all(s.sqlite, 'ledger').length], [201, 200, 1]);
});

test('its made-up Google is as strict as Google about the app, and knows only made-up people', async () => {
  const s = start();
  const b = await inside(s);
  const links = await b.people();
  assert.deepEqual(Object.keys(links), [...Array.from({ length: 10 }, (_, i) => `Made-up person ${i + 1}`), 'Cancel']);
  assert.equal((await b.ask(links.Cancel, { html: true })).to, '/#signin.cancelled');
  const { to } = await b.ask('/v1/sign-in', { html: true });
  assert.ok(to.startsWith(`${ORIGIN}/made-up-google/auth?`));
  for (const name of ['client_id', 'redirect_uri', 'response_type', 'scope', 'code_challenge', 'code_challenge_method', 'state', 'nonce']) {
    const url = new URL(to);
    url.searchParams.delete(name);
    assert.equal((await b.ask(url.pathname + url.search, { html: true })).status, 400, name);
  }
  assert.equal((await b.ask('/made-up-google/token', { method: 'POST' })).status, 404); // asked for inside the server only
});

test('a code of the made-up Google works only as it was given, and not for long', async () => {
  const s = start();
  const b = await inside(s);
  const change = (href, edit) => { const url = new URL(href, ORIGIN); url.searchParams.set('code', edit(url.searchParams.get('code'))); return url.pathname + url.search; };
  const other = async (edit) => (await b.ask(change((await b.people())['Made-up person 1'], edit), { html: true })).to;
  assert.equal(await other((code) => `${code}x`), '/#signin.failed');
  assert.equal(await other((code) => code.split('.')[0]), '/#signin.failed');
  assert.equal(await other((code) => { const [text, proof] = code.split('.'); return `${btoa(atob(text).replace('"n":1', '"n":2'))}.${proof}`; }), '/#signin.failed');
  const late = (await b.people())['Made-up person 1'];
  const own = s.browser();
  await own.enter();
  assert.equal((await own.ask(late, { html: true })).to, '/#signin.late', 'in a browser that did not ask'); // no cookie of an attempt
  s.clock.now += 6 * MINUTE;
  assert.equal((await b.ask(late, { html: true })).to, '/#signin.failed');
  assert.deepEqual(all(s.sqlite, 'accounts'), []);
});

test('closed: nothing of the app answers, whoever asks, and the timer only deletes again', async () => {
  const s = start();
  const b = await inside(s);
  await b.signIn();
  assert.equal((await b.count(5)).status, 201);
  s.given.open = false;
  const before = JSON.stringify(['ledger', 'sessions', 'publication_run', 'started_sign_ups'].map((t) => all(s.sqlite, t)));
  for (const path of ['/v1/session', '/v1/total', '/v1/me/totals', '/v1/nothing']) { const { status, body } = await b.ask(path); assert.deepEqual([status, body.code, body.retryable], [503, 'CLOSED', true], path); }
  assert.equal((await b.count(5)).body.code, 'CLOSED');
  for (const path of ['/v1/sign-in', '/v1/sign-in/return', '/made-up-google/auth']) { const { status, text } = await b.ask(path, { html: true }); assert.equal(status, 503); assert.match(text, /closed for now/); }
  assert.equal((await b.ask('/')).status, 200);
  s.clock.now += 500 * DAY;
  await s.tick();
  assert.equal(JSON.stringify(['ledger', 'sessions', 'publication_run', 'started_sign_ups'].map((t) => all(s.sqlite, t))), before);
  assert.deepEqual(s.logs.at(-1), { event: 'delete-again', outcome: 'DONE' });
});

test('restored from before a deletion and closed, the timer deletes the person again; opened, the next batch goes on', async () => {
  const s = start();
  const [one, two] = [await inside(s), await inside(s)];
  await one.signIn(1);
  await two.signIn(2);
  await one.count(12);
  await two.count(8);
  await s.tick();
  const path = `/tmp/site-restore-${crypto.randomUUID()}.sqlite`;
  s.sqlite.prepare('VACUUM INTO ?').run(path);
  assert.equal((await one.ask('/v1/me/delete', { method: 'POST', body: '{}' })).status, 200);

  const back = start({ stores: [new DatabaseSync(path), s.journal], open: false });
  assert.equal(all(back.sqlite, 'accounts').length, 2);
  back.sqlite.exec("INSERT INTO group_figures (group_id, published_units, slot) VALUES ('made-up', 300, 0)"); // as the copy had it
  await back.tick();
  await back.tick();
  assert.deepEqual(back.logs.map((l) => l.outcome), ['DONE', 'DONE']);
  assert.deepEqual(all(back.sqlite, 'group_figures').map((r) => r.published_units), [0]);
  assert.deepEqual([all(back.sqlite, 'accounts').length, all(back.sqlite, 'ledger').map((r) => r.units)], [1, [8]]);
  back.given.open = true;
  back.clock.now += 15 * MINUTE;
  await back.tick();
  assert.equal(back.logs.at(-1).event, 'public-total');
  assert.notEqual(back.logs.at(-1).outcome, 'FAULT');
});

test('the timer cleans up, goes on with a deletion that stopped, and runs a batch; twice or at the same moment is the same', async () => {
  let broken = false;
  const s = start({ wrap: (db) => ({ ...db, batch: async (list) => { if (broken && list.some(([sql]) => sql.includes('DELETE FROM ledger'))) throw new Error('private words'); return db.batch(list); } }) });
  const [one, two] = [await inside(s), await inside(s)];
  await one.signIn(1);
  await two.signIn(2);
  await one.count(12);
  await two.count(8);
  await s.tick();
  assert.equal((await two.ask('/v1/total')).body.total, 20);
  const three = await inside(s);
  await three.ask((await three.people())['Made-up person 3'], { html: true }); // a sign-up that nobody finishes
  broken = true;
  assert.equal((await one.ask('/v1/me/delete', { method: 'POST', body: '{}' })).status, 409);
  broken = false;
  s.clock.now += 16 * MINUTE;
  await Promise.all([s.tick(), s.tick(), two.count(10)]);
  await s.tick();
  assert.deepEqual([all(s.sqlite, 'accounts').length, all(s.sqlite, 'started_sign_ups').length, all(s.sqlite, 'ledger').map((r) => r.units)], [1, 0, [8, 10]]);
  assert.equal(s.logs.filter((l) => l.event === 'public-total' && l.outcome === 'SLOT_USED').length, 2);
});

test('one part of the timer that fails does not stop the others, and no line holds more than fixed names', async () => {
  const s = start({ wrap: (db) => ({ ...db, batch: async (list) => { if (list[0][0].includes('sessions')) throw new Error('private words'); return db.batch(list); } }) });
  await s.tick();
  assert.deepEqual(s.logs.map((l) => [l.event, l.outcome]), [['clean-up', 'STOPPED'], ['group-totals', 'DONE'], ['public-total', 'NOT_YET']]);
  const t = start();
  const b = await inside(t);
  const account = await b.signIn();
  await b.count(7);
  await b.ask('/v1/sign-in/return?code=secret-code&state=x', { html: true });
  await b.enter('a wrong one');
  await t.tick();
  for (const line of [...s.logs, ...t.logs]) assert.ok(Object.values(line).every((v) => typeof v === 'number' ? [200, 201, 303, 400, 401, 503].includes(v) : /^[A-Z_]+$|^[a-z-]+$/.test(v)), JSON.stringify(line));
  assert.ok(!JSON.stringify(t.logs).includes(account));
});

test('over a limit: the code is not even looked at, signing in is put off, and a count is kept for later', async () => {
  const over = new Set();
  const s = start({ limits: { account: async () => !over.has('account'), signIn: async () => !over.has('signIn') } });
  const b = await inside(s);
  await b.signIn();
  over.add('signIn');
  const { status, text } = await s.browser().enter();
  assert.equal(status, 429);
  assert.match(text, /Too many tries/);
  assert.equal((await b.ask('/v1/sign-in', { html: true })).to, '/#signin.busy');
  assert.equal((await b.count(5)).status, 201);
  over.add('account');
  assert.deepEqual([(await b.count(5)).body.code, all(s.sqlite, 'ledger').length], ['TOO_MANY', 1]);
});

test('a limiter that fails, or that is not there at all, lets the request through', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  for (const [limiter, status, lines] of [
    [undefined, 303, 1], [{ limit: async () => { throw new Error('x'); } }, 303, 1], [{ limit: async () => ({ success: true }) }, 303, 0], [{ limit: async () => ({ success: false }) }, 429, 0],
  ]) {
    log.mock.resetCalls();
    const answer = await worker.fetch(new Request(`${ORIGIN}/gate`, { method: 'POST', body: new URLSearchParams({ code: CODE }) }), { SITE_CODE: CODE, OPEN: 'yes', SIGN_IN_LIMIT: limiter });
    assert.equal(answer.status, status);
    assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]).filter((l) => l.includes('limiter')), Array(lines).fill('{"event":"limiter","outcome":"STOPPED"}'));
  }
});

test('every answer carries the page policy, is kept by nobody in between, and asks not to be listed', async () => {
  const s = start();
  const b = await inside(s);
  for (const [who, path, html] of [[s.browser(), '/', true], [s.browser(), '/v1/total', false], [b, '/', true], [b, '/nothing', true], [b, '/v1/total', false], [b, (await b.ask('/v1/sign-in')).to.slice(ORIGIN.length), true]]) {
    const { headers } = await who.ask(path, { html });
    assert.match(headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/, path);
    assert.equal(/form-action 'self'/.test(headers.get('content-security-policy')), path === '/' && who !== b);
    assert.equal(headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.match(headers.get('cache-control'), /^private, no-(cache|store)$/, path);
  }
});

test('a fault nobody foresaw is told as one, without its words', async () => {
  const s = start({ files: new Proxy({}, { get() { throw new Error('private words'); } }) });
  const b = await inside(s);
  const { status, body, text } = await b.ask('/');
  assert.deepEqual([status, body.code], [500, 'INTERNAL']);
  assert.ok(!(text + JSON.stringify(s.logs)).includes('private'));
});

test('nothing of the site can ask the real Google', () => {
  const seen = new Set();
  const read = (url) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    const source = readFileSync(url, 'utf8');
    assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ''), /google\.com|googleapis/, url.href);
    for (const [, name] of source.matchAll(/from '(\.[^']+)'/g)) read(new URL(name, url));
  };
  read(new URL('../../src/site/worker.mjs', import.meta.url));
  assert.ok(seen.size > 15 && ![...seen].some((f) => f.endsWith('/google.mjs') && !f.includes('made-up')), [...seen].join('\n'));
});

test('the switches for groups are off unless a setting is exactly on, and this test site sets both', () => {
  assert.deepEqual(groupKindsOf({}), { private: false, public: false });
  assert.deepEqual(groupKindsOf({ PRIVATE_GROUPS: 'On', PUBLIC_GROUPS: 'yes' }), { private: false, public: false });
  assert.deepEqual(groupKindsOf({ PRIVATE_GROUPS: 'on' }), { private: true, public: false });
  assert.deepEqual(groupKindsOf({ PUBLIC_GROUPS: 'on' }), { private: false, public: true });
  const { vars } = JSON.parse(readFileSync(new URL('../../src/site/wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.deepEqual(groupKindsOf(vars), { private: true, public: true });
});

test('the site opens a kind of group only where it is switched on', async () => {
  for (const [groupKinds, status] of [[undefined, 403], [{ private: true }, 201]]) {
    const s = start({ groupKinds });
    const b = await inside(s);
    await b.signIn();
    const made = await b.ask('/v1/groups/create', { method: 'POST', body: JSON.stringify({ key: crypto.randomUUID(), name: 'Test group', agreed: true }) });
    assert.equal(made.status, status);
  }
});
