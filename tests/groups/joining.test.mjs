// Creating a group, inviting, joining and leaving (#134 scope 2 to 4 and 6). Synthetic data only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { DAY, GROUP_SETTINGS, people, said } from './lib/people.mjs';

const GONE = [404, 'GROUP_NOT_FOUND'];
const ENDED = [410, 'INVITATION_ENDED'];
const BAD = [400, 'VALIDATION_FAILED'];
const key = '11111111-1111-4111-8111-111111111111';

test('a person makes a group, invites, and another joins by the link, sees the name first, and leaves', async (t) => {
  const { everybody: [p, q], stored, sqlite, logs, clock } = await people(t, 2);
  const made = await p.post('create', { key, name: '  Test  group ', agreed: true });
  const { group } = made.body;
  assert.deepEqual([made.status, made.body], [201, { group, name: 'Test group' }]);
  const link = await p.post('invite', { group, days: 7 });
  assert.equal(link.status, 201);
  assert.match(link.body.token, /^[\w-]{43}$/);
  assert.equal(link.body.ends_at, new Date(clock.now + 7 * DAY).toISOString());
  assert.deepEqual((await q.post('look', { token: link.body.token })).body, { name: 'Test group' });
  assert.deepEqual((await q.get('/v1/groups')).body, { groups: [] });
  const joined = await q.join(link.body.token);
  assert.deepEqual([joined.status, joined.body], [200, { group, name: 'Test group' }]);
  assert.deepEqual((await p.get('/v1/groups')).body, { groups: [{ group, name: 'Test group', owner: true, only_owner: true, may_invite: true, total_units: 0 }] });
  assert.deepEqual((await q.get('/v1/groups')).body, { groups: [{ group, name: 'Test group', owner: false, only_owner: false, may_invite: false, total_units: 0 }] });
  assert.deepEqual((await q.post('look', { token: link.body.token })).body, { name: 'Test group', group }); // already in it
  assert.equal((await q.post('leave', { group })).status, 200);
  assert.deepEqual((await q.get('/v1/groups')).body, { groups: [] });
  // The token is nowhere but in its one answer, and no account is told of another.
  const kept = JSON.stringify([stored(), logs, sqlite.prepare('SELECT * FROM accounts').all()]);
  assert.ok(!kept.includes(link.body.token));
  assert.equal(stored().group_invitations[0].token_hash, createHash('sha256').update(link.body.token).digest('hex'));
  for (const text of [made.text, joined.text]) for (const secret of [p.id, p.account]) assert.ok(!text.includes(secret));
});

test('without the tick, a right name or exactly the right details, nothing is made or joined', async (t) => {
  const { everybody: [p, q], stored } = await people(t, 2);
  const group = await p.create();
  const token = await p.link(group);
  const before = stored();
  const right = { key: crypto.randomUUID(), name: 'Other', agreed: true };
  for (const change of [{ agreed: false }, { agreed: undefined }, { agreed: 1 }, { name: '' }, { name: 'a@example' }, { name: 5 }, { key: 'x' }, { key: undefined }, { more: 1 }]) assert.deepEqual(said(await p.post('create', { ...right, ...change })), BAD, JSON.stringify(change));
  for (const body of [{ token }, { token, agreed: false }, { token, agreed: 'true' }, { agreed: true }, { token: 5, agreed: true }, { token, agreed: true, more: 1 }]) assert.deepEqual(said(await q.post('join', body)), BAD, JSON.stringify(body));
  for (const days of [undefined, 0, 2, 31, '7', 7.5, Infinity, -1]) assert.deepEqual(said(await p.post('invite', { group, days })), BAD, String(days));
  for (const [name, body] of [['look', { token: 5 }], ['look', {}], ['leave', {}], ['leave', { group: 5 }], ['invite', { days: 7 }], ['create', null], ['create', []], ['join', '{']]) assert.deepEqual(said(await p.post(name, body)), BAD, name);
  assert.deepEqual(stored(), before);
});

test('a create that is sent again makes no second group, and never brings anybody back', async (t) => {
  const { everybody: [p, q], stored, sqlite } = await people(t, 2);
  const [one, two] = await Promise.all([p.post('create', { key, name: 'One', agreed: true }), p.post('create', { key, name: 'One', agreed: true })]);
  assert.deepEqual([one.body, one.status, two.status], [two.body, 201, 201]);
  assert.equal(stored().groups.length, 1);
  const other = await q.post('create', { key, name: 'Two', agreed: true }); // the same key of another person
  assert.equal(other.status, 201);
  assert.notEqual(other.body.group, one.body.group);
  // The first one hands over and leaves.
  await q.join(await p.link(one.body.group));
  sqlite.exec("UPDATE group_members SET role = 'OWNER'");
  assert.equal((await p.post('leave', { group: one.body.group })).status, 200);
  assert.deepEqual(said(await p.post('create', { key, name: 'One', agreed: true })), GONE);
  assert.equal(stored().group_members.filter((m) => m.account_id === p.id).length, 0);
});

