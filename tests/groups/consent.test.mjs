// Consent at sign-up (#165 part 2): without it nothing new is counted and no group is made, joined or invited to. Reading,
// correcting, leaving and deleting go on. Synthetic data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOW } from '../signin/lib/service.mjs';
import { people, said } from './lib/people.mjs';

const MISSING = [403, 'CONSENT_MISSING'];
/** As somebody who signed up before consent was asked for. */
const forget = (s, p) => s.sqlite.prepare('DELETE FROM consents WHERE account_id = ?').run(p.id);
const agree = (p, body = { agreed: true }) => p.ask('POST /v1/consent', { headers: { 'x-account': p.account }, body });

test('sign-up keeps which words were agreed to and when, and the app is told', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  assert.deepEqual(s.all('SELECT * FROM consents'), [{ account_id: p.id, agreed_at: NOW, words_version: 'made-up-consent-1' }]);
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

test('consent to older words is asked for again, and deleting the account removes it', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  s.sqlite.prepare("UPDATE consents SET words_version = 'older'").run();
  assert.equal((await p.ask('GET /v1/session')).body.consented, false);
  assert.deepEqual(said(await p.send(p.submission(1))), MISSING);
  await agree(p);
  assert.deepEqual(s.all('SELECT words_version FROM consents'), [{ words_version: 'made-up-consent-1' }]);
  await p.remove();
  assert.deepEqual(s.all('SELECT * FROM consents'), []);
});
