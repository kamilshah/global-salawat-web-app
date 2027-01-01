// Signing in, signing up, staying signed in and signing out, on the server (#112). The made-up Google, not the real one.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { createSignIn } from '../../src/signin/handler.mjs';
import { DAY, MINUTE, NOW, ORIGIN, TEST_SETTINGS, service } from './lib/service.mjs';
import { hashToken } from '../../src/signin/cookies.mjs';
import { accountOf, nameOf } from '../../src/signin/name.mjs';

const EMPTY = { accounts: [], sign_in_identities: [], adult_confirmations: [], consents: [], sessions: [], started_sign_ups: [] };
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const SESSION = '__Host-session';

test('a new person signs in, confirms 18 or over, and is signed in; next time they go straight in', async (t) => {
  const s = await service(t);
  const p = s.browser();
  assert.equal((await p.choose(1)).to, '/#confirm');
  assert.deepEqual({ ...s.rows(), started_sign_ups: [] }, EMPTY, 'nothing but the started sign-up yet');
  assert.equal((await p.ask('GET /v1/session')).status, 401);

  const made = await p.agree();
  assert.equal(made.status, 201);
  const { body } = await p.ask('GET /v1/session');
  assert.deepEqual(Object.keys(body).sort(), ['account', 'can_withdraw', 'consented', 'name', 'test', 'zone']);
  assert.equal(body.zone, 'Europe/London');
  assert.equal(s.rows().started_sign_ups.length, 0);
  const { id } = s.rows().accounts[0];
  assert.deepEqual(await p.principal(), { accountId: id });
  assert.notEqual(body.account, id, 'the app never learns the id in the database');

  const later = s.browser();
  assert.equal((await later.choose(1)).to, '/#home');
  assert.deepEqual((await later.ask('GET /v1/session')).body, body);
  assert.equal(s.rows().accounts.length, 1);
});

test('only what the plan names is kept, and no log line holds more than the outcome', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.choose(1);
  const [held] = s.rows().started_sign_ups;
  assert.deepEqual(Object.keys(held).sort(), ['ends_at', 'sub', 'token_hash']);
  const { account } = await p.signIn(1);
  await s.browser().choose(2);
  const { accounts: [{ id, ...person }], sign_in_identities: ids, adult_confirmations: said, sessions } = s.rows();
  assert.deepEqual(person, { zone: 'Europe/London', created_at: NOW, ref: account, state: 'ACTIVE', deletion_reason: null, deletion_month: null, entry_stored: 0, display_name: 'Blue Lantern' });
  assert.deepEqual(ids, [{ sub: PEOPLE[0].sub, account_id: id }]);
  assert.deepEqual(said, [{ account_id: id, confirmed_at: NOW, terms_version: 'made-up-1' }]);
  assert.deepEqual(sessions.map(({ token_hash: h, ...rest }) => [/^[0-9a-f]{64}$/.test(h), rest]), [[true, { account_id: id, created_day: day(NOW), renewed_day: day(NOW), ends_day: day(NOW + 90 * DAY) }]]);

  const everything = JSON.stringify(s.rows());
  for (const secret of ['example.com', 'Made-up person', 'made-up-access-token', ...[...p.jar.values()].map((c) => c.value).filter(Boolean)]) assert.ok(!everything.includes(secret), secret);
  await p.ask('POST /v1/sign-out', { headers: { 'x-account': account } });
  for (const line of s.logs) assert.deepEqual([Object.keys(line).sort(), /^[A-Z_]+$/.test(line.outcome)], [['event', 'outcome', 'status'], true]);
  assert.ok(s.logs.length >= 6);
});

test('Google is asked for no more than is needed, and for the choice of account each time', async (t) => {
  const s = await service(t);
  const { to, set } = await s.browser().ask('GET /v1/sign-in');
  const asked = Object.fromEntries(new URL(to).searchParams);
  assert.equal(asked.scope, 'openid email');
  assert.equal(asked.prompt, 'select_account');
  assert.equal(asked.access_type, undefined);
  assert.equal(set.length, 1);
  assert.deepEqual(s.rows(), EMPTY, 'somebody who only starts adds nothing to the database');
  assert.ok(!to.includes(set[0].split('=')[1].split('.')[2].split(';')[0]), 'the secret half of PKCE stays here');
});

