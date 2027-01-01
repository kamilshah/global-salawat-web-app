// Taking consent back without deleting the account (#165 Q1, as the Owner changed it on 1 Jan 2027): one request stops counting and
// leaves the groups; the account goes after 14 days unless the person agrees again. Synthetic data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY, people, said } from './lib/people.mjs';

const MISSING = [403, 'CONSENT_MISSING'];
const headersOf = (p) => ({ headers: { 'x-account': p.account } });
const takeBack = (p, body = {}) => p.ask('POST /v1/consent/withdraw', { ...headersOf(p), body });
const agree = (p) => p.ask('POST /v1/consent', { ...headersOf(p), body: { agreed: true } });
const session = async (p) => (await p.ask('GET /v1/session', headersOf(p))).body;
const members = (s, group) => s.all('SELECT account_id FROM group_members WHERE group_id = ? ORDER BY joined_day, rowid', group).map((m) => m.account_id);
const refOf = (s, p, group) => s.all('SELECT ref FROM group_members WHERE account_id = ? AND group_id = ?', p.id, group)[0].ref;
const states = (s) => s.all('SELECT id FROM accounts').map((a) => a.id);

test('one request stops counting and leaves the groups, and the person can still read, correct and copy', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody;
  const group = await one.create();
  await two.join(await one.link(group));
  const mine = await two.count(5, group);
  assert.deepEqual([(await session(two)).can_withdraw, (await session(two)).deleted_after], [true, undefined]);
  const until = new Date(s.clock.now + 14 * DAY).toISOString();
  const done = await takeBack(two);
  assert.deepEqual([done.status, done.body], [200, { deleted_after: until }]);
  assert.deepEqual(members(s, group), [one.id]);
  assert.deepEqual(said(await two.send(two.submission(1))), MISSING);
  const told = await session(two);
  assert.deepEqual([told.consented, told.can_withdraw, told.deleted_after], [false, false, until]);
  assert.equal((await two.correct(mine, 2)).status, 201);
  const copy = await two.get('/v1/me/history');
  assert.deepEqual([copy.status, copy.body.lifetime_units, copy.body.days.map((d) => d.units)], [200, 3, [3]]);
  s.clock.now += DAY; // sent again after a lost answer: the days don't start anew
  assert.deepEqual((await takeBack(two)).body, { deleted_after: until });
  assert.equal((await one.page(group)).total_units, 3, 'the others see it from the next day on (#184)');
  assert.equal((await session(one)).consented, true);
});

test('it can be taken back only by the person, from the app, and only what was given', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody;
  assert.deepEqual(said(await one.ask('POST /v1/consent/withdraw', { headers: { 'x-account': two.account }, body: {} })), [401, 'UNAUTHENTICATED']);
  assert.deepEqual(said(await one.ask('POST /v1/consent/withdraw', { headers: { 'x-account': one.account, origin: 'https://example.org' }, body: {} })), [403, 'NOT_FROM_THE_APP']);
  assert.deepEqual(said(await takeBack(one, { more: 1 })), [400, 'VALIDATION_FAILED']);
  assert.equal(s.all('SELECT * FROM consents WHERE withdrawn_at IS NOT NULL').length, 0);
  s.sqlite.prepare('DELETE FROM consents WHERE account_id = ?').run(one.id);
  assert.equal((await session(one)).can_withdraw, false);
  assert.deepEqual(said(await takeBack(one)), [400, 'VALIDATION_FAILED']);
  s.sqlite.prepare("INSERT INTO consents (account_id, agreed_at, words_version) VALUES (?, 5, 'older')").run(one.id);
  assert.equal((await session(one)).can_withdraw, true);
  assert.equal((await takeBack(one)).status, 200, 'also what was agreed to in older words');
});

