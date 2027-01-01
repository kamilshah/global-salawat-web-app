// The operator's page on the server (#165 part 6): who gets in, what it tells, and dealing with a report. Made-up people only.
// SQLite here, D1's engine in `npm run test:d1`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, MINUTE } from '../signin/lib/service.mjs';
import { people, said } from '../groups/lib/people.mjs';

const CODE = 'made-up-operator-code-for-tests';
const CLOSED = [404, 'NOT_FOUND'];
const ASKED = [403, 'OPERATOR_CODE'];
const LOCKED = [429, 'OPERATOR_LOCKED'];
const ROUTES = [['GET', 'reports'], ['POST', 'enter', { code: CODE }], ['POST', 'deal', { report: 'x', why: 'Made-up reason' }]];

/** One is the operator. Two owns "Blue Garden" with three in it, who has reported two. */
async function desk(t, { code = CODE, listed = true } = {}) {
  const operator = { accounts: [], code };
  const logs = [];
  const s = await people(t, 3, { operator, log: (line) => logs.push(line) });
  const [one, two, three] = s.everybody;
  if (listed) operator.accounts.push(one.account);
  const { body: { group } } = await two.post('create', { key: crypto.randomUUID(), name: 'Blue Garden', about: 'Made-up purpose', agreed: true });
  await three.join(await two.link(group));
  const member = (await three.page(group)).members.find((m) => !m.you).member;
  const report = (body = {}) => three.post('report', { group, key: crypto.randomUUID(), subject: 'MEMBER', member, reason: 'ABUSE', words: 'Secret made-up words', ...body });
  await report();
  const ask = (p, method, name, body, headers = {}) => p.ask(`${method} /v1/operator/${name}`, { headers: { 'x-account': p.account, ...headers }, body });
  const enter = (p = one, given = CODE) => ask(p, 'POST', 'enter', { code: given });
  const read = async () => (await ask(one, 'GET', 'reports')).body.reports;
  const deal = (id, why = 'Made-up reason') => ask(one, 'POST', 'deal', { report: id, why });
  return { ...s, logs, operator, one, two, three, group, member, report, ask, enter, read, deal };
}
const today = (s) => new Date(s.clock.now).toISOString().slice(0, 10);

test('only a listed account gets in, and only with the code', async (t) => {
  const s = await desk(t);
  for (const [method, name, body] of ROUTES) assert.deepEqual(said(await s.ask(s.two, method, name, body)), CLOSED, name);
  for (const [method, name, body] of ROUTES.filter(([, n]) => n !== 'enter')) assert.deepEqual(said(await s.ask(s.one, method, name, body)), ASKED, name);
  for (const wrong of ['', 'x', `${CODE}x`]) assert.deepEqual(said(await s.enter(s.one, wrong)), ASKED);
  assert.equal(said(await s.ask(s.one, 'POST', 'enter', { code: 7 }))[0], 400);
  assert.deepEqual(said(await s.ask(s.one, 'POST', 'enter', { code: CODE }, { origin: 'https://example.org' })), [403, 'NOT_FROM_THE_APP']);
  assert.equal((await s.enter()).status, 200);
  assert.equal((await s.ask(s.one, 'GET', 'reports')).status, 200);
  s.operator.accounts.length = 0;
  for (const [method, name, body] of ROUTES) assert.deepEqual(said(await s.ask(s.one, method, name, body)), CLOSED, `${name}, not listed any more`);
});

test('without a setting, or with a code that is too short, nobody gets in', async (t) => {
  for (const code of [null, '', 'short-code']) {
    const s = await desk(t, { code });
    assert.deepEqual(said(await s.enter(s.one, code ?? 'null')), CLOSED, String(code));
  }
  const s = await people(t, 1);
  assert.deepEqual(said(await s.everybody[0].ask('POST /v1/operator/enter', { headers: { 'x-account': s.everybody[0].account }, body: { code: CODE } })), CLOSED);
});

test('a visit ends after half an hour, and is worth nothing to another sign-in, account or code', async (t) => {
  const s = await desk(t);
  await s.enter();
  const pass = s.one.jar.get('__Host-operator');
  s.clock.now += 29 * MINUTE;
  assert.equal((await s.ask(s.one, 'GET', 'reports')).status, 200);
  s.clock.now += 2 * MINUTE;
  s.one.jar.set('__Host-operator', { ...pass, until: Infinity }); // a browser that keeps it longer than it was told
  assert.deepEqual(said(await s.ask(s.one, 'GET', 'reports')), ASKED);

  await s.enter();
  const fresh = { ...s.one.jar.get('__Host-operator'), until: Infinity };
  s.operator.accounts.push(s.two.account);
  s.two.jar.set('__Host-operator', fresh);
  assert.deepEqual(said(await s.ask(s.two, 'GET', 'reports')), ASKED, 'another account');
  await s.one.signIn(1);
  s.one.jar.set('__Host-operator', fresh);
  assert.deepEqual(said(await s.ask(s.one, 'GET', 'reports')), ASKED, 'another sign-in');
  await s.enter();
  s.operator.code = `${CODE}-new`;
  assert.deepEqual(said(await s.ask(s.one, 'GET', 'reports')), ASKED, 'a new code');
});

