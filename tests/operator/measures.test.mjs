// What an operator does about a report (#165 part 6): taking away the words of a group, and giving a group or a person a neutral name.
// Made-up people only. SQLite here, D1's engine in `npm run test:d1`.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { localDatabase } from '../../src/db/local.mjs';
import { createDeletion } from '../../src/deletion/steps.mjs';
import { said } from '../groups/lib/people.mjs';
import { DAY } from '../signin/lib/service.mjs';
import { desk } from './lib/desk.mjs';

const today = (s) => new Date(s.clock.now).toISOString().slice(0, 10);
const notices = async (p) => (await p.get('/v1/groups')).body.notices;
const inForce = async (s) => (await s.ask(s.one, 'GET', 'reports')).body.measures;
const names = async (s) => (await s.two.page(s.group)).members.map((m) => m.name).sort();
const rename = (p, name) => p.ask('POST /v1/me/name', { headers: { 'x-account': p.account }, body: { name } });
const setAbout = (s, about, from = '') => s.two.post('about', { group: s.group, about, from });
const noted = (s) => s.journal.prepare('SELECT action, target FROM measure_entries ORDER BY rowid').all().map((r) => ({ ...r }));
const ready = async (t) => { const s = await desk(t); await s.enter(); return s; };

test('the words of a group are taken away with a reason, and can’t be written again until the operator allows it', async (t) => {
  const s = await ready(t);
  assert.equal((await s.act('GROUP_ABOUT')).status, 200);
  assert.equal((await s.two.page(s.group)).about, undefined);
  assert.deepEqual(said(await setAbout(s, 'Written again')), [403, 'MEASURE_IN_FORCE']);
  assert.equal((await s.read())[0].then.about, 'Made-up purpose', 'the report keeps what it was about');
  const [measure] = await inForce(s);
  assert.deepEqual({ ...measure, measure: null }, { measure: null, kind: 'GROUP_ABOUT', name: 'Blue Garden', day: today(s), why: 'Made-up reason', lifted_day: null, lifted_why: null });
  assert.equal((await s.lift(measure.measure)).status, 200);
  assert.equal((await setAbout(s, 'Written again')).status, 200);
  assert.equal((await s.act('GROUP_ABOUT')).status, 200, 'and it can be done again');
  assert.equal((await inForce(s)).length, 2);
});

test('a group gets a neutral name', async (t) => {
  const s = await ready(t);
  await s.act('GROUP_NAME');
  const page = await s.two.page(s.group);
  assert.deepEqual([page.name, page.about], ['Renamed group', 'Made-up purpose']);
  const [{ measure }] = await inForce(s);
  assert.deepEqual(said(await s.lift(measure)), [404, 'NOT_FOUND'], 'nothing can name a group again, so there is nothing to lift');
  assert.equal((await inForce(s))[0].lifted_day, null);
});

test('the reported person, or another member, gets a neutral name that they can’t change back until the operator allows it', async (t) => {
  const s = await ready(t);
  await rename(s.three, 'Calm River');
  assert.equal((await s.act('ACCOUNT_NAME')).status, 200);
  assert.deepEqual(await names(s), ['Calm River', 'Renamed person'], 'without a member it is the person in the report');
  assert.deepEqual(said(await rename(s.two, 'Blue Lantern')), [403, 'MEASURE_IN_FORCE']);
  assert.equal((await s.two.ask('GET /v1/session')).body.name, 'Renamed person');
  await s.lift((await inForce(s))[0].measure);
  assert.equal((await rename(s.two, 'Silver Kite')).status, 200);

  const other = (await s.two.page(s.group)).members.find((m) => !m.you).member;
  await s.act('ACCOUNT_NAME', { member: other });
  assert.deepEqual(await names(s), ['Renamed person', 'Silver Kite']);
  assert.equal((await s.one.ask('GET /v1/session')).body.name, 'Blue Lantern', 'nobody else');
});

