// Public groups on the server (#151): made-up people, made-up words. SQLite here, D1's engine in `npm run test:d1`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, GROUP_SETTINGS, people, said } from './lib/people.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';

const make = (p, name = 'Open circle', more = {}) => p.post('create', { key: crypto.randomUUID(), name, agreed: true, public: true, ...more });
const list = async (p) => (await p.get('/v1/groups/public')).body.groups;
const join = (p, group, more = {}) => p.post('join-public', { group, agreed: true, ...more });

test('a public group is listed at once, with its words and its owners, A to Z', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const { body: made } = await make(p, 'Zebra circle', { about: 'Made-up words' });
  assert.equal(made.public, true);
  const { body: other } = await make(p, 'Apple circle');
  await p.create('Private circle');
  const owner = (await p.page(made.group)).members[0].name;
  assert.deepEqual(await list(q), [
    { group: other.group, name: 'Apple circle', owners: [owner], member: false },
    { group: made.group, name: 'Zebra circle', about: 'Made-up words', owners: [owner], member: false },
  ]);
  assert.equal((await list(p))[0].member, true);
});

test('who is not signed in sees no public group', async (t) => {
  const s = await people(t, 1);
  await make(s.everybody[0]);
  const { status, body } = await s.browser().ask('GET /v1/groups/public', { headers: { 'x-account': s.everybody[0].account } });
  assert.equal(status, 401);
  assert.ok(!('groups' in body));
});

test('anybody signed in joins from the list, once, after a tick, and counts for it', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const { body: { group } } = await make(p);
  assert.deepEqual(said(await join(q, group, { agreed: false })), [400, 'VALIDATION_FAILED']);
  assert.deepEqual((await join(q, group)).body, { group, name: 'Open circle' });
  assert.equal((await join(q, group)).status, 200);
  assert.deepEqual(s.all('SELECT words_version FROM group_members WHERE group_id = ?', group), Array(2).fill({ words_version: `${GROUP_SETTINGS.WORDS_VERSION}-public` }));
  assert.equal(s.all('SELECT * FROM group_members WHERE group_id = ?', group).length, 2);
  assert.ok(await q.count(5, group));
});

test('a private, unknown or deleted group can’t be joined that way, and looks like no group', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const hidden = await p.create('Private circle');
  const { body: { group: gone } } = await make(p);
  await p.post('delete', { group: gone, agreed: true });
  for (const group of [hidden, gone, 'f'.repeat(32)]) assert.deepEqual(said(await join(q, group)), [404, 'GROUP_NOT_FOUND']);
  assert.deepEqual(await list(q), []);
});

test('no link and no right to invite is given in a public group', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const { body: { group } } = await make(p);
  await join(q, group);
  assert.deepEqual(said(await p.post('invite', { group, days: 7 })), [403, 'NOT_ALLOWED']);
  const ref = (await p.page(group)).members.find((m) => !m.you).member;
  assert.deepEqual(said(await p.post('member', { group, member: ref, owner: null, may_invite: true })), [403, 'NOT_ALLOWED']);
  assert.equal((await p.post('member', { group, member: ref, owner: true, may_invite: null })).status, 200);
  assert.equal((await p.post('member', { group, member: ref, owner: false, may_invite: null })).status, 200);
  assert.equal(s.all("SELECT may_invite FROM group_members WHERE ref = ?", ref)[0].may_invite, 0);
  const told = await p.page(group);
  assert.deepEqual([told.may_invite, ...told.members.map((m) => m.may_invite)], [false, false, false]);
  assert.equal((await p.get('/v1/groups')).body.groups[0].may_invite, false);
});

test('who is not an owner is told of the owners and of their own counts, and of no total', async (t) => {
  const s = await people(t, 3);
  s.clock.now = Date.UTC(new Date(s.clock.now).getUTCFullYear(), new Date(s.clock.now).getUTCMonth() + 1, 10, 12); // the next day is in the same month
  const [p, q, r] = s.everybody;
  const { body: { group } } = await make(p);
  await join(q, group);
  await join(r, group);
  await p.count(7, group);
  await q.count(5, group);
  await r.count(3, group);
  s.clock.now += DAY;
  const seen = await q.page(group);
  assert.deepEqual([seen.public, 'total_units' in seen], [true, false]);
  assert.deepEqual(seen.members.map((m) => [m.owner, m.you]).sort(), [[false, true], [true, false]]);
  assert.deepEqual(seen.members.map((m) => 'member' in m).sort(), [false, true], 'only one’s own reference');
  assert.deepEqual(seen.contributions.map((l) => l.units), [5]);
  assert.deepEqual(seen.members.map((m) => [m.you, m.units]).sort(), [[false, undefined], [true, 5]], 'no figure but one’s own');
  const mine = (await q.get('/v1/groups')).body.groups[0];
  assert.deepEqual([mine.public, 'total_units' in mine], [true, false]);
  const owners = await p.page(group);
  assert.deepEqual([owners.total_units, owners.members.map((m) => m.units).sort(), owners.contributions.map((l) => l.units)], [15, [3, 5, 7], [7]]);
});