test('after five wrong tries in an hour even the right code is refused, until the next hour', async (t) => {
  const s = await desk(t);
  s.clock.now = Math.ceil(s.clock.now / (60 * MINUTE)) * 60 * MINUTE;
  for (let i = 0; i < 4; i += 1) assert.deepEqual(said(await s.enter(s.one, 'wrong')), ASKED);
  assert.equal((await s.enter()).status, 200, 'the right one starts the counting again');
  for (let i = 0; i < 5; i += 1) assert.deepEqual(said(await s.enter(s.one, 'wrong')), ASKED);
  for (const code of ['wrong', CODE]) assert.deepEqual(said(await s.enter(s.one, code)), LOCKED);
  s.operator.accounts.push(s.two.account);
  assert.equal((await s.enter(s.two)).status, 200, 'another operator');
  s.clock.now += 60 * MINUTE;
  assert.equal((await s.enter()).status, 200);
});

test('a report is told with what it said and what there is now, and with no count, account or sign-in', async (t) => {
  const s = await desk(t);
  await s.two.count(4321, s.group);
  await s.two.post('about', { group: s.group, about: 'Harmless', from: 'Made-up purpose' });
  await s.enter();
  const [{ report, ...told }] = await s.read();
  const members = [{ name: 'Blue Lantern', owner: false }, { name: 'Blue Lantern', owner: true }];
  assert.deepEqual({ ...told, now: { ...told.now, members: told.now.members.map(({ member, ...m }) => m).sort((a, b) => a.owner - b.owner) } }, {
    day: today(s), subject: 'MEMBER', reason: 'ABUSE', words: 'Secret made-up words', reporter: 'Blue Lantern', member: s.member,
    then: { group: 'Blue Garden', about: 'Made-up purpose', name: 'Blue Lantern' }, now: { name: 'Blue Garden', about: 'Harmless', members }, dealt_day: null, dealt_why: null,
  });
  assert.equal(typeof report, 'string');
  const text = JSON.stringify(await s.read());
  const subs = s.rows().sign_in_identities.map((r) => r.sub);
  assert.doesNotMatch(text, /(?<![0-9a-f])4321(?![0-9a-f])/, 'the count; an id, which is made at random, can hold these digits');
  for (const secret of [...s.everybody.flatMap((p) => [p.id, p.account]), ...subs.map((sub) => JSON.stringify(sub))]) assert.ok(!text.includes(secret), secret);
});

test('what was deleted is not told, and a report about it still is', async (t) => {
  const s = await desk(t);
  await s.two.post('delete', { group: s.group, agreed: true });
  for (const p of [s.two, s.three]) assert.equal((await p.remove()).status, 200);
  await s.enter();
  const [{ report, day, ...told }] = await s.read();
  assert.deepEqual(told, { subject: 'MEMBER', reason: 'ABUSE', words: null, reporter: null, member: null, then: { group: null, about: null, name: null }, now: null, dealt_day: null, dealt_why: null });
});

test('dealing with a report needs a reason, is done once, and puts it after those that wait', async (t) => {
  const s = await desk(t);
  s.clock.now += DAY;
  await s.report({ reason: 'PRIVATE' });
  await s.enter();
  const [first, second] = await s.read();
  assert.deepEqual([first.reason, second.reason], ['ABUSE', 'PRIVATE'], 'the oldest first');
  for (const why of ['', ' ', 'x'.repeat(501), 7]) assert.deepEqual(said(await s.deal(first.report, why)), [400, 'VALIDATION_FAILED']);
  assert.deepEqual(said(await s.deal('none')), CLOSED);
  assert.equal((await s.deal(first.report, ' Looked at ')).status, 200);
  assert.equal((await s.deal(first.report, 'Looked at')).status, 200, 'sent again after a lost answer');
  assert.deepEqual(said(await s.deal(first.report, 'Something else')), [409, 'REPORT_DEALT']);
  assert.deepEqual((await s.read()).map((r) => [r.reason, r.dealt_day, r.dealt_why]), [['PRIVATE', null, null], ['ABUSE', today(s), 'Looked at']]);
});

test('a report goes 90 days after it was dealt with, and never before', async (t) => {
  const s = await desk(t);
  await s.report({ reason: 'PRIVATE' });
  await s.enter();
  await s.deal((await s.read()).find((r) => r.reason === 'ABUSE').report);
  const left = async (days) => { s.clock.now += days * DAY; await s.clean(); return s.all('SELECT reason FROM reports').map((r) => r.reason).sort(); };
  assert.deepEqual(await left(89), ['ABUSE', 'PRIVATE']);
  assert.deepEqual(await left(1), ['PRIVATE']);
  assert.deepEqual(await left(1000), ['PRIVATE']);
  assert.throws(() => s.sqlite.exec('DELETE FROM reports'), /REPORT_WAITS/);
});

test('nothing of a report, a reason or the code is logged, and an operator can delete their account', async (t) => {
  const s = await desk(t);
  await s.enter(s.one, 'wrong-made-up-code');
  await s.enter();
  await s.deal((await s.read())[0].report);
  await s.enter(s.one, 'wrong-made-up-code');
  assert.ok(s.logs.some((l) => l.event === 'operator-deal'));
  for (const line of s.logs) assert.ok(Object.values(line).every((v) => typeof v === 'number' || /^[A-Z_]+$|^[a-z-]+$/.test(v)), JSON.stringify(line));
  assert.equal((await s.one.remove()).status, 200);
  assert.deepEqual(s.all('SELECT * FROM operator_tries'), []);
});