test('an action needs a reason, a known kind, a report and somebody whom it is about', async (t) => {
  const s = await ready(t);
  const { report } = (await s.read())[0];
  for (const why of ['', ' ', 'x'.repeat(501), 7]) assert.deepEqual(said(await s.act('GROUP_ABOUT', { why })), [400, 'VALIDATION_FAILED']);
  for (const kind of ['', 'GROUP_ELSE', 'toString', 7]) assert.deepEqual(said(await s.act(kind)), [400, 'VALIDATION_FAILED']);
  assert.deepEqual(said(await s.act('GROUP_ABOUT', { member: s.member })), [400, 'VALIDATION_FAILED'], 'a person, for a group');
  assert.deepEqual(said(await s.act('GROUP_ABOUT', { report: 'none' })), [404, 'NOT_FOUND']);
  const elsewhere = await s.three.create('Other group');
  const outside = (await s.three.page(elsewhere)).members[0].member;
  assert.deepEqual(said(await s.act('ACCOUNT_NAME', { member: outside, report })), [404, 'NOT_FOUND'], 'of a group that was not reported');
  await s.report({ subject: 'GROUP', member: undefined, reason: 'PRIVATE' });
  const about = (await s.read()).find((r) => r.reason === 'PRIVATE').report;
  assert.deepEqual(said(await s.act('ACCOUNT_NAME', { report: about })), [404, 'NOT_FOUND'], 'the report is about nobody');
  for (const why of ['', 'x'.repeat(501)]) assert.deepEqual(said(await s.lift('none', why)), [400, 'VALIDATION_FAILED']);
  assert.deepEqual(said(await s.lift('none')), [404, 'NOT_FOUND']);
  assert.deepEqual(s.all('SELECT * FROM measures'), []);
});

test('sent again after a lost answer it is one action, and another reason doesn’t replace the first', async (t) => {
  const s = await ready(t);
  for (let i = 0; i < 2; i += 1) assert.equal((await s.act('ACCOUNT_NAME')).status, 200);
  assert.deepEqual(said(await s.act('ACCOUNT_NAME', { why: 'Something else' })), [409, 'MEASURE_TAKEN']);
  const [{ measure }, ...more] = await inForce(s);
  assert.deepEqual(more, []);
  for (let i = 0; i < 2; i += 1) assert.equal((await s.lift(measure)).status, 200);
  assert.deepEqual(said(await s.lift(measure, 'Something else')), [409, 'MEASURE_TAKEN']);
  assert.deepEqual((await inForce(s)).map((m) => [m.why, m.lifted_why]), [['Made-up reason', 'Made-up change of mind']]);
});

test('the person, or the owners of the group, are told what was done and why, and nobody else is', async (t) => {
  const s = await ready(t);
  assert.equal(await notices(s.two), undefined);
  await s.act('GROUP_ABOUT');
  const other = (await s.two.page(s.group)).members.find((m) => !m.you).member;
  await s.act('ACCOUNT_NAME', { member: other, why: 'For your name' });
  const of = { day: today(s), lifted_day: null, lifted_why: null };
  assert.deepEqual(await notices(s.two), [{ kind: 'GROUP_ABOUT', group: s.group, why: 'Made-up reason', ...of }]);
  assert.deepEqual(await notices(s.three), [{ kind: 'ACCOUNT_NAME', group: null, why: 'For your name', ...of }]);
  assert.equal(await notices(s.one), undefined);
  await s.lift((await inForce(s)).find((m) => m.kind === 'ACCOUNT_NAME').measure);
  assert.deepEqual((await notices(s.three)).map((n) => [n.lifted_day, n.lifted_why]), [[today(s), 'Made-up change of mind']]);
});

test('what was done is kept while it lasts, and 90 days after; then it goes from both databases', async (t) => {
  const s = await ready(t);
  await s.act('GROUP_ABOUT');
  await s.act('GROUP_NAME');
  await s.act('ACCOUNT_NAME');
  await s.lift((await inForce(s)).find((m) => m.kind === 'ACCOUNT_NAME').measure);
  const left = async (days) => { s.clock.now += days * DAY; await s.clean(); return s.all('SELECT kind FROM measures ORDER BY kind').map((r) => r.kind); };
  assert.deepEqual(await left(89), ['ACCOUNT_NAME', 'GROUP_ABOUT', 'GROUP_NAME']);
  assert.deepEqual(await left(1), ['GROUP_ABOUT']);
  await left(31);
  assert.deepEqual(noted(s).map((e) => e.action), ['GROUP_ABOUT'], 'the journal knows only the month');
  assert.throws(() => s.sqlite.exec('DELETE FROM measures'), /MEASURE_FIXED/);
  assert.throws(() => s.sqlite.exec("UPDATE measures SET why = 'Something else'"), /MEASURE_FIXED/);
});

