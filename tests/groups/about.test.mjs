// What a group is for (#145, GR-7): made-up people, made-up words. SQLite here, D1's engine in `npm run test:d1`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ABOUT_WRONG, LONGEST_ABOUT, cleanAbout } from '../../src/groups/about.mjs';
import { GROUP_SETTINGS, people, said } from './lib/people.mjs';

const BAD = [400, 'VALIDATION_FAILED'];
const WIDE = '𝔸'; // four bytes

test('words that are allowed are kept as typed, without the space around them', () => {
  for (const words of ['Every Friday 18:30 31-12-2026', '01-01-2027 - 31-03-2027', '10 20 30 40 50', '100 000 000', '100 000 000 000', 'Mondays @ 7pm', 'From 01-01-2027 31-03-2027', 'Read slowly.Then submit',
    '1. Sit down\n2. Recite\n\nThank you', 'e.g. after dinner', 'Made-up instructions', 'क्\u200dष']) assert.deepEqual(cleanAbout(words), { text: words }, words);
  assert.deepEqual(cleanAbout('  Made up.\r\nSecond line  \n'), { text: 'Made up.\nSecond line' });
  for (const empty of ['', '   ', '\n\n']) assert.deepEqual(cleanAbout(empty), { text: null }, JSON.stringify(empty));
  assert.deepEqual(cleanAbout(WIDE.repeat(LONGEST_ABOUT)), { text: WIDE.repeat(LONGEST_ABOUT) });
});

test('each kind that is refused is refused with its reason', () => {
  const cases = {
    LONG: [WIDE.repeat(LONGEST_ABOUT + 1), 'x'.repeat(LONGEST_ABOUT + 1)],
    UNSEEN: ['a\u0007b', 'a\tb', 'a\u200bb', 'a\u200db c'.replace('b c', ' c')],
    BREAKS: ['a\n\n\nb'],
    MARKS: ['a\u0301\u0301\u0301\u0301'],
    LINK: ['write to made-up@example', 'see https://x', 'www.made', 'WWW.EXAMPLE.COM', 'go to example.com', 'ｅｘａｍｐｌｅ．ｃｏｍ'],
    PHONE: ['+44 20 7946 0958', '(020) 7946 0958', '07700 900123', 'call 0 7 7 0 0 9 0 0 1', '+1.555.010.9999', 'ring ٠١٢٣٤٥٦٧٨', '01.55.50.10.99', '06-12-34-56-78', '01.02.03-04-05'],
  };
  for (const [wrong, all] of Object.entries(cases)) {
    for (const words of all) assert.deepEqual(cleanAbout(words), { wrong }, `${wrong}: ${JSON.stringify(words)}`);
    assert.equal(typeof ABOUT_WRONG[wrong], 'string', wrong);
  }
  for (const given of [undefined, null, 5]) assert.equal(cleanAbout(given).text, undefined, String(given));
});

const make = (p, about, key = crypto.randomUUID()) => p.post('create', { key, name: 'Test group', agreed: true, ...(about === undefined ? {} : { about }) });
const save = (p, group, about, from) => p.post('about', { group, about, from });
const stored = (p0, group) => p0.all('SELECT about FROM groups WHERE id = ?', group)[0]?.about;

test('a group is made with or without words, and whoever opens a working link sees them', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const { body: none } = await make(p);
  assert.deepEqual(['about' in none, 'about' in (await p.page(none.group)), stored(s, none.group)], [false, false, null]);
  const { body: made } = await make(p, ' For the made-up class \n');
  assert.deepEqual([made.about, (await p.page(made.group)).about, stored(s, made.group)], Array(3).fill('For the made-up class'));
  assert.deepEqual((await make(p, 'a@example')).status, 400);
  assert.deepEqual(said(await make(p, 7)), BAD);
  const token = await p.link(made.group);
  assert.deepEqual((await q.post('look', { token })).body, { name: 'Test group', about: 'For the made-up class' });
  await q.join(token);
  assert.equal((await q.page(made.group)).about, 'For the made-up class');
  assert.ok(!('about' in (await q.get('/v1/groups')).body.groups[0]), 'the list holds no words');
});

