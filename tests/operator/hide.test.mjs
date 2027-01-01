// An operator hides a group and shows it again (#165 part 6). Made-up people only. SQLite here, D1's engine in `npm run test:d1`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, said } from '../groups/lib/people.mjs';
import { desk } from './lib/desk.mjs';

const HIDDEN = [403, 'GROUP_HIDDEN'];
const groups = async (p) => (await p.get('/v1/groups')).body.groups;
const today = (s) => new Date(s.clock.now).toISOString().slice(0, 10);

/** Two owns a private and a public group, each with three in it and both counted into; the one that is asked for is reported and hidden. */
async function hidden(t, isPublic = false) {
  const s = await desk(t);
  const { body: { group: open } } = await s.two.post('create', { key: crypto.randomUUID(), name: 'Green Meadow', about: 'Open purpose', agreed: true, public: true });
  await s.three.post('join-public', { group: open, agreed: true });
  if (isPublic) await s.report({ group: open, subject: 'GROUP', member: undefined, reason: 'ILLEGAL' });
  const group = isPublic ? open : s.group;
  const link = await s.two.link(s.group);
  const counted = await s.three.count(5, group);
  await s.enter();
  const { report } = (await s.read()).find((r) => r.then.group === (isPublic ? 'Green Meadow' : 'Blue Garden'));
  assert.equal((await s.act('GROUP_HIDDEN', { report })).status, 200);
  const show = async () => s.lift((await s.ask(s.one, 'GET', 'reports')).body.measures[0].measure);
  return { ...s, group, other: isPublic ? s.group : open, link, counted, show };
}

test('a hidden group tells nobody its name, words, members or total, and its members why it is hidden', async (t) => {
  for (const isPublic of [false, true]) {
    const s = await hidden(t, isPublic);
    for (const p of [s.two, s.three]) {
      const all = (await p.get('/v1/groups')).body;
      const owner = p === s.two;
      assert.deepEqual(all.groups.find((g) => g.group === s.group), { group: s.group, name: 'Hidden group', ...(isPublic && { public: true }), owner, may_invite: false, only_owner: owner, closed: true, hidden: true });
      assert.deepEqual(all.notices, [{ kind: 'GROUP_HIDDEN', group: s.group, day: today(s), why: 'Made-up reason', lifted_day: null, lifted_why: null }]);
      assert.deepEqual(said(await p.get('/v1/group', { 'x-group': s.group })), HIDDEN);
      const { entries } = (await p.ask('GET /v1/me/entries', { headers: { 'x-account': p.account }, query: `?date=${today(s)}` })).body;
      assert.equal(entries.length, owner ? 0 : 1);
      assert.ok(!/Blue Garden|Green Meadow/.test(JSON.stringify(entries)));
      assert.equal((await p.get('/v1/group', { 'x-group': s.other })).status, 200, 'another group goes on');
    }
    const found = (await s.one.get('/v1/groups/public')).body.groups.map((g) => g.name);
    assert.deepEqual(found, isPublic ? [] : ['Green Meadow']);
    assert.equal((await s.one.get('/v1/groups')).body.notices, undefined);
  }
});

test('nobody joins, counts for or changes a hidden group', async (t) => {
  const s = await hidden(t);
  assert.deepEqual(said(await s.one.post('look', { token: s.link })), [410, 'INVITATION_ENDED']);
  assert.deepEqual(said(await s.one.join(s.link)), [410, 'INVITATION_ENDED']);
  assert.deepEqual(said(await s.three.send(s.three.submission(1, s.group))), [403, 'GROUP_MEMBERSHIP_INVALID']);
  assert.equal((await s.three.send(s.three.submission(1))).status, 201, 'for themselves they can');
  assert.equal((await s.three.correct(s.counted, 2)).status, 201, 'and correct what they counted');
  for (const [name, body] of [['invite', { days: 7 }], ['about', { about: 'Other words', from: 'Made-up purpose' }], ['withdraw', {}], ['remove', { member: s.member }], ['member', { member: s.member, owner: true, may_invite: null }]]) {
    assert.deepEqual(said(await s.two.post(name, { group: s.group, ...body })), HIDDEN, name);
  }
  const open = await hidden(t, true);
  assert.deepEqual(said(await open.one.post('join-public', { group: open.group, agreed: true })), [404, 'GROUP_NOT_FOUND']);
});

test('the database itself refuses a new member, link or count, also if it was hidden in between', async (t) => {
  const s = await hidden(t);
  const ref = 'f'.repeat(32);
  assert.throws(() => s.sqlite.exec(`INSERT INTO group_members (group_id, account_id, ref, role, may_invite, joined_day, words_version) VALUES ('${s.group}', '${s.one.id}', '${ref}', 'MEMBER', 0, '2027-01-01', 'x')`), /GROUP_HIDDEN/);
  assert.throws(() => s.sqlite.exec(`INSERT INTO group_invitations (token_hash, group_id, ends_at) VALUES ('${ref}${ref}', '${s.group}', 1)`), /GROUP_HIDDEN/);
  await s.show();
  const { report } = (await s.read()).find((r) => r.then.group === 'Blue Garden');
  const count = s.three.submission(1, s.group);
  s.between.act = async () => { await s.act('GROUP_HIDDEN', { report }); };
  assert.deepEqual(said(await s.three.send(count)), [403, 'GROUP_MEMBERSHIP_INVALID']);
});

test('members can still leave, report and delete their account, and its owner can delete it', async (t) => {
  const s = await hidden(t);
  assert.equal((await s.report({ reason: 'PRIVATE' })).status, 201);
  assert.equal((await s.three.post('leave', { group: s.group })).status, 200);
  assert.deepEqual((await groups(s.three)).map((g) => g.group), [s.other]);
  assert.deepEqual(said(await s.two.remove()), [409, 'GROUP_NEEDS_OWNER'], 'as for any group');
  for (const group of [s.group, s.other]) assert.equal((await s.two.post('delete', { group, agreed: true })).status, 200);
  for (const p of [s.two, s.three]) assert.equal((await p.remove()).status, 200);
});

test('shown again it is as it was, but old links stay ended', async (t) => {
  const s = await hidden(t);
  assert.equal((await s.show()).status, 200);
  s.clock.now += DAY; // what others count reaches the total then (#184)
  const page = await s.two.page(s.group);
  assert.deepEqual([page.name, page.about, page.members.length, page.total_units, page.closed], ['Blue Garden', 'Made-up purpose', 2, 5, undefined]);
  assert.equal((await s.three.send(s.three.submission(1, s.group))).status, 201);
  assert.deepEqual(said(await s.one.join(s.link)), [410, 'INVITATION_ENDED']);
  assert.equal((await s.one.join(await s.two.link(s.group))).status, 200);
  assert.equal((await s.two.get('/v1/groups')).body.notices[0].lifted_why, 'Made-up change of mind');
});