// ---- What must sign nobody in
async function nobody(s, p, answer, to) {
  assert.equal(answer.to, to);
  assert.deepEqual(s.rows(), EMPTY);
  assert.equal(await p.principal(), null);
}
const WAYS_BACK = {
  'cancelled at Google': ['cancelled', (p, links) => links.Cancel],
  'no state': ['failed', (p, links) => links['Made-up person 1'].replace(/state=[^&]*&?/, '')],
  'a wrong state': ['failed', (p, links) => links['Made-up person 1'].replace(/state=./, 'state=!')],
  'a cancel with a wrong state': ['failed', () => '?error=access_denied&state=x'],
  'two states': ['failed', (p, links) => `${links['Made-up person 1']}&state=x`],
  'no code': ['failed', (p, links) => links['Made-up person 1'].replace(/&?code=[^&]*/, '')],
  'a code that Google did not give': ['failed', (p, links) => links['Made-up person 1'].replace(/code=[^&]*/, 'code=x')],
  'another issuer': ['failed', (p, links) => `${links['Made-up person 1']}&iss=https%3A%2F%2Fexample.com`],
  'a state that was never started here': ['late', (p, links) => { p.jar.clear(); return links['Made-up person 1']; }],
  'too late': ['late', (p, links, s) => { s.clock.now += 10 * MINUTE; return links['Made-up person 1']; }],
  'too late, with a browser that keeps the cookie': ['late', (p, links, s) => { s.clock.now += 10 * MINUTE; for (const c of p.jar.values()) c.until = Infinity; return links['Made-up person 1']; }],
};
for (const [name, [why, change]] of Object.entries(WAYS_BACK)) {
  test(`nobody is signed in: ${name}`, async (t) => {
    const s = await service(t);
    const p = s.browser();
    const links = await p.atGoogle();
    await nobody(s, p, await p.comeBack(change(p, links, s)), `/#signin.${why}`);
  });
}

test('nobody is signed in: the code of another attempt, also with the state of this one', async (t) => {
  const s = await service(t);
  const [p, other] = [s.browser(), s.browser()];
  const code = new URLSearchParams((await other.atGoogle())['Made-up person 2']).get('code');
  const query = (await p.atGoogle())['Made-up person 1'].replace(/code=[^&]*/, `code=${code}`);
  await nobody(s, p, await p.comeBack(query), '/#signin.failed');
});

test('nobody is signed in: the same way back a second time', async (t) => {
  const s = await service(t);
  const p = s.browser();
  const query = (await p.atGoogle())['Made-up person 1'];
  assert.equal((await p.comeBack(query)).to, '/#confirm');
  assert.equal((await p.comeBack(query)).to, '/#signin.late');
  assert.equal(s.rows().started_sign_ups.length, 1);
});

const later = (c, seconds) => ({ ...c, exp: c.exp + seconds, iat: c.iat + seconds });
const TOKENS = {
  'a wrong nonce': (c) => ({ ...c, nonce: 'x' }),
  'no nonce': ({ nonce, ...c }) => c,
  'a wrong issuer': (c) => ({ ...c, iss: 'https://example.com' }),
  'a token for another app': (c) => ({ ...c, aud: 'other' }),
  'a token that has ended': (c) => later(c, -7200),
  'no sub': ({ sub, ...c }) => c,
  'an empty sub': (c) => ({ ...c, sub: '' }),
  'a sub that is too long': (c) => ({ ...c, sub: '1'.repeat(256) }),
};
for (const [name, claims] of Object.entries(TOKENS)) {
  test(`nobody is signed in: ${name}`, async (t) => {
    const s = await service(t);
    s.madeUp.wrong.claims = claims;
    const p = s.browser();
    await nobody(s, p, await p.choose(1), '/#signin.failed');
    assert.equal(s.logs.at(-1).outcome, 'FAILED', 'refused by the check, not by the database');
  });
}

