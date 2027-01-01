// What members see of a group, and what only its owners can do (#134 scope 3 and 5). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { people, said } from './lib/people.mjs';

const GONE = [404, 'GROUP_NOT_FOUND'];
const NO = [403, 'NOT_ALLOWED'];
const BAD = [400, 'VALIDATION_FAILED'];

/** A group of everybody, made by the first. page(p): what p sees of it. refs: of each person, as the first sees them. */
async function group(t, n, more) {
  const s = await people(t, n, more);
  const { everybody: [p, ...others] } = s;
  for (const [i, x] of s.everybody.entries()) await x.ask('POST /v1/me/name', { headers: { 'x-account': x.account }, body: { name: ['Dune', 'amber', 'Élan', 'Cloud', 'Birch'][i] } });
  const id = await p.create();
  const token = await p.link(id);
  for (const x of others.slice(0, 3)) await x.join(token);
  const page = async (x, wanted = id) => x.get('/v1/group', { 'x-group': wanted });
  const refOf = (x) => s.all('SELECT ref FROM group_members WHERE group_id = ? AND account_id = ?', id, x.id)[0]?.ref;
  return { ...s, id, token, page, refOf };
}

test('members see each other’s names from A to Z, who is an owner and who may invite, and nothing else of anybody', async (t) => {
  const { everybody: [p, q, r], id, page, refOf, all, sqlite } = await group(t, 3);
  // The references are random, so that they would now and then be in the order of the names. Here they never are.
  sqlite.exec('DROP TRIGGER group_members_fixed');
  for (const [who, first] of [[r, 'a'], [p, 'b'], [q, 'c']]) sqlite.exec(`UPDATE group_members SET ref = '${first}' || substr(ref, 2) WHERE account_id = '${who.id}'`);
  const { status, body, text } = await page(q);
  assert.equal(status, 200);
  assert.deepEqual(body.members, [
    { member: refOf(q), name: 'amber', you: true, owner: false, may_invite: false, units: 0 },
    { member: refOf(p), name: 'Dune', you: false, owner: true, may_invite: true, units: 0 },
    { member: refOf(r), name: 'Élan', you: false, owner: false, may_invite: false, units: 0 },
  ]);
  assert.deepEqual([body.group, body.name, body.owner, body.only_owner, body.may_invite, body.total_units], [id, 'Test group', false, false, false, 0]);
  for (const secret of all('SELECT id, ref FROM accounts').flatMap((a) => [a.id, a.ref])) assert.ok(!text.includes(secret));
});

