// The switches for private and for public groups (#159). A kind that isn't switched on is closed. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { people, said } from './lib/people.mjs';

const BOTH = { private: true, public: true };
const NOT_ALLOWED = [403, 'NOT_ALLOWED'];
const make = (p, open, key = crypto.randomUUID()) => p.post('create', { key, name: 'Test group', agreed: true, ...(open && { public: true }) });

/** One of each kind, made by the first while both were open, with the second as its member. then: what is open afterwards. */
async function closing(t, then) {
  const groupKinds = { ...BOTH };
  const s = await people(t, 3, { groupKinds });
  const [p, q, r] = s.everybody;
  const hidden = (await make(p)).body.group;
  const shared = (await make(p, true)).body.group;
  const token = await p.link(hidden);
  await q.join(token);
  await q.post('join-public', { group: shared, agreed: true });
  return { ...s, p, q, r, hidden, shared, token, close: () => Object.assign(groupKinds, then) };
}
const stored = (s) => s.all('SELECT group_id, sum(units) AS units FROM ledger GROUP BY group_id');

test('with no switch given, no group of either kind can be made', async (t) => {
  const s = await people(t, 1, { groupKinds: undefined });
  const [p] = s.everybody;
  assert.deepEqual(said(await make(p)), NOT_ALLOWED);
  assert.deepEqual(said(await make(p, true)), NOT_ALLOWED);
  assert.deepEqual((await p.get('/v1/groups')).body, { groups: [], open: { private: false, public: false } });
  assert.deepEqual(s.all('SELECT id FROM groups'), []);
});

test('only exactly true opens a kind, and each switch is its own', async (t) => {
  for (const [groupKinds, hidden, shared] of [[{ private: true }, 201, 403], [{ public: true }, 403, 201], [{ private: 'on', public: 1 }, 403, 403]]) {
    const s = await people(t, 1, { groupKinds });
    const [p] = s.everybody;
    assert.deepEqual([(await make(p)).status, (await make(p, true)).status], [hidden, shared]);
  }
});

test('private closed: no invitation is made, looked at or used, and public groups go on', async (t) => {
  const s = await closing(t, { private: false });
  s.close();
  assert.deepEqual(said(await s.p.post('invite', { group: s.hidden, days: 7 })), NOT_ALLOWED);
  assert.deepEqual(said(await s.r.post('look', { token: s.token })), NOT_ALLOWED);
  assert.deepEqual(said(await s.r.join(s.token)), NOT_ALLOWED);
  assert.equal(s.all('SELECT * FROM group_members WHERE account_id = ?', s.r.id).length, 0);
  assert.equal((await s.r.post('join-public', { group: s.shared, agreed: true })).status, 200);
  const list = (await s.p.get('/v1/groups')).body;
  assert.deepEqual(list.open, { private: false, public: true });
  assert.deepEqual(list.groups.map((g) => [g.group === s.hidden, g.closed === true, g.may_invite]).sort(), [[false, false, false], [true, true, false]]);
});

test('public closed: none is found or joined, and private groups go on', async (t) => {
  const s = await closing(t, { public: false });
  s.close();
  assert.deepEqual((await s.r.get('/v1/groups/public')).body, { groups: [], closed: true });
  assert.deepEqual(said(await s.r.post('join-public', { group: s.shared, agreed: true })), [404, 'GROUP_NOT_FOUND']);
  assert.equal(s.all('SELECT * FROM group_members WHERE account_id = ?', s.r.id).length, 0);
  assert.equal((await s.r.join(s.token)).status, 200);
});

test('the words of a closed group stay as they are, and an invitation can still be withdrawn', async (t) => {
  const s = await closing(t, { private: false, public: false });
  s.close();
  for (const group of [s.hidden, s.shared]) assert.deepEqual(said(await s.p.post('about', { group, about: 'New words.', from: '' })), NOT_ALLOWED);
  assert.deepEqual(s.all('SELECT about FROM groups WHERE about IS NOT NULL'), []);
  assert.equal((await s.p.post('withdraw', { group: s.hidden })).status, 200);
  assert.deepEqual(s.all('SELECT * FROM group_invitations'), []);
});

test('while private groups are closed, a right to invite can be taken away and not given', async (t) => {
  const s = await closing(t, { private: false });
  const right = async (value) => {
    const member = (await s.p.page(s.hidden)).members.find((m) => !m.you);
    return [(await s.p.post('member', { group: s.hidden, member: member.member, owner: null, may_invite: value })).status, (await s.p.page(s.hidden)).members.find((m) => !m.you).may_invite];
  };
  assert.deepEqual(await right(true), [200, true]);
  s.close();
  assert.deepEqual(await right(false), [200, false]);
  assert.deepEqual(await right(true), [403, false]);
});

test('nothing new is counted into a closed group, and the count can be added for the person alone', async (t) => {
  const s = await closing(t, { private: false });
  const before = s.q.submission(5, s.hidden);
  assert.equal((await s.q.send(before)).status, 201);
  s.close();
  const after = s.q.submission(7, s.hidden);
  assert.deepEqual(said(await s.q.send(after)), [403, 'GROUP_MEMBERSHIP_INVALID']);
  assert.equal(await s.q.lifetime(), 5);
  assert.equal((await s.q.send({ ...after, group_id: null })).status, 201);
  assert.equal(await s.q.lifetime(), 12);
  assert.equal((await s.q.send(before)).status, 200); // a retry of what was stored
  const id = s.all('SELECT public_id FROM ledger WHERE units = 5')[0].public_id;
  assert.equal((await s.q.correct(id, 2)).status, 201);
  assert.equal(await s.q.count(3, s.shared) !== undefined, true);
  assert.deepEqual(stored(s).find((row) => row.group_id === s.hidden).units, 3);
});

test('nobody is stuck: a member leaves, an owner manages and deletes, and an account can be deleted', async (t) => {
  const s = await closing(t, { private: false, public: false });
  s.close();
  assert.equal((await s.q.page(s.hidden)).name, 'Test group');
  assert.equal((await s.q.post('leave', { group: s.hidden })).status, 200);
  assert.equal((await s.p.post('delete', { group: s.hidden, agreed: true })).status, 200);
  const member = (await s.p.page(s.shared)).members.find((m) => !m.you);
  assert.equal((await s.p.post('remove', { group: s.shared, member: member.member })).status, 200);
  assert.equal((await s.p.post('delete', { group: s.shared, agreed: true })).status, 200);
  assert.equal((await s.p.remove()).status, 200);
});