test('nobody is signed in: Google can’t be reached, breaks, or answers something else', async (t) => {
  const s = await service(t);
  const p = s.browser();
  for (const [token, to] of [
    [(response) => response.writeHead(503).end(), '/#signin.unreachable'],
    [(response) => response.destroy(), '/#signin.unreachable'],
    [(response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<p>Sign in to this Wi-Fi'), '/#signin.failed'],
    [(response) => response.writeHead(302, { location: `${ORIGIN}/` }).end(), '/#signin.failed'],
    [(response) => response.writeHead(200, { 'content-type': 'application/json' }).end('{"access_token":"x","token_type":"Bearer"}'), '/#signin.failed'],
  ]) {
    s.madeUp.wrong.token = token;
    await nobody(s, p, await p.choose(1), to);
  }
});

test('without a Google that is set up, sign-in says that it is not available', async (t) => {
  const s = await service(t, { google: null });
  const p = s.browser();
  for (const route of ['GET /v1/sign-in', 'GET /v1/sign-in/return']) {
    const { to, set } = await p.ask(route, { query: '?code=x&state=y' });
    assert.deepEqual([to, set], ['/#signin.unavailable', []]);
  }
});

test('no address in a request changes where sign-in leads', async (t) => {
  const s = await service(t);
  const p = s.browser();
  const query = '?next=https://evil.example&redirect_uri=https://evil.example&return_to=//evil.example';
  const { to } = await p.ask('GET /v1/sign-in', { query, headers: { host: 'evil.example', 'x-forwarded-host': 'evil.example', referer: 'https://evil.example/' } });
  assert.ok(to.startsWith(`${s.madeUp.url}/auth?`) && !to.includes('evil'));
  const back = await p.comeBack(`${(await p.atGoogle())['Made-up person 1']}&next=https://evil.example`);
  assert.equal(back.to, '/#confirm');
});

// ---- Signing up
test('Continue is refused without the tick, with an unknown time zone, or with anything else, and the person can try again', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.choose(1);
  const before = s.rows();
  const name = 'Blue Lantern';
  for (const body of [
    { consent: true, zone: 'Europe/London', name }, { adult: false, consent: true, zone: 'Europe/London', name }, { adult: 'true', consent: true, zone: 'Europe/London', name }, { adult: 1, consent: true, zone: 'Europe/London', name },
    { adult: true, zone: 'Europe/London', name }, { adult: true, consent: false, zone: 'Europe/London', name }, { adult: true, consent: true, name }, { adult: true, consent: true, zone: 'Mars/Phobos', name }, { adult: true, consent: true, zone: '+01:00', name }, { adult: true, consent: true, zone: '', name }, { adult: true, consent: true, zone: 5, name },
    { adult: true, consent: true, zone: 'Europe/London' }, { adult: true, consent: true, zone: 'Europe/London', name, born: 1990 }, { adult: true, consent: true, zone: 'Europe/London', name, for: 5 }, null, [], 'x', '{', 'x'.repeat(1001),
  ]) {
    const { status, body: said, set } = await p.agree(body);
    assert.deepEqual([status, said.code, set], [400, 'VALIDATION_FAILED', []], JSON.stringify(body));
  }
  assert.deepEqual(s.rows(), before);
  assert.equal((await p.agree()).status, 201);
});

test('I am under 18 leaves nothing in the database, and nothing to continue with', async (t) => {
  const s = await service(t);
  const [p, tab] = [s.browser(), s.browser()];
  await tab.choose(1);
  await p.choose(1);
  assert.equal((await p.tooYoung()).status, 200);
  assert.deepEqual(s.rows(), EMPTY);
  for (const b of [p, tab]) assert.deepEqual([(await b.agree()).body.code, await b.principal()], ['SIGN_UP_ENDED', null]);
  assert.deepEqual(s.rows(), EMPTY);
});

test('an 18+ screen left open answers only for its own person, not for the next new one on the same browser', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.choose(1);
  const old = p.leaveOpen();
  await p.choose(2);
  const refused = await old.agree();
  assert.deepEqual([refused.status, refused.body.code, refused.set], [401, 'SIGN_UP_ENDED', []]);
  assert.deepEqual(s.rows().accounts, []);
  assert.deepEqual([(await old.tooYoung()).status, s.rows().started_sign_ups.map((r) => r.sub)], [200, [PEOPLE[1].sub]]);
  assert.equal((await p.agree()).status, 201);
  assert.equal(s.rows().sign_in_identities[0].sub, PEOPLE[1].sub);
  assert.equal(s.rows().accounts[0].zone, 'Europe/London');
});