test('there are only so many public groups and members, and a private one stays as it was', async (t) => {
  const s = await people(t, GROUP_SETTINGS.MAX_MEMBERS + 1);
  const [p, ...rest] = s.everybody;
  const made = [];
  for (let i = 0; i < GROUP_SETTINGS.MAX_PUBLIC_GROUPS; i += 1) made.push((await make(p, `Circle ${i}`)).body.group);
  assert.deepEqual(said(await make(rest[0])), [422, 'PUBLIC_GROUPS_FULL']);
  for (let i = GROUP_SETTINGS.MAX_PUBLIC_GROUPS; i < GROUP_SETTINGS.MAX_GROUPS; i += 1) await p.create(`Private ${i}`);
  assert.deepEqual(said(await make(p)), [422, 'GROUP_LIMIT'], 'the person’s own limit is said first');
  const full = made[0];
  for (const q of rest.slice(0, -1)) assert.equal((await join(q, full)).status, 200);
  assert.deepEqual(said(await join(rest.at(-1), full)), [422, 'GROUP_LIMIT']);
  await p.post('delete', { group: full, agreed: true });
  assert.equal((await make(rest[0])).status, 201);
  const hidden = await rest[1].create('Private circle');
  const page = await rest[1].page(hidden);
  assert.deepEqual(['public' in page, page.total_units], [false, 0]);
});

test('a count over the daily limit of a public group is refused and nothing of it is stored', async (t) => {
  const s = await people(t, 2, { countSettings: { ...TEST_VALUES, MAX_UNITS_PER_OP: 1000 } });
  const [p, q] = s.everybody;
  const { body: { group } } = await make(p);
  await join(q, group);
  const first = q.submission(1000, group);
  assert.equal((await q.send(first)).status, 201);
  for (let i = 0; i < 9; i += 1) await q.count(1000, group);
  assert.deepEqual(said(await q.send(q.submission(1, group))), [422, 'GROUP_DAILY_LIMIT']);
  assert.equal((await q.send(first)).status, 200); // what was stored is answered as stored
  assert.equal(await q.lifetime(), 10_000);
  assert.ok(await q.count(1)); // for their own total
  assert.ok(await p.count(1000, group)); // the owner
  s.clock.now += DAY;
  assert.equal((await q.send(q.submission(1, group))).status, 201);
});

const ref = async (owner, group, name) => (await owner.page(group)).members.find((m) => !m.you)?.member;
const remove = (owner, group, member, more = {}) => owner.post('remove', { group, member, ...more });

test('who is removed can join again, and who is removed and blocked can’t', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const { body: { group } } = await make(p);
  await join(q, group);
  assert.equal((await remove(p, group, await ref(p, group))).status, 200);
  assert.equal((await join(q, group)).status, 200);
  const blocked = await ref(p, group);
  assert.equal((await remove(p, group, blocked, { block: true })).status, 200);
  assert.equal((await remove(p, group, blocked, { block: true })).status, 200); // sent again after a lost answer
  assert.deepEqual(said(await join(q, group)), [404, 'GROUP_NOT_FOUND']); // as for a group that isn't there
  assert.deepEqual(await list(q), []);
  assert.equal(s.all('SELECT * FROM group_members WHERE account_id = ?', q.id).length, 0);
});

test('blocking somebody who has gone already says so, as it blocked nobody', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const { body: { group } } = await make(p);
  await join(q, group);
  const gone = await ref(p, group);
  await q.post('leave', { group });
  assert.deepEqual(said(await remove(p, group, gone, { block: true })), [404, 'NOT_FOUND']);
});

test('only an owner of a public group blocks, and a block goes with the account and with the group', async (t) => {
  const s = await people(t, 3);
  const [p, q, r] = s.everybody;
  const hidden = await p.create('Private circle');
  await q.join(await p.link(hidden));
  assert.deepEqual(said(await remove(p, hidden, await ref(p, hidden), { block: true })), [403, 'NOT_ALLOWED']);
  const { body: { group } } = await make(p);
  await join(q, group);
  const other = await ref(p, group);
  await join(r, group);
  assert.deepEqual(said(await remove(r, group, other, { block: true })), [403, 'NOT_ALLOWED']);
  await remove(p, group, other, { block: true });
  await q.remove();
  assert.deepEqual(s.all('SELECT * FROM group_blocks'), []);
  await remove(p, group, await ref(p, group), { block: true });
  await p.post('delete', { group, agreed: true });
  assert.deepEqual(s.all('SELECT * FROM group_blocks'), []);
});