test('a group is shown only to its members, and every other one looks the same', async (t) => {
  const { everybody: [p, q, , , v], id, page, sqlite } = await group(t, 5);
  const gone = await q.create('Gone');
  sqlite.exec("UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE name = 'Gone'");
  const answers = [];
  for (const [who, wanted] of [[v, id], [v, gone], [v, 'x'], [p, gone], [v, '']]) { const { status, text, headers } = await page(who, wanted); answers.push(JSON.stringify([status, text, [...headers]])); }
  answers.push(JSON.stringify(await v.get('/v1/group').then(({ status, text, headers }) => [status, text, [...headers]])));
  assert.equal(new Set(answers).size, 1);
  assert.match(answers[0], /^\[404.*GROUP_NOT_FOUND/);
});

test('an owner removes a member, who can’t come back by an old link, and is told of no group', async (t) => {
  const { everybody: [p, q, r], id, token, page, refOf, stored } = await group(t, 3);
  const other = await q.create('Other');
  await q.link(other);
  const gone = { group: id, member: refOf(q) };
  assert.deepEqual([(await p.post('remove', gone)).status, said(await page(q))], [200, GONE]);
  assert.deepEqual(stored().group_invitations.map((l) => l.group_id), [other]);
  assert.deepEqual(said(await q.join(token)), [410, 'INVITATION_ENDED']);
  const fresh = await p.link(id);
  assert.equal((await p.post('remove', gone)).status, 200); // again, after a lost answer: nothing more happens
  assert.equal((await r.post('look', { token: fresh })).status, 200);
  assert.equal((await q.join(fresh)).status, 200); // invited once more
  assert.notEqual(refOf(q), gone.member);
});

test('an owner lets a member invite or not, and makes them an owner or not', async (t) => {
  const { everybody: [p, q], id, refOf, token, page } = await group(t, 2);
  const set = (who, x, owner, may_invite) => who.post('member', { group: id, member: refOf(x), owner, may_invite });
  assert.equal((await set(p, q, false, true)).status, 200);
  assert.equal((await q.post('invite', { group: id, days: 1 })).status, 201);
  assert.equal((await set(p, q, false, false)).status, 200);
  assert.deepEqual(said(await q.post('invite', { group: id, days: 1 })), NO);
  assert.equal((await p.post('look', { token })).status, 200); // links that are given stay
  assert.equal((await set(p, q, true, false)).status, 200);
  assert.deepEqual((await page(q)).body.members.map((m) => [m.owner, m.may_invite]), [[true, true], [true, true]]); // an owner always may
  assert.equal((await set(p, p, false, false)).status, 200); // steps down
  assert.deepEqual(said(await set(p, q, false, false)), NO);
  assert.deepEqual(said(await set(q, q, false, false)), [409, 'GROUP_NEEDS_OWNER']);
  assert.deepEqual((await page(p)).body.members.map((m) => [m.name, m.owner]), [['amber', true], ['Dune', false]]);
});

test('null leaves the role or the right to invite as it is by now', async (t) => {
  const { everybody: [p, q], id, refOf, all } = await group(t, 2);
  const set = async (who, x, owner, may_invite) => assert.equal((await who.post('member', { group: id, member: refOf(x), owner, may_invite })).status, 200);
  await set(p, q, true, null);
  await set(p, q, null, true);
  assert.deepEqual(all('SELECT role, may_invite FROM group_members WHERE ref = ?', refOf(q)), [{ role: 'OWNER', may_invite: 1 }]);
  await set(p, q, false, null);
  assert.deepEqual(all('SELECT role, may_invite FROM group_members WHERE ref = ?', refOf(q)), [{ role: 'MEMBER', may_invite: 1 }]);
  await set(p, q, null, false);
  assert.deepEqual(all('SELECT role, may_invite FROM group_members WHERE ref = ?', refOf(q)), [{ role: 'MEMBER', may_invite: 0 }]);
});

test('an owner withdraws all links of the group, and of no other', async (t) => {
  const { everybody: [p, q, r], id, token } = await group(t, 3);
  const two = [await p.link(id), await q.link(await q.create('Other'))];
  assert.equal((await p.post('withdraw', { group: id })).status, 200);
  assert.deepEqual(await Promise.all([token, ...two].map(async (link) => (await r.post('look', { token: link })).status)), [410, 410, 200]);
});

test('nobody but an owner removes, appoints or withdraws, and nobody of another group', async (t) => {
  const { everybody: [p, q, r, , v], id, refOf, stored, sqlite } = await group(t, 5);
  sqlite.exec('UPDATE group_members SET may_invite = 1');
  const own = await v.create('Own');
  const before = stored();
  const calls = (group) => [['remove', { group, member: refOf(r) }], ['member', { group, member: refOf(r), owner: true, may_invite: true }], ['member', { group, member: refOf(q), owner: true, may_invite: true }], ['withdraw', { group }]];
  for (const [name, body] of calls(id)) {
    assert.deepEqual(said(await q.post(name, body)), NO, name);
    assert.deepEqual(said(await v.post(name, body)), GONE, name);
  }
  // A member of one group, named in another.
  assert.equal((await v.post('remove', { group: own, member: refOf(r) })).status, 200); // nobody there has that name
  assert.deepEqual(said(await v.post('member', { group: own, member: refOf(r), owner: true, may_invite: true })), [404, 'NOT_FOUND']);
  assert.deepEqual(stored(), before);
  for (const [name, body] of [['remove', { group: id }], ['remove', { group: id, member: 5 }], ['remove', { group: id, member: refOf(p) }], ['member', { group: id, member: refOf(q), owner: 1, may_invite: true }], ['member', { group: id, member: refOf(q), owner: true }], ['withdraw', { group: id, more: 1 }]]) assert.deepEqual(said(await p.post(name, body)), BAD, JSON.stringify(body));
  assert.deepEqual(stored(), before);
});

test('two owners who act against each other at once leave one owner', async (t) => {
  for (const act of [
    (x, y, id, refs) => x.post('remove', { group: id, member: refs.get(y) }),
    (x, y, id, refs) => x.post('member', { group: id, member: refs.get(y), owner: false, may_invite: false }),
    (x, y, id, refs) => x.post('member', { group: id, member: refs.get(x), owner: false, may_invite: false }),
    (x, y, id) => x.post('leave', { group: id }),
  ]) {
    const { everybody: [p, q], id, refOf, stored, between } = await group(t, 2);
    await p.post('member', { group: id, member: refOf(q), owner: true, may_invite: true });
    const refs = new Map([[p, refOf(p)], [q, refOf(q)]]);
    let first;
    between.act = async () => { first = await act(q, p, id, refs); }; // between the look and the save of p
    const second = await act(p, q, id, refs);
    assert.equal(first.status, 200);
    assert.ok([403, 404, 409].includes(second.status), String(second.status));
    assert.equal(stored().group_members.filter((m) => m.role === 'OWNER').length, 1);
  }
});

test('who stops being an owner between the look and the save changes nothing more', async (t) => {
  const { everybody: [p, q, r], id, token, refOf, stored, between, sqlite } = await group(t, 3);
  await p.post('member', { group: id, member: refOf(q), owner: true, may_invite: true });
  const [refs, before] = [[refOf(p), refOf(r)], stored()];
  for (const [name, more] of [['remove', { member: refs[1] }], ['member', { member: refs[1], owner: true, may_invite: true }], ['withdraw', {}]]) {
    between.act = () => q.post('member', { group: id, member: refs[0], owner: false, may_invite: true });
    assert.deepEqual(said(await p.post(name, { group: id, ...more })), NO, name);
    assert.equal((await r.post('look', { token })).status, 200, name);
    sqlite.prepare("UPDATE group_members SET role = 'OWNER' WHERE ref = ?").run(refs[0]);
    assert.deepEqual(stored(), before, name);
  }
});
