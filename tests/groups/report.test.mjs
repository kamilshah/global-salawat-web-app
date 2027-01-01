// Reporting a problem (#165 part 5): made-up people, made-up words. SQLite here, D1's engine in `npm run test:d1`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { LONGEST_REPORT, REASONS, cleanReport } from '../../src/groups/report.mjs';
import { DAY, GROUP_SETTINGS, people, said } from './lib/people.mjs';

const BAD = [400, 'VALIDATION_FAILED'];
const LIMIT = [422, 'REPORT_LIMIT'];
/** One owns "Blue Garden" with two in it; three is in another group. */
async function garden(t, more) {
  const s = await people(t, 3, more);
  const [one, two, three] = s.everybody;
  const { body: { group } } = await one.post('create', { key: crypto.randomUUID(), name: 'Blue Garden', about: 'Made-up purpose', agreed: true });
  await two.join(await one.link(group));
  const other = await three.create('Other group');
  const ref = async (p, g = group) => (await p.page(g)).members.find((m) => m.you).member;
  const report = (p, body = {}) => p.post('report', { group, key: crypto.randomUUID(), subject: 'GROUP', reason: 'ABUSE', words: 'Secret made-up words', ...body });
  const stored = () => s.all('SELECT * FROM reports ORDER BY rowid').map(({ id, dealt_day, dealt_why, ...row }) => row);
  return { ...s, one, two, three, group, other, ref, report, stored };
}
const today = (s) => new Date(s.clock.now).toISOString().slice(0, 10);

test('a member reports the group, somebody in it or a concern, with the words and names as they are', async (t) => {
  const s = await garden(t);
  const member = await s.ref(s.one);
  for (const body of [{}, { subject: 'MEMBER', member, reason: 'PRETENDING', words: '' }, { subject: 'SAFETY', reason: 'DANGER', words: ' See https://example.com\r\nor 07700 900123\u0007 ' }]) {
    const { status, body: answer } = await s.report(s.two, body);
    assert.deepEqual([status, answer], [201, {}]);
  }
  const copy = { day: today(s), reporter_id: s.two.id, group_id: s.group, group_name: 'Blue Garden', group_about: 'Made-up purpose', reported_id: null, reported_name: null };
  const expected = [
    { ...copy, subject: 'GROUP', reason: 'ABUSE', words: 'Secret made-up words' },
    { ...copy, subject: 'MEMBER', reason: 'PRETENDING', words: null, reported_id: s.one.id, reported_name: 'Blue Lantern' },
    { ...copy, subject: 'SAFETY', reason: 'DANGER', words: 'See https://example.com\nor 07700 900123' },
  ];
  assert.deepEqual(s.stored(), expected);
  // Changing what was reported hides nothing.
  await s.one.post('about', { group: s.group, about: 'Harmless', from: 'Made-up purpose' });
  await s.one.ask('POST /v1/me/name', { headers: { 'x-account': s.one.account }, body: { name: 'New Name' } });
  await s.one.post('remove', { group: s.group, member: await s.ref(s.two) });
  assert.deepEqual(s.stored(), expected);
});

test('only a member reports, also with groups switched off, and nothing else is taken', async (t) => {
  const groupKinds = { private: true, public: true };
  const s = await garden(t, { groupKinds });
  assert.deepEqual(said(await s.report(s.three)), [404, 'GROUP_NOT_FOUND']);
  assert.deepEqual(said(await s.report(s.three, { group: 'none' })), [404, 'GROUP_NOT_FOUND']);
  const [own, theirs, elsewhere] = [await s.ref(s.two), await s.ref(s.one), await s.ref(s.three, s.other)];
  assert.deepEqual(said(await s.report(s.two, { subject: 'MEMBER', member: elsewhere })), [404, 'NOT_FOUND']);
  for (const wrong of [{ key: 'x' }, { subject: 'OTHER' }, { reason: 'NONE' }, { reason: 'toString' }, { words: 7 }, { words: 'x'.repeat(LONGEST_REPORT + 1) }, { more: 1 },
    { subject: 'MEMBER' }, { member: theirs }, { subject: 'MEMBER', member: own }, { subject: 'MEMBER', member: 7 }, { reason: 'OTHER', words: ' ' }]) assert.deepEqual(said(await s.report(s.two, wrong)), BAD, JSON.stringify(wrong));
  assert.deepEqual(said(await s.two.post('report', {}, { origin: 'https://example.org' })), [403, 'NOT_FROM_THE_APP']);
  assert.deepEqual(s.stored(), []);
  Object.assign(groupKinds, { private: false, public: false });
  assert.equal((await s.report(s.two, { words: '𝔸'.repeat(LONGEST_REPORT) })).status, 201);
});