test('it goes with the account or the group, and no longer stands in the way', async (t) => {
  const s = await ready(t);
  for (const kind of ['GROUP_ABOUT', 'GROUP_NAME', 'ACCOUNT_NAME']) await s.act(kind);
  await s.two.post('delete', { group: s.group, agreed: true });
  assert.deepEqual(s.all('SELECT kind FROM measures'), [{ kind: 'ACCOUNT_NAME' }]);
  assert.equal((await s.two.remove()).status, 200);
  assert.deepEqual(s.all('SELECT kind FROM measures'), []);
  assert.deepEqual(await inForce(s), []);
});

test('the journal holds an id, what was done and the month, and no word; if it can’t be written now, the timer does it', async (t) => {
  const s = await ready(t);
  s.journal.exec("CREATE TRIGGER broken BEFORE INSERT ON measure_entries BEGIN SELECT RAISE(ABORT, 'BROKEN'); END");
  assert.equal((await s.act('GROUP_ABOUT')).status, 200, 'done all the same');
  assert.deepEqual(noted(s), []);
  s.journal.exec('DROP TRIGGER broken');
  await s.deletion.goOnAll();
  assert.deepEqual(noted(s), [{ action: 'GROUP_ABOUT', target: s.group }]);
  await s.act('ACCOUNT_NAME');
  await s.lift((await inForce(s)).find((m) => m.kind === 'ACCOUNT_NAME').measure);
  assert.deepEqual(noted(s).slice(1), [{ action: 'ACCOUNT_NAME', target: s.two.id }, { action: 'LIFTED', target: s.two.id }]);
  const text = JSON.stringify(s.journal.prepare('SELECT * FROM measure_entries').all());
  for (const word of ['Made-up', 'Blue', today(s)]) assert.ok(!text.includes(word), word);
  for (const line of s.logs) assert.ok(Object.values(line).every((v) => typeof v === 'number' || /^[A-Z_]+$|^[a-z-]+$/.test(v)), JSON.stringify(line));
});

test('a restore undoes nothing of it, and brings back nothing that was lifted', async (t) => {
  const s = await ready(t);
  const copy = (name) => {
    const path = `/tmp/restore-${crypto.randomUUID()}.sqlite`;
    s.sqlite.prepare('VACUUM INTO ?').run(path);
    t.after(() => rmSync(path, { force: true }));
    return async () => {
      const db = new DatabaseSync(path);
      db.exec('PRAGMA foreign_keys = ON');
      await createDeletion({ db: localDatabase(db), journal: localDatabase(s.journal), clock: () => s.clock.now, log: () => {}, rows: 2 }).deleteAgain();
      const one = (sql, ...values) => Object.values(db.prepare(sql).get(...values) ?? {})[0];
      return {
        name, group: one('SELECT name FROM groups WHERE id = ?', s.group), about: one('SELECT about FROM groups WHERE id = ?', s.group), two: one('SELECT display_name FROM accounts WHERE id = ?', s.two.id),
        inForce: db.prepare('SELECT kind FROM measures WHERE lifted_day IS NULL ORDER BY kind').all().map((r) => r.kind),
      };
    };
  };
  const before = copy('before');
  await s.act('GROUP_ABOUT');
  await s.act('GROUP_NAME');
  await s.act('GROUP_HIDDEN');
  await s.act('ACCOUNT_NAME');
  const during = copy('during');
  await s.lift((await inForce(s)).find((m) => m.kind === 'ACCOUNT_NAME').measure);
  await rename(s.two, 'Silver Kite');
  const after = copy('after');
  const same = { group: 'Renamed group', about: null, inForce: ['GROUP_ABOUT', 'GROUP_HIDDEN', 'GROUP_NAME'] };
  assert.deepEqual(await before(), { name: 'before', two: 'Renamed person', ...same });
  assert.deepEqual(await during(), { name: 'during', two: 'Renamed person', ...same });
  assert.deepEqual(await after(), { name: 'after', two: 'Silver Kite', ...same });

  // What has gone from the app after its time is not done anew by what the journal still holds.
  s.clock.now += 90 * DAY;
  await s.clean();
  const late = copy('late');
  assert.equal(noted(s).filter((e) => e.action === 'LIFTED').length, 1);
  assert.equal((await late()).two, 'Silver Kite');
});
