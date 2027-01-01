// Consent at sign-up (#165 part 2): without it nothing new is counted and no group is made, joined or invited to. Reading,
// correcting, leaving and deleting go on. Synthetic data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOW } from '../signin/lib/service.mjs';
import { DAY, people, said } from './lib/people.mjs';

const MISSING = [403, 'CONSENT_MISSING'];
/** As somebody who signed up before consent was asked for. */
const forget = (s, p) => s.sqlite.prepare('DELETE FROM consents WHERE account_id = ?').run(p.id);
const agree = (p, body = { agreed: true }) => p.ask('POST /v1/consent', { headers: { 'x-account': p.account }, body });

test('sign-up keeps which words were agreed to and when, and the app is told', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  assert.deepEqual(s.all('SELECT * FROM consents'), [{ account_id: p.id, agreed_at: NOW, words_version: 'made-up-consent-1', withdrawn_at: null }]);
  assert.equal((await p.ask('GET /v1/session')).body.consented, true);
  forget(s, p);
  assert.equal((await p.ask('GET /v1/session')).body.consented, false);
});

test('without consent nothing new is counted, and no group is made, joined or invited to', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody;
  const group = await one.create();
  const token = await one.link(group);
  const open = (await one.post('create', { key: crypto.randomUUID(), name: 'Open group', agreed: true, public: true })).body.group;
  forget(s, one);
  forget(s, two);
  assert.deepEqual(said(await one.send(one.submission(5))), MISSING);
  assert.deepEqual(said(await one.send(one.submission(5, group))), MISSING);
  assert.deepEqual(said(await one.post('create', { key: crypto.randomUUID(), name: 'Another', agreed: true })), MISSING);
  assert.deepEqual(said(await one.post('invite', { group, days: 7 })), MISSING);
  assert.deepEqual(said(await two.join(token)), MISSING);
  assert.deepEqual(said(await two.post('join-public', { group: open, agreed: true })), MISSING);
  assert.deepEqual([s.all('SELECT * FROM ledger').length, s.all('SELECT * FROM groups').length, s.all('SELECT * FROM group_members').length], [0, 2, 2]);
});

test('without consent a person can still read, correct, leave and delete', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody;
  const group = await one.create();
  await two.join(await one.link(group));
  const mine = await two.count(5, group);
  forget(s, two);
  assert.equal((await two.correct(mine, 2)).status, 201);
  assert.equal(await two.lifetime(), 3);
  assert.equal((await two.get('/v1/group', { 'x-group': group })).status, 200);
  assert.equal((await two.post('leave', { group })).status, 200);
  assert.equal((await two.remove()).status, 200);
});

test('without current consent a member has no figure for others, and the group’s total keeps their number', async (t) => {
  const s = await people(t, 3);
  const day = new Date(s.clock.now);
  s.clock.now = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 10, 12); // the next day is in the same month
  const [p, q, r] = s.everybody;
  const group = await p.create();
  const token = await p.link(group);
  for (const x of [q, r]) await x.join(token);
  for (const [x, units] of [[p, 1], [q, 7], [r, 20]]) await x.count(units, group);
  s.clock.now += DAY;
  /** What somebody is told: the group's total, and of each member the figure, 'none' without one, by who it is. */
  const ids = s.all('SELECT ref, account_id FROM group_members');
  const told = async (who) => {
    const page = await who.page(group);
    const of = (x) => { const m = page.members.find((one) => ids.find((i) => i.ref === one.member).account_id === x.id); return 'units' in m ? m.units : 'none'; };
    return [page.total_units, of(p), of(q), of(r)];
  };
  assert.deepEqual(await told(p), [28, 1, 7, 20]);
  forget(s, q);
  s.sqlite.prepare('UPDATE consents SET withdrawn_at = ? WHERE account_id = ?').run(s.clock.now, r.id);
  assert.deepEqual([await told(p), await told(q)], [[28, 1, 'none', 'none'], [28, 1, 7, 'none']]); // one's own stays for oneself
  s.sqlite.prepare("INSERT INTO consents (account_id, agreed_at, words_version) VALUES (?, ?, 'older words')").run(q.id, s.clock.now);
  assert.deepEqual(await told(p), [28, 1, 'none', 'none']);
  for (const x of [q, r]) assert.equal((await agree(x)).status, 200);
  assert.deepEqual(await told(p), [28, 1, 7, 20]);
});