test('what changes between the look and the save stores nothing', async (t) => {
  const s = await garden(t);
  const member = await s.ref(s.one);
  const leaves = (p) => () => s.sqlite.exec(`UPDATE group_members SET role = 'OWNER'; DELETE FROM group_members WHERE account_id = '${p.id}' AND group_id = '${s.group}'`);
  s.between.act = leaves(s.one);
  assert.deepEqual(said(await s.report(s.two, { subject: 'MEMBER', member })), [404, 'NOT_FOUND']);
  await s.three.join(await s.two.link(s.group));
  s.between.act = leaves(s.three);
  assert.deepEqual(said(await s.report(s.three)), [404, 'GROUP_NOT_FOUND']);
  assert.deepEqual(s.stored(), []);
});

test('a report sent again after a lost answer is one report, also once the limit is reached or the person was removed', async (t) => {
  const s = await garden(t);
  const key = crypto.randomUUID();
  for (let i = 0; i < 2; i += 1) assert.equal((await s.report(s.two, { key })).status, 201);
  assert.equal(s.stored().length, 1);
  assert.equal((await s.report(s.one, { key })).status, 201, 'the same key of somebody else is another report');
  assert.equal(s.stored().length, 2);
  for (let i = 1; i < GROUP_SETTINGS.MAX_REPORTS; i += 1) await s.report(s.two);
  await s.one.post('remove', { group: s.group, member: await s.ref(s.two) });
  assert.equal((await s.report(s.two, { key })).status, 201);
});

test('there are only so many a day for each person, in all groups together', async (t) => {
  const s = await garden(t);
  const second = await s.two.create('Second group');
  assert.equal((await s.report(s.two, { group: second })).status, 201);
  for (let i = 1; i < GROUP_SETTINGS.MAX_REPORTS; i += 1) assert.equal((await s.report(s.two)).status, 201);
  for (const group of [s.group, second]) assert.deepEqual(said(await s.report(s.two, { group })), LIMIT);
  assert.equal(s.stored().length, GROUP_SETTINGS.MAX_REPORTS);
  assert.equal((await s.report(s.one)).status, 201, 'somebody else');
  await s.two.post('delete', { group: second, agreed: true });
  assert.deepEqual(said(await s.report(s.two)), LIMIT, 'deleting the group gives none back');
  s.clock.now += DAY;
  assert.equal((await s.report(s.two)).status, 201, 'the next day');
});

test('nobody in the group is told of a report, and nothing of it is logged', async (t) => {
  const lines = [];
  const s = await garden(t, { log: (line) => lines.push(JSON.stringify(line)) });
  const look = async () => JSON.stringify(await Promise.all([s.one, s.two].flatMap((p) => [p.page(s.group), p.get('/v1/groups').then((r) => r.body), p.get('/v1/session').then((r) => r.body)])));
  const before = await look();
  await s.report(s.two, { subject: 'MEMBER', member: await s.ref(s.one) });
  assert.equal(await look(), before);
  const line = lines.find((l) => l.includes('group-report'));
  assert.deepEqual(JSON.parse(line), { event: 'group-report', status: 201, outcome: 'SENT' });
});

test('deleting the reporter, the reported person or the group takes what is theirs, and the accounts go whole', async (t) => {
  const s = await garden(t);
  const member = await s.ref(s.two);
  await s.report(s.one, { subject: 'MEMBER', member });
  await s.report(s.two);
  assert.equal((await s.two.remove()).status, 200);
  const [about, by] = s.stored();
  assert.deepEqual([about.reported_id, about.reported_name, about.words, about.reporter_id, about.reason], [null, null, null, s.one.id, 'ABUSE']);
  assert.deepEqual([by.reporter_id, by.words, by.group_name], [null, null, 'Blue Garden']);
  assert.equal((await s.one.post('delete', { group: s.group, agreed: true })).status, 200);
  assert.equal((await s.one.remove()).status, 200);
  const empty = { reporter_id: null, group_id: null, reported_id: null, words: null, group_name: null, group_about: null, reported_name: null, day: today(s), reason: 'ABUSE' };
  assert.deepEqual(s.stored(), [{ ...empty, subject: 'MEMBER' }, { ...empty, subject: 'GROUP' }]);
});

test('the words keep what somebody wrote, without hidden characters', () => {
  assert.equal(cleanReport(' a\tb\r\nc\u0000\u202e\u200b\ud800 क्\u200dष 👍🏽 '), 'a b\nc क्\u200dष 👍🏽');
  for (const none of ['', ' \n ', '\u200b']) assert.equal(cleanReport(none), null);
  for (const wrong of [undefined, null, 5, 'x'.repeat(LONGEST_REPORT + 1)]) assert.equal(cleanReport(wrong), undefined);
  assert.ok(Object.keys(REASONS).every((reason) => reason.length <= 20));
});
