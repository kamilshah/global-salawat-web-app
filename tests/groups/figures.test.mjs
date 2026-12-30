// The published total of a public group (#151 scope 6): made by the timer, rounded, and never live. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { localDatabase } from '../../src/db/local.mjs';
import { createGroupFigures } from '../../src/groups/figures.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { GROUP_SETTINGS, people } from './lib/people.mjs';

const INTERVAL = 60_000;
const SETTINGS = { PUB_INTERVAL: INTERVAL, STEP: 100, MIN_PEOPLE: 5 };

/** n people; the first has made a public group and `joined` of the others are in it too. */
async function open(t, n = 5, joined = 4) {
  const s = await people(t, n, { countSettings: { ...TEST_VALUES, MAX_UNITS_PER_OP: 1000 }, groupSettings: { ...GROUP_SETTINGS, MAX_MEMBERS: 10 } });
  const [p, ...others] = s.everybody;
  const { body: { group } } = await p.post('create', { key: crypto.randomUUID(), name: 'Open circle', agreed: true, public: true });
  for (const x of others.slice(0, joined)) await x.post('join-public', { group, agreed: true });
  const figures = createGroupFigures({ db: localDatabase(s.sqlite), clock: () => s.clock.now, log: () => {}, settings: SETTINGS });
  const member = others[0];
  /** The next run of the timer, and what a member who is no owner is then told. */
  const run = async () => { s.clock.now += INTERVAL; await figures.run(); return (await member.page(group)).shown_units; };
  /** The other four count one each, so that with `p` five have taken part. */
  const four = async () => { for (const x of others) await x.count(1, group); };
  return { ...s, group, p, others, member, figures, run, four };
}

test('a first total appears once 5 different people have counted and it has reached 100, rounded down', async (t) => {
  const { p, others: [a, b, c, d], group, run } = await open(t);
  await p.count(250, group);
  for (const x of [a, b, c]) await x.count(1, group);
  await a.count(1, group); // the same person again
  assert.equal(await run(), undefined); // five have joined, four have counted
  await d.count(1, group);
  assert.equal(await run(), 200);
});

test('under 100 there is no total', async (t) => {
  const { p, group, run, four } = await open(t);
  await four();
  await p.count(95, group);
  assert.equal(await run(), undefined);
  await p.count(1, group);
  assert.equal(await run(), 100);
});

test('it moves only after 5 different people have counted since it last changed, down as well as up', async (t) => {
  const { p, others: [a, b, c, d], group, run, four } = await open(t);
  await four();
  const id = await p.count(250, group);
  assert.equal(await run(), 200);
  for (const x of [a, b, c, d]) await x.count(100, group);
  await a.count(100, group); // the same person again
  assert.equal(await run(), 200); // four people
  await p.count(1, group);
  assert.equal(await run(), 700);
  assert.equal((await p.correct(id, 250)).status, 201);
  assert.equal(await run(), 700); // a correction is not taking part
  for (const x of [p, a, b, c, d]) await x.count(1, group);
  assert.equal(await run(), 500);
});

test('it changes at most once in an interval, and a member is told nothing live', async (t) => {
  const { p, others: [a, b, c, d], group, figures, member, clock, four } = await open(t);
  await four();
  await p.count(100, group);
  clock.now += INTERVAL;
  await figures.run();
  for (const x of [p, a, b, c, d]) await x.count(100, group);
  await figures.run();
  const page = await member.page(group);
  assert.deepEqual([page.shown_units, page.total_units], [100, undefined]);
  assert.equal((await member.get('/v1/groups')).body.groups[0].shown_units, 100);
  assert.equal((await a.get('/v1/groups/public')).body.groups[0].shown_units, 100);
  clock.now += INTERVAL;
  await figures.run();
  assert.equal((await member.page(group)).shown_units, 600);
});

test('who leaves or deletes their account has still taken part, and a deleted group leaves nothing', async (t) => {
  const { p, others: [a, b, c, d], group, run, all, four } = await open(t);
  await four();
  await p.count(100, group);
  assert.equal(await run(), 100);
  for (const x of [a, b, c, d, p]) await x.count(100, group);
  await c.post('leave', { group });
  await d.remove();
  assert.equal(await run(), 600);
  assert.equal(all('SELECT * FROM group_takes WHERE account_id = ?', d.id).length, 0);
  await p.post('delete', { group, agreed: true });
  assert.deepEqual([all('SELECT * FROM group_takes'), all('SELECT * FROM group_figures')], [[], []]);
});

test('after a restore the totals are cleared, and the timer makes them again', async (t) => {
  const { p, others: [a, b, c, d], group, run, figures, member, four } = await open(t);
  await four();
  await p.count(100, group);
  assert.equal(await run(), 100);
  for (const x of [a, b, c, d, p]) await x.count(1, group); // counted, and not yet published
  await figures.clear();
  assert.equal((await member.page(group)).shown_units, undefined);
  assert.equal(await run(), undefined); // not until five have counted again
  for (const x of [a, b, c, d, p]) await x.count(100, group);
  assert.equal(await run(), 600);
});

test('a private group has none, and no value is taken for granted', async (t) => {
  const { p, others: [a], run, all, sqlite } = await open(t);
  const hidden = await p.create('Private circle');
  await a.join(await p.link(hidden));
  await p.count(500, hidden);
  await run();
  assert.equal((await a.page(hidden)).shown_units, undefined);
  assert.deepEqual(all('SELECT * FROM group_figures WHERE group_id = ?', hidden), []);
  assert.throws(() => createGroupFigures({ db: localDatabase(sqlite), clock: Date.now, log: () => {}, settings: { ...SETTINGS, MIN_PEOPLE: undefined } }), /TBD/);
});
