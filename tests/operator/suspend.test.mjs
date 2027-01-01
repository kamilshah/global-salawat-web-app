// An operator suspends an account and lifts it again, and deletes a group (#165 part 6). Made-up people only.
// SQLite here, D1's engine in `npm run test:d1`.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { localDatabase } from '../../src/db/local.mjs';
import { createDeletion } from '../../src/deletion/steps.mjs';
import { DAY, said } from '../groups/lib/people.mjs';
import { desk } from './lib/desk.mjs';

const SUSPENDED = [403, 'ACCOUNT_SUSPENDED'];
const today = (s) => new Date(s.clock.now).toISOString().slice(0, 10);
const notices = async (p) => (await p.get('/v1/groups')).body.notices;
const of = (s) => ({ group: null, day: today(s), why: 'Made-up reason', lifted_day: null, lifted_why: null });

/** As desk, with three, who has counted 5 for the group and 2 for themselves, as the one to suspend. */
async function ready(t) {
  const s = await desk(t);
  await s.enter();
  const who = (await s.two.page(s.group)).members.find((m) => !m.you).member;
  const counted = await s.three.count(5, s.group);
  await s.three.count(2);
  const suspend = (more) => s.act('ACCOUNT_SUSPENDED', { member: who, ...more });
  const lifted = async () => s.lift((await s.ask(s.one, 'GET', 'reports')).body.measures.find((m) => m.kind === 'ACCOUNT_SUSPENDED').measure);
  return { ...s, who, counted, suspend, lifted };
}

test('a suspended person is out of their groups, is told why, and can only read what they counted and delete their account', async (t) => {
  const s = await ready(t);
  const open = (await s.two.post('create', { key: crypto.randomUUID(), name: 'Open group', agreed: true, public: true })).body.group;
  const token = await s.two.link(s.group);
  assert.equal((await s.suspend()).status, 200);
  assert.equal((await s.two.page(s.group)).members.length, 1);

  const p = s.three;
  const headers = { 'x-account': p.account };
  assert.deepEqual((await p.get('/v1/groups')).body, { groups: [], notices: [{ kind: 'ACCOUNT_SUSPENDED', ...of(s) }] });
  assert.equal((await p.ask('GET /v1/session')).body.suspended, true);
  assert.equal(await p.lifetime(), 7);
  assert.equal((await p.ask('GET /v1/me/entries', { headers, query: `?date=${today(s)}` })).body.entries.length, 2);

  for (const answer of [
    await p.send(p.submission(1)), await p.correct(s.counted, 1), await p.join(token), await p.post('look', { token }), await p.post('join-public', { group: open, agreed: true }),
    await p.post('create', { key: crypto.randomUUID(), name: 'Another', agreed: true }), await p.get('/v1/groups/public'),
    await p.ask('POST /v1/me/name', { headers, body: { name: 'Calm River' } }),
  ]) assert.deepEqual(said(answer), SUSPENDED);
  assert.equal((await p.send(p.submission(1))).body.retryable, true, 'the app keeps a count that could not be stored');
  assert.equal((await p.ask('POST /v1/sign-out', { headers })).status, 200);
  s.clock.now += DAY;
  assert.equal((await s.two.page(s.group)).total_units, 5, 'what they counted stays in the total, which is told the day after (#184)');
  await p.signIn(3);
  assert.equal((await p.remove()).status, 200);
  assert.deepEqual(s.all('SELECT * FROM measures'), []);
});

test('a suspended person can take their consent back and agree again, and is still suspended', async (t) => {
  const s = await ready(t);
  await s.suspend();
  const [p, headers] = [s.three, { 'x-account': s.three.account }];
  assert.equal((await p.ask('POST /v1/consent/withdraw', { headers, body: {} })).status, 200);
  assert.ok((await p.ask('GET /v1/session')).body.deleted_after);
  assert.equal((await p.ask('POST /v1/consent', { headers, body: { agreed: true } })).status, 200, 'or their account would go, whatever they do');
  const now = (await p.ask('GET /v1/session')).body;
  assert.deepEqual([now.consented, now.deleted_after, now.suspended], [true, undefined, true]);
  assert.deepEqual(said(await p.send(p.submission(1))), SUSPENDED);
});

test('a count that was stored before is still answered as stored, and the database itself refuses a new one', async (t) => {
  const s = await ready(t);
  const count = s.three.submission(3);
  assert.equal((await s.three.send(count)).status, 201);
  const late = s.three.submission(1);
  s.between.act = async () => { await s.suspend(); };
  assert.deepEqual(said(await s.three.send(late)), SUSPENDED, 'suspended in between');
  assert.equal((await s.three.send(count)).status, 200);
  assert.equal(await s.three.lifetime(), 10);
  assert.throws(() => s.sqlite.exec(`INSERT INTO group_members (group_id, account_id, ref, role, may_invite, joined_day, words_version) VALUES ('${s.group}', '${s.three.id}', '${'f'.repeat(32)}', 'MEMBER', 0, '2027-01-01', 'x')`), /ACCOUNT_SUSPENDED/);
});

test('lifted, a person goes on as before, and comes back into a group only by joining', async (t) => {
  const s = await ready(t);
  await s.suspend();
  assert.equal((await s.lifted()).status, 200);
  assert.equal((await s.three.ask('GET /v1/session')).body.suspended, undefined);
  assert.equal((await s.three.send(s.three.submission(1))).status, 201);
  assert.deepEqual((await s.three.get('/v1/groups')).body.groups, []);
  assert.equal((await s.three.join(await s.two.link(s.group))).status, 200);
});