test('the app can tell the account that its own Continue made from every other', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.choose(1);
  const name = p.jar.get('__Host-sign-up').value;
  await p.agree();
  assert.equal(s.rows().accounts[0].ref, await accountOf(nameOf(await hashToken(name))));
});

test('somebody who leaves at the 18+ screen: refused once it has ended, and gone at the next sign-in of anybody', async (t) => {
  for (const next of [(b) => b.ask('GET /v1/sign-in'), (b) => b.comeBack('?state=x')]) {
    const s = await service(t);
    const p = s.browser();
    await p.choose(1);
    s.clock.now += 15 * MINUTE;
    for (const c of p.jar.values()) c.until = Infinity;
    assert.equal((await p.agree()).body.code, 'SIGN_UP_ENDED');
    assert.equal(s.rows().started_sign_ups.length, 1);
    await next(s.browser());
    assert.deepEqual(s.rows(), EMPTY);
  }
});

test('two presses of Continue at once, and two tabs or devices, make one account', async (t) => {
  const s = await service(t);
  const [p, other] = [s.browser(), s.browser()];
  await p.choose(1);
  await other.choose(1);
  const twice = await Promise.all([p.agree(), p.agree()]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [201, 401]);
  assert.deepEqual(twice.find((r) => r.status === 401).set, [], 'the loser does not sign the winner out');
  assert.ok(await p.principal());
  assert.equal((await other.agree()).body.code, 'SIGN_UP_ENDED');
  assert.equal((await other.choose(1)).to, '/#home');
  assert.deepEqual([s.rows().accounts.length, s.rows().sign_in_identities.length, s.rows().sessions.length], [1, 1, 2]);
});

test('an account made between the look and the save: the person is signed in to it, not to a second one', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.choose(1);
  s.sqlite.prepare("INSERT INTO accounts (id, zone, created_at, ref) VALUES ('first', 'UTC', 0, 'ref')").run();
  s.sqlite.prepare("INSERT INTO sign_in_identities VALUES (?, 'first')").run(PEOPLE[0].sub);
  assert.equal((await p.agree()).status, 201);
  assert.deepEqual(await p.principal(), { accountId: 'first' });
  assert.deepEqual([s.rows().accounts.length, s.rows().started_sign_ups], [1, []]);
});

test('a failure at any step of making the account keeps nothing of it, and the person can try again', async (t) => {
  let fail = null; // the next save fails after this many steps, and only that one
  const wrap = (db) => ({ ...db, batch: (statements) => {
    const now = fail === null ? statements : [...statements.slice(0, fail), ['SELECT * FROM nowhere']];
    fail = null;
    return db.batch(now);
  } });
  const s = await service(t, { wrap });
  const p = s.browser();
  await p.choose(1);
  const before = s.rows();
  for (let step = 0; step < 6; step += 1) {
    fail = step;
    assert.deepEqual([(await p.agree()).body.code, s.rows()], ['INTERNAL', before]);
  }
  assert.equal((await p.agree()).status, 201);
});