test('creating again after a lost answer gives what was stored', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  const key = crypto.randomUUID();
  const { body: first } = await make(p, 'The first words', key);
  const { body: again } = await make(p, 'Other words', key);
  assert.deepEqual([again.group, again.about, stored(s, first.group)], [first.group, 'The first words', 'The first words']);
});

test('owners change the words, from the words they started from', async (t) => {
  const s = await people(t, 3);
  const [p, q, stranger] = s.everybody;
  const { body: { group } } = await make(p, 'Old words');
  await q.join(await p.link(group));
  assert.deepEqual(said(await save(q, group, 'Mine', 'Old words')), [403, 'NOT_ALLOWED']);
  assert.deepEqual(said(await save(stranger, group, 'Mine', 'Old words')), [404, 'GROUP_NOT_FOUND']);
  assert.deepEqual((await save(p, group, ' New words ', 'Old words')).status, 200);
  assert.equal(stored(s, group), 'New words');
  assert.deepEqual((await save(p, group, 'New words', 'Old words')).status, 200, 'a try sent again');
  const ref = (await p.page(group)).members.find((m) => !m.you).member;
  await p.post('member', { group, member: ref, owner: true, may_invite: null });
  assert.deepEqual(said(await save(q, group, 'Theirs', 'Old words')), [409, 'ABOUT_CHANGED']);
  assert.equal(stored(s, group), 'New words');
  assert.equal((await save(q, group, '', 'New words')).status, 200);
  assert.equal(stored(s, group), null);
  assert.equal((await save(p, group, 'Again', '')).status, 200);
  for (const change of [{ about: 'a@example' }, { about: 7 }, { from: 7 }, { from: undefined }, { more: 1 }]) assert.deepEqual(said(await p.post('about', { group, about: 'x', from: 'Again', ...change })), BAD, JSON.stringify(change));
});

test('an owner who stopped being one meanwhile changes nothing', async (t) => {
  const s = await people(t, 2);
  const [p, q] = s.everybody;
  const { body: { group } } = await make(p, 'Old');
  await q.join(await p.link(group));
  const ref = (await p.page(group)).members.find((m) => !m.you).member;
  await p.post('member', { group, member: ref, owner: true, may_invite: null });
  s.between.act = () => s.sqlite.prepare("UPDATE group_members SET role = 'MEMBER' WHERE account_id = ?").run(q.id);
  assert.deepEqual(said(await save(q, group, 'New', 'Old')), [403, 'NOT_ALLOWED']);
  assert.equal(stored(s, group), 'Old');
});

test('500 characters of four bytes fit when creating and changing, and only those two requests are that large', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  const [one, two] = [WIDE.repeat(LONGEST_ABOUT), '𝔹'.repeat(LONGEST_ABOUT)];
  assert.ok(GROUP_SETTINGS.MAX_TEXT_BODY_BYTES >= 4096 && GROUP_SETTINGS.MAX_BODY_BYTES === 1000);
  const { status, body } = await make(p, one);
  assert.equal(status, 201, body.code);
  assert.equal((await save(p, body.group, two, one)).status, 200);
  assert.equal(stored(s, body.group), two);
  const long = 'x'.repeat(GROUP_SETTINGS.MAX_TEXT_BODY_BYTES);
  assert.deepEqual(said(await save(p, body.group, 'x', long)), BAD, 'more than such a request may hold');
  // Every other request still ends at 1,000 bytes: a longer one is not even looked at.
  assert.deepEqual(said(await p.post('invite', { group: 'x'.repeat(GROUP_SETTINGS.MAX_BODY_BYTES), days: 7 })), BAD);
});

test('the words go with the first step of a deletion, and are in no log line', async (t) => {
  const lines = [];
  const s = await people(t, 1, { log: (line) => lines.push(JSON.stringify(line)) });
  const [p] = s.everybody;
  const { body: { group } } = await make(p, 'Secret made-up words');
  await save(p, group, 'Other made-up words', 'Secret made-up words');
  s.sqlite.exec(`UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE id = '${group}'`);
  assert.equal(stored(s, group), null);
  assert.ok(lines.length > 0);
  assert.ok(!lines.join().includes('made-up words'));
});