test('the only owner of a group is not suspended before it is deleted, and the operator is told which groups these are', async (t) => {
  const s = await ready(t);
  const other = await s.two.create('Other group');
  const answer = await s.act('ACCOUNT_SUSPENDED');
  assert.deepEqual(said(answer), [409, 'GROUP_NEEDS_OWNER']);
  assert.deepEqual(answer.body.groups.sort((a, b) => (a.name < b.name ? -1 : 1)), [{ group: s.group, name: 'Blue Garden' }, { group: other, name: 'Other group' }]);
  assert.deepEqual(s.all('SELECT * FROM measures'), []);

  assert.deepEqual(said(await s.deleteGroup({ group: other })), [409, 'GROUP_NOT_HIDDEN']);
  for (const group of [other, '']) {
    assert.equal((await s.act('GROUP_HIDDEN', { group })).status, 200);
    assert.equal((await s.deleteGroup({ group })).status, 200);
  }
  assert.deepEqual(s.all('SELECT * FROM groups'), []);
  assert.deepEqual([await s.two.lifetime(), await s.three.lifetime()], [0, 7], 'what people counted stays theirs');
});

test('a group that was not reported can be acted on only if the person in the report is its only owner', async (t) => {
  const s = await ready(t);
  const other = await s.two.create('Other group');
  const mine = await s.three.create('Of three');
  for (const group of [mine, 'none']) {
    assert.deepEqual(said(await s.act('GROUP_HIDDEN', { group })), [404, 'NOT_FOUND']);
    assert.deepEqual(said(await s.deleteGroup({ group })), [404, 'NOT_FOUND']);
  }
  assert.equal((await s.act('GROUP_HIDDEN', { group: mine, member: s.who })).status, 200);
  await s.three.join(await s.two.link(other));
  s.sqlite.exec(`UPDATE group_members SET role = 'OWNER' WHERE group_id = '${other}'`);
  assert.deepEqual(said(await s.act('GROUP_HIDDEN', { group: other })), [404, 'NOT_FOUND'], 'somebody else owns it too');
  assert.deepEqual(said(await s.act('ACCOUNT_SUSPENDED', { group: other })), [400, 'VALIDATION_FAILED']);
});

test('everybody who was in a deleted group is told why, each time', async (t) => {
  const s = await ready(t);
  for (const why of ['', 'x'.repeat(501)]) assert.deepEqual(said(await s.deleteGroup({ why })), [400, 'VALIDATION_FAILED']);
  const other = await s.two.create('Other group');
  for (const group of [other, '']) { await s.act('GROUP_HIDDEN', { group }); await s.deleteGroup({ group }); }
  const told = { kind: 'ACCOUNT_GROUP_DELETED', ...of(s) };
  assert.deepEqual(await notices(s.two), [told, told]);
  assert.deepEqual(await notices(s.three), [told]);
  assert.equal(await notices(s.one), undefined);
  s.clock.now += 90 * 86_400_000;
  await s.clean();
  assert.deepEqual(s.all('SELECT kind FROM measures'), []);
});

test('operators can’t suspend themselves, and a suspended one gets in no more', async (t) => {
  const s = await ready(t);
  await s.one.join(await s.two.link(s.group));
  const { report } = (await s.read())[0];
  const own = (await s.one.page(s.group)).members.find((m) => m.you).member;
  assert.deepEqual(said(await s.act('ACCOUNT_SUSPENDED', { report, member: own })), [400, 'VALIDATION_FAILED']);
  s.operator.accounts.push(s.three.account);
  await s.enter(s.three);
  assert.equal((await s.ask(s.three, 'GET', 'reports')).status, 200);
  await s.suspend();
  assert.deepEqual(said(await s.ask(s.three, 'GET', 'reports')), [404, 'NOT_FOUND']);
});

test('a restore undoes neither: a group that had no other owner then is handed on, and a deleted one goes again', async (t) => {
  const s = await ready(t);
  const mine = await s.three.create('Of three');
  await s.two.join(await s.three.link(mine));
  const path = `/tmp/restore-${crypto.randomUUID()}.sqlite`;
  s.sqlite.prepare('VACUUM INTO ?').run(path);
  t.after(() => rmSync(path, { force: true }));
  s.sqlite.exec(`UPDATE group_members SET role = 'OWNER' WHERE group_id = '${mine}'`);
  assert.equal((await s.suspend()).status, 200);
  await s.act('GROUP_HIDDEN');
  await s.deleteGroup();
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  await createDeletion({ db: localDatabase(db), journal: localDatabase(s.journal), clock: () => s.clock.now, log: () => {}, rows: 2 }).deleteAgain();
  const all = (sql) => db.prepare(sql).all().map((r) => ({ ...r }));
  assert.deepEqual(all('SELECT group_id, account_id, role FROM group_members'), [{ group_id: mine, account_id: s.two.id, role: 'OWNER' }]);
  assert.deepEqual(all('SELECT kind, account_id, why FROM measures ORDER BY kind'), [{ kind: 'ACCOUNT_GROUP_DELETED', account_id: s.two.id, why: null }, { kind: 'ACCOUNT_SUSPENDED', account_id: s.three.id, why: null }]);
});