test('without consent an owner can keep people safe, hand over and delete, and nothing else', async (t) => {
  const s = await people(t, 3);
  const [one, two, three] = s.everybody;
  const group = await one.create();
  const token = await one.link(group);
  for (const p of [two, three]) await p.join(token);
  const [second, third] = [two, three].map((p) => s.all('SELECT ref FROM group_members WHERE account_id = ?', p.id)[0].ref);
  const set = (member, owner, mayInvite) => one.post('member', { group, member, owner, may_invite: mayInvite });
  await set(second, null, true);
  forget(s, one);
  assert.deepEqual(said(await one.post('about', { group, about: 'New words', from: '' })), MISSING);
  assert.deepEqual(said(await set(third, null, true)), MISSING);
  assert.deepEqual(said(await set(third, true, true)), MISSING);
  assert.deepEqual(s.all('SELECT about FROM groups'), [{ about: null }]);
  assert.deepEqual(s.all('SELECT role, may_invite FROM group_members WHERE ref = ?', third), [{ role: 'MEMBER', may_invite: 0 }]);
  for (const answer of [await set(second, null, false), await one.post('remove', { group, member: third }), await one.post('withdraw', { group }), await set(second, true, null)]) assert.equal(answer.status, 200);
  assert.deepEqual(s.all('SELECT role, may_invite FROM group_members WHERE ref = ?', second), [{ role: 'OWNER', may_invite: 0 }]);
  assert.equal((await one.post('delete', { group, agreed: true })).status, 200);
});

test('the database keeps each agreement as it was, and takes nothing new of who has taken it back', async (t) => {
  const s = await people(t, 2);
  const [one, two] = s.everybody;
  const group = await one.create();
  const mine = await two.count(5);
  const run = (sql, ...values) => s.sqlite.prepare(sql).run(...values);
  for (const change of ["words_version = 'other'", 'agreed_at = 1', `account_id = '${one.id}'`]) assert.throws(() => run(`UPDATE consents SET ${change} WHERE account_id = ?`, two.id), /CONSENT_FIXED/);
  assert.throws(() => run('UPDATE consents SET withdrawn_at = agreed_at - 1'), /CHECK/);
  run('UPDATE consents SET withdrawn_at = agreed_at WHERE account_id = ?', two.id);
  for (const value of ['NULL', 'agreed_at + 1']) assert.throws(() => run(`UPDATE consents SET withdrawn_at = ${value} WHERE account_id = ?`, two.id), /CONSENT_FIXED/);
  assert.deepEqual(said(await two.send(two.submission(5))), MISSING);
  assert.equal((await two.correct(mine, 2)).status, 201);
  assert.throws(() => run("INSERT INTO ledger SELECT NULL, account_id, 'op-new', salawat_type_id, 'ADD', 5, source, group_id, accepted_at, effective_at, occurred_local_date, attributed_local_date, attributed_month, late_attribution, NULL, NULL, 'x' FROM ledger WHERE kind = 'ADD'"), /CONSENT_MISSING/);
  assert.throws(() => run("INSERT INTO group_members VALUES (?, ?, ?, 'MEMBER', 0, '2027-01-01', 'v1')", group, two.id, 'a'.repeat(32)), /CONSENT_MISSING/);
  assert.equal((await agree(two)).status, 200);
  assert.equal((await two.send(two.submission(1))).status, 201);
  assert.equal(s.all('SELECT * FROM consents WHERE account_id = ?', two.id).length, 2);
});

test('a count that was stored before gets its first answer again, and agreeing lets counting go on', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  const sent = p.submission(5);
  const first = await p.send(sent);
  forget(s, p);
  const again = await p.send(sent);
  assert.deepEqual([again.status, again.body], [200, first.body]);
  const waiting = p.submission(3);
  assert.deepEqual(said(await p.send(waiting)), MISSING);
  for (const wrong of [{}, { agreed: false }, { agreed: true, more: 1 }]) assert.deepEqual(said(await agree(p, wrong)), [400, 'VALIDATION_FAILED']);
  assert.equal((await agree(p)).status, 200);
  assert.equal((await p.send(waiting)).status, 201);
  assert.equal(await p.lifetime(), 8);
});

test('consent to older words is asked for again, each agreement is kept, and deleting the account removes them', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  forget(s, p);
  s.sqlite.prepare("INSERT INTO consents (account_id, agreed_at, words_version) VALUES (?, 5, 'older')").run(p.id);
  assert.equal((await p.ask('GET /v1/session')).body.consented, false);
  assert.deepEqual(said(await p.send(p.submission(1))), MISSING);
  await agree(p);
  s.clock.now += 1000;
  assert.equal((await agree(p)).status, 200); // sent again after a lost answer: nothing new was agreed to
  assert.deepEqual(s.all('SELECT agreed_at, words_version FROM consents ORDER BY agreed_at'), [{ agreed_at: 5, words_version: 'older' }, { agreed_at: NOW, words_version: 'made-up-consent-1' }]);
  await p.remove();
  assert.deepEqual(s.all('SELECT * FROM consents'), []);
});