// ---- Staying signed in
test('a session is renewed when the app is opened, at most once a day, and ends 90 days after the last time', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.signIn();
  const before = s.rows();
  const again = await p.ask('GET /v1/session');
  assert.deepEqual([again.set, s.rows()], [[], before], 'nothing is written the second time on one day');

  s.clock.now += 89 * DAY;
  const opened = await p.ask('GET /v1/session');
  assert.match(opened.set[0], /^__Host-session=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=7776000$/);
  const [{ renewed_day: renewed, ends_day: ends, created_day: created }] = s.rows().sessions;
  assert.deepEqual([created, renewed, ends], [day(NOW), day(NOW + 89 * DAY), day(NOW + 179 * DAY)]);

  s.clock.now += 90 * DAY;
  for (const c of p.jar.values()) c.until = Infinity;
  assert.equal((await p.ask('GET /v1/session')).status, 401);
  assert.equal(await p.principal(), null);
  await s.browser().ask('GET /v1/sign-in');
  assert.equal(s.rows().sessions.length, 0, 'an ended session is gone at the next sign-in of anybody');
});

test('a session made when they lasted 400 days ends 90 days after it was last used', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.signIn();
  s.sqlite.prepare('UPDATE sessions SET ends_day = ?').run(day(NOW + 400 * DAY)); // as one made before the change
  for (const c of p.jar.values()) c.until = Infinity;

  s.clock.now += 89 * DAY;
  assert.notEqual(await p.principal(), null, 'used 89 days ago');
  assert.equal(s.rows().sessions.length, 1);

  s.clock.now += DAY;
  assert.equal(await p.principal(), null, 'not used for 90 days');
  assert.equal((await p.ask('GET /v1/session')).status, 401);
  await s.browser().ask('GET /v1/sign-in');
  assert.equal(s.rows().sessions.length, 0, 'and it is removed, although its own last day is far off');
});

test('a session is refused when changed by one character, or copied from the database', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.signIn();
  const { value } = p.jar.get(SESSION);
  for (const wrong of [`${value[0] === 'A' ? 'B' : 'A'}${value.slice(1)}`, value.slice(1), `${value}A`, value.toLowerCase(), s.rows().sessions[0].token_hash, '']) {
    p.jar.get(SESSION).value = wrong;
    assert.equal(await p.principal(), null, wrong);
    assert.equal((await p.ask('GET /v1/session')).status, 401);
  }
});

test('a sign-in never takes over a session that was there before, and ends it', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.signIn(1);
  const old = p.jar.get(SESSION).value;
  const thief = s.browser();
  thief.jar.set(SESSION, { value: old, until: Infinity });
  assert.ok(await thief.principal());
  await p.signIn(1);
  assert.notEqual(p.jar.get(SESSION).value, old);
  assert.equal(await thief.principal(), null);

  // Also when the next person on this device is new: the last one is signed out before the 18+ screen.
  await p.choose(2);
  assert.equal(await p.principal(), null);
  assert.equal(s.rows().sessions.length, 0);
});

// ---- Signing out
test('signing out ends this session on the server, at once, and no other', async (t) => {
  const s = await service(t);
  const [p, phone] = [s.browser(), s.browser()];
  const { account } = await p.signIn();
  await phone.signIn();
  const copy = p.jar.get(SESSION).value;
  const { status, set } = await p.ask('POST /v1/sign-out', { headers: { 'x-account': account } });
  assert.deepEqual([status, set], [200, [`${SESSION}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`]]);
  p.jar.set(SESSION, { value: copy, until: Infinity });
  assert.equal(await p.principal(), null);
  assert.ok(await phone.principal());
  assert.equal((await p.ask('POST /v1/sign-out', { headers: { 'x-account': account } })).status, 200, 'again, after an answer that was lost');
});

test('signing out on all devices ends every session of this person, and of nobody else', async (t) => {
  const s = await service(t);
  const [p, phone, other] = [s.browser(), s.browser(), s.browser()];
  const { account } = await p.signIn(1);
  await phone.signIn(1);
  await other.signIn(2);
  assert.equal((await p.ask('POST /v1/sign-out/everywhere', { headers: { 'x-account': account } })).status, 200);
  assert.deepEqual([await p.principal(), await phone.principal()], [null, null]);
  assert.ok(await other.principal());
  assert.equal((await phone.ask('POST /v1/sign-out/everywhere', { headers: { 'x-account': account } })).status, 401, 'it can’t be said to be done by somebody who is signed out');
});