test('a link works until it ends, for several people, and joining twice is joining once', async (t) => {
  const { everybody: [p, q, r], stored, clock } = await people(t, 3);
  const group = await p.create();
  const token = await p.link(group, 1);
  await Promise.all([q.join(token), q.join(token), r.join(token)]);
  assert.equal(stored().group_members.length, 3);
  assert.equal((await q.join(token)).status, 200);
  assert.equal((await p.join(token)).status, 200);
  assert.deepEqual(stored().group_members.map((m) => m.role).sort(), ['MEMBER', 'MEMBER', 'OWNER']); // still the owner
  await r.post('leave', { group });
  clock.now += DAY - 1;
  assert.equal((await r.join(token)).status, 200);
  await r.post('leave', { group });
  clock.now += 1;
  assert.deepEqual(said(await r.join(token)), ENDED);
  assert.deepEqual(said(await r.post('look', { token })), ENDED);
  assert.deepEqual(said(await q.post('look', { token })), ENDED); // also a member learns nothing from it
  await p.link(group);
  assert.equal(stored().group_invitations.length, 1); // the ended one is removed
});

test('an ended, wrong, used up or strange link all get the same answer', async (t) => {
  const { everybody: [p, q], sqlite, clock } = await people(t, 2);
  const group = await p.create();
  const [ended, gone] = [await p.link(group, 1), await p.link(await p.create('Other'), 30)];
  sqlite.exec("UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE name = 'Other'");
  clock.now += DAY;
  for (const name of ['look', 'join']) {
    const answers = [];
    for (const token of [ended, gone, 'x'.repeat(43), 'x', '', group]) {
      const { status, text, headers } = await q.post(name, name === 'join' ? { token, agreed: true } : { token });
      answers.push(JSON.stringify([status, text, [...headers]]));
    }
    assert.equal(new Set(answers).size, 1);
    assert.match(answers[0], /^\[410.*INVITATION_ENDED/);
  }
});

test('to somebody who is not a member, an unknown group, another’s and a deleted one look the same', async (t) => {
  const { everybody: [p, q], sqlite, stored } = await people(t, 2);
  const [group, gone] = [await p.create(), await q.create('Gone')];
  sqlite.exec("UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE name = 'Gone'");
  const before = stored();
  for (const [name, more] of [['invite', { days: 7 }], ['leave', {}]]) {
    const answers = [];
    for (const id of [group, gone, 'x'.repeat(32), '', "' OR 1=1"]) {
      const { status, text, headers } = await q.post(name, { group: id, ...more });
      answers.push(JSON.stringify([status, text, [...headers]]));
    }
    assert.equal(new Set(answers).size, 1);
    assert.match(answers[0], /^\[404.*GROUP_NOT_FOUND/);
  }
  assert.deepEqual(stored(), before);
});

test('only an owner, or a member who may, makes links', async (t) => {
  const { everybody: [p, q], sqlite, stored } = await people(t, 2);
  const group = await p.create();
  await q.join(await p.link(group));
  assert.deepEqual(said(await q.post('invite', { group, days: 7 })), [403, 'NOT_ALLOWED']);
  assert.equal(stored().group_invitations.length, 1);
  sqlite.exec('UPDATE group_members SET may_invite = 1');
  assert.equal((await q.post('invite', { group, days: 7 })).status, 201);
});

test('the only owner can’t leave, and one of two can', async (t) => {
  const { everybody: [p, q], stored, sqlite } = await people(t, 2);
  const group = await p.create();
  await q.join(await p.link(group));
  assert.deepEqual(said(await p.post('leave', { group })), [409, 'GROUP_NEEDS_OWNER']);
  sqlite.exec("UPDATE group_members SET role = 'OWNER'");
  const both = await Promise.all([p.post('leave', { group }), q.post('leave', { group })]);
  assert.deepEqual(both.map((a) => a.status).sort(), [200, 409]);
  assert.deepEqual(stored().group_members.map((m) => m.role), ['OWNER']);
});

test('what changes between the look and the save is noticed', async (t) => {
  const { everybody: [p, q, r], sqlite, stored, between } = await people(t, 3);
  const group = await p.create();
  const token = await p.link(group);
  between.act = () => q.join(token); // the same person, on another device
  assert.equal((await q.join(token)).status, 200);
  assert.equal(stored().group_members.length, 2);
  sqlite.exec('UPDATE group_members SET may_invite = 1');
  between.act = () => sqlite.exec('UPDATE group_members SET may_invite = 0');
  assert.deepEqual(said(await q.post('invite', { group, days: 7 })), [403, 'NOT_ALLOWED']);
  sqlite.exec('UPDATE group_members SET may_invite = 1');
  between.act = () => q.post('leave', { group });
  assert.deepEqual(said(await q.post('invite', { group, days: 7 })), GONE);
  between.act = () => sqlite.exec('DELETE FROM group_invitations');
  assert.deepEqual(said(await r.join(token)), ENDED);
  assert.deepEqual([stored().group_members.length, stored().group_invitations.length], [1, 0]);
});

test('no more groups, members and links than the limits', async (t) => {
  const { everybody: [p, q, r, u, v], stored } = await people(t, 5);
  const groups = [];
  for (let i = 0; i < GROUP_SETTINGS.MAX_GROUPS; i += 1) groups.push(await p.create(`Group ${i}`));
  assert.deepEqual(said(await p.post('create', { key: crypto.randomUUID(), name: 'More', agreed: true })), [422, 'GROUP_LIMIT']);
  assert.equal(stored().groups.length, 3);
  const [token] = [await p.link(groups[0]), await p.link(groups[0])];
  assert.deepEqual(said(await p.post('invite', { group: groups[0], days: 7 })), [422, 'GROUP_LIMIT']);
  assert.equal((await p.post('invite', { group: groups[1], days: 7 })).status, 201);
  const all = await Promise.all([q, r, u, v].map((x) => x.join(token)));
  assert.deepEqual(all.map((a) => a.status).sort(), [200, 200, 200, 422]);
  assert.equal(stored().group_members.filter((m) => m.group_id === groups[0]).length, 4);
  const far = await p.link(groups[2]);
  const mine = all.findIndex((a) => a.status === 200);
  const x = [q, r, u, v][mine];
  await x.create('Own 1');
  await x.create('Own 2');
  assert.deepEqual(said(await x.join(far)), [422, 'GROUP_LIMIT']); // the person has enough
});

test('who has no name, is signed out, comes from another website or is over the limit does nothing', async (t) => {
  let within = true;
  const { everybody: [p, q], sqlite, stored } = await people(t, 2, { limits: { account: async () => within, signIn: async () => true } });
  const group = await p.create();
  const token = await p.link(group);
  const calls = [['create', { key: crypto.randomUUID(), name: 'Other', agreed: true }], ['invite', { group, days: 7 }], ['look', { token }], ['join', { token, agreed: true }], ['leave', { group }]];
  sqlite.exec(`UPDATE accounts SET display_name = NULL WHERE id = '${q.id}'`);
  const before = stored();
  for (const [name, body] of calls.filter(([n]) => ['create', 'join'].includes(n))) assert.deepEqual(said(await q.post(name, body)), BAD, name);
  for (const [name, body] of calls) {
    assert.deepEqual(said(await p.post(name, body, { origin: 'https://evil.example' })), [403, 'NOT_FROM_THE_APP'], name);
    assert.deepEqual(said(await p.post(name, body, { 'x-account': q.account })), [401, 'UNAUTHENTICATED'], name);
  }
  within = false;
  for (const [name, body] of calls) assert.deepEqual(said(await p.post(name, body)), [429, 'TOO_MANY'], name);
  assert.equal((await p.get('/v1/groups', { 'x-account': q.account })).status, 401);
  assert.deepEqual(stored(), before);
});

test('an account in a group can still be deleted, unless it is the only owner; the app is told so', async (t) => {
  const { everybody: [p, q], stored } = await people(t, 2);
  const group = await p.create();
  await q.join(await p.link(group));
  const remove = (x) => x.ask('POST /v1/me/delete', { headers: { 'x-account': x.account } });
  assert.deepEqual(said(await remove(p)), [409, 'GROUP_NEEDS_OWNER']);
  assert.equal((await p.get('/v1/groups')).status, 200); // and still signed in
  assert.equal((await remove(q)).status, 200);
  assert.deepEqual(stored().group_members.map((m) => m.account_id), [p.id]);
});