test('after 14 days the account goes, unless the person has agreed again', async (t) => {
  const s = await people(t, 3);
  const [one, two, three] = s.everybody;
  await one.count(5);
  await takeBack(one);
  await takeBack(two);
  s.clock.now += 14 * DAY - 1;
  await s.deletion.goOnAll();
  assert.equal(states(s).length, 3);
  assert.equal((await agree(two)).status, 200);
  assert.deepEqual([(await session(two)).consented, (await session(two)).deleted_after], [true, undefined]);
  s.clock.now += 1;
  await s.deletion.goOnAll();
  assert.deepEqual(states(s).sort(), [two.id, three.id].sort());
  assert.equal((await one.ask('GET /v1/session', headersOf(one))).status, 410);
  assert.equal(s.all('SELECT * FROM consents WHERE account_id = ?', one.id).length, 0);
  assert.equal((await two.send(two.submission(1))).status, 201);
  await takeBack(two); // the days start from the last time
  s.clock.now += 13 * DAY;
  await s.deletion.goOnAll();
  assert.equal(states(s).length, 2);
});

test('an only owner leaves all other groups at once, and this one when they hand it over', async (t) => {
  const s = await people(t, 3);
  const [one, two, three] = s.everybody;
  const mine = await one.create('Mine');
  const shared = await two.create('Shared');
  await two.join(await one.link(mine));
  for (const p of [one, three]) await p.join(await two.link(shared));
  await two.post('member', { group: shared, member: refOf(s, one, shared), owner: true, may_invite: null });
  assert.equal((await takeBack(one)).status, 200);
  assert.deepEqual([members(s, mine), members(s, shared)], [[one.id, two.id], [two.id, three.id]]);
  assert.deepEqual(said(await one.send(one.submission(5, mine))), MISSING);
  assert.equal((await one.post('member', { group: mine, member: refOf(s, two, mine), owner: true, may_invite: null })).status, 200);
  assert.deepEqual(members(s, mine), [two.id]);
  assert.deepEqual(s.all('SELECT role FROM group_members WHERE group_id = ?', mine), [{ role: 'OWNER' }]);
});

test('who has not taken it back stays when they make another owner', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody;
  const group = await one.create();
  await two.join(await one.link(group));
  await takeBack(one);
  await agree(one);
  assert.equal((await one.post('member', { group, member: refOf(s, two, group), owner: true, may_invite: null })).status, 200);
  assert.deepEqual(members(s, group), [one.id, two.id]);
});

test('a group that is still only theirs after 14 days is deleted with the account, and what others counted stays theirs', async (t) => {
  const s = await people(t, 3);
  const [one, two, three] = s.everybody;
  const [group, other] = [await one.create(), await three.create()];
  await two.join(await one.link(group));
  await two.count(4, group);
  await takeBack(one);
  s.clock.now += 14 * DAY;
  await s.deletion.goOnAll();
  assert.deepEqual(states(s).sort(), [two.id, three.id].sort());
  assert.deepEqual(s.all('SELECT id FROM groups'), [{ id: other }]);
  assert.equal(await two.lifetime(), 4);
});

test('agreeing just before the account would go keeps the account and the group', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody; // the second is in no group
  const group = await one.create();
  for (const p of [one, two]) await takeBack(p);
  s.clock.now += 14 * DAY;
  s.between.act = async () => { for (const p of [one, two]) await agree(p); };
  await s.deletion.goOnAll();
  assert.deepEqual([states(s).sort(), members(s, group)], [[one.id, two.id].sort(), [one.id]]);
  for (const p of [one, two]) assert.equal((await session(p)).consented, true);
});

test('a count or a joining that was let in just before is not stored', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody;
  const token = await one.link(await one.create());
  s.between.act = () => takeBack(two);
  assert.deepEqual(said(await two.send(two.submission(5))), MISSING);
  await agree(two);
  s.between.act = () => takeBack(two);
  assert.deepEqual(said(await two.join(token)), MISSING);
  assert.deepEqual([s.all('SELECT * FROM ledger').length, s.all('SELECT * FROM group_members').length], [0, 1]);
});