test('an old tab of one person can’t sign out another, in either way', async (t) => {
  const s = await service(t);
  const p = s.browser();
  const { account: first } = await p.signIn(1);
  await p.signIn(2);
  const before = s.rows();
  for (const route of ['POST /v1/sign-out', 'POST /v1/sign-out/everywhere']) {
    for (const headers of [{ 'x-account': first }, {}, { 'x-account': '' }]) {
      const { status, body, set } = await p.ask(route, { headers });
      assert.deepEqual([status, body.code, set], [401, 'UNAUTHENTICATED', []]);
    }
  }
  assert.deepEqual(s.rows(), before);
});

// ---- Other websites, faults and settings
test('a change is taken only from the app’s own address and as JSON', async (t) => {
  const s = await service(t);
  const p = s.browser();
  const { account } = await p.signIn(1);
  const q = s.browser();
  await q.choose(2);
  const before = s.rows();
  for (const wrong of [{ origin: 'https://evil.example' }, { origin: null }, { origin: 'null' }, { origin: 'http://example.com' }, { origin: `${ORIGIN}.evil.example` }, { 'content-type': 'text/plain' }, { 'content-type': null }, { 'content-type': 'text/plain; application/json' }]) {
    for (const [b, route, body] of [[q, 'POST /v1/sign-up', { adult: true, consent: true, zone: 'UTC', name: 'Blue Lantern' }], [q, 'POST /v1/sign-up/under-18'], [p, 'POST /v1/me/name', { name: 'Other' }], [p, 'POST /v1/sign-out'], [p, 'POST /v1/sign-out/everywhere']]) {
      const { status, body: said, set } = await b.ask(route, { body, headers: { 'x-account': account, ...wrong } });
      assert.deepEqual([status, said.code, set], [403, 'NOT_FROM_THE_APP', []], `${route} ${JSON.stringify(wrong)}`);
    }
  }
  assert.deepEqual(s.rows(), before);
  assert.equal((await p.ask('POST /v1/sign-out', { headers: { 'x-account': account, 'content-type': 'application/json; charset=utf-8' } })).status, 200);
});

test('a fault of the database signs nobody in or out, and says so', async (t) => {
  let broken = false;
  const stop = (work) => (...a) => { if (broken) throw new Error('a private detail'); return work(...a); };
  const s = await service(t, { wrap: (db) => ({ all: async (...a) => stop(db.all)(...a), batch: async (...a) => stop(db.batch)(...a) }) });
  const p = s.browser();
  const { account } = await p.signIn();
  const links = await p.atGoogle();
  broken = true;
  assert.equal((await p.ask('GET /v1/sign-in')).to, '/#signin.failed');
  assert.equal((await p.comeBack(links['Made-up person 1'])).to, '/#signin.failed');
  for (const route of ['GET /v1/session', 'POST /v1/sign-out', 'POST /v1/sign-out/everywhere']) {
    const { status, set } = await p.ask(route, { headers: { 'x-account': account } });
    assert.deepEqual([status, set], [500, []]);
  }
  broken = false;
  assert.ok(await p.principal());
  assert.ok(!JSON.stringify(s.logs).includes('private'));
});

test('no answer may be kept by a browser or a server in between', async (t) => {
  const s = await service(t);
  const p = s.browser();
  const { account } = await p.signIn();
  for (const route of Object.keys(s.routes)) {
    const { headers } = await p.ask(route, { headers: { 'x-account': account } });
    assert.equal(headers.get('cache-control'), 'private, no-store', route);
    if (route.startsWith('GET /v1/sign-in')) assert.equal(headers.get('referrer-policy'), 'no-referrer', 'the code in the address goes nowhere else');
  }
});

test('it does not start until every setting is given', () => {
  for (const name of Object.keys(TEST_SETTINGS)) {
    for (const value of [undefined, '[TBD]', 0, '']) assert.throws(() => createSignIn({ settings: { ...TEST_SETTINGS, [name]: value } }), new RegExp(name));
  }
  assert.throws(() => createSignIn({ settings: { ...TEST_SETTINGS, OTHER: 1 } }), /unknown setting: OTHER/);
});
