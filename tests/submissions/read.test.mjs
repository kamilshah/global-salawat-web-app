// GET /v1/me/totals and GET /v1/me/entries (#96). Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { dump, insert } from '../db/lib/database.mjs';
import { MINUTE, NOW, op, service } from './lib/service.mjs';

const HOUR = 60 * MINUTE;
const TODAY = '2027-01-31';
const refusal = (result) => [result.status, result.body.code, result.body.retryable];
/** The totals, without the day and time of the server, which have their own test. */
const sums = ({ body: { today, now, ...rest } }) => rest;
const days = (result) => Object.fromEntries(result.body.days.map((d) => [d.local_date, d.units]));

/** A service with one more account, acct-3, in the given zone. */
function inZone(zone, at = NOW) {
  const s = service();
  s.clock.now = Date.parse(at) || at;
  insert(s.sqlite, 'accounts', { id: 'acct-3', zone, created_at: 0 });
  let n = 100;
  return { ...s, at: async (time, units) => { s.clock.now = Date.parse(time); assert.equal((await s.send(n += 1, { account: 'acct-3', units })).status, 201); } };
}
const move = (s, zone) => insert(s.sqlite, 'timezone_history', { account_id: 'acct-3', effective_from: s.clock.now, zone });

test('totals give the lifetime and each day of this month, net of corrections', async () => {
  const s = service();
  s.clock.now = NOW - 40 * 24 * HOUR;
  await s.send(1, { units: 7 });
  s.clock.now = NOW - 24 * HOUR;
  const { body: { submission_id: id } } = await s.send(2, { units: 5 });
  s.clock.now = NOW;
  await s.send(3, { units: 4 });
  await s.send(4, { units: 2 });
  await s.send(1, { account: 'acct-2', units: 50 });
  await s.correct(5, id, 2);
  const result = await s.totals('');
  assert.equal(result.status, 200);
  assert.deepEqual(sums(result), { lifetime_units: 16, days: [{ local_date: '2027-01-30', units: 3 }, { local_date: TODAY, units: 6 }] });
  assert.deepEqual(result.headers, { 'cache-control': 'private, no-store', 'content-type': 'application/json' });
  for (const [query, expected] of [['?from=2027-01-31', { [TODAY]: 6 }], ['?to=2027-01-30', { '2027-01-30': 3 }], ['?from=2027-01-01&to=2027-01-29', {}], ['?from=2027-01-30&to=2027-01-31', { '2027-01-30': 3, [TODAY]: 6 }]]) {
    const part = await s.totals(query);
    assert.deepEqual([days(part), part.body.lifetime_units], [expected, 16], query);
  }
});

test('the totals say which day it is for the account, and the time, from the clock reading that the days are read for', async () => {
  const s = inZone('Pacific/Kiritimati', '2027-01-31T09:59:59.999Z');
  const day = async () => { const { body } = await s.totals('', 'acct-3'); return [body.today, body.now]; };
  assert.deepEqual(await day(), ['2027-01-31', '2027-01-31T09:59:59.999Z']);
  s.clock.now += 1;
  assert.deepEqual(await day(), ['2027-02-01', '2027-01-31T10:00:00.000Z']);
  move(s, 'UTC');
  assert.deepEqual(await day(), ['2027-01-31', '2027-01-31T10:00:00.000Z']);
  let readings = 0;
  const once = service({ clock: () => { readings += 1; return NOW; } });
  await once.totals('');
  assert.equal(readings, 1);
});

test('an account with nothing has a lifetime of 0, no days and no entries', async () => {
  const s = service();
  await s.send(1, { account: 'acct-2' });
  assert.deepEqual(sums(await s.totals('')), { lifetime_units: 0, days: [] });
  assert.deepEqual((await s.entries(TODAY)).body, { entries: [] });
});

test('entries are the own submissions of one day, newest first, with what is left of each', async () => {
  const s = service();
  s.clock.now = NOW - 24 * HOUR;
  await s.send(9);
  s.clock.now = NOW;
  const first = (await s.send(1, { units: 5 })).body;
  const second = (await s.send(2, { units: 4, source: 'MANUAL' })).body; // the same time as the first
  s.clock.now += MINUTE;
  const third = (await s.send(3, { units: 6 })).body;
  await s.send(1, { account: 'acct-2' });
  await s.correct(4, first.submission_id, 5);
  await s.correct(5, third.submission_id, 1);
  const result = await s.entries(TODAY);
  assert.equal(result.status, 200);
  assert.deepEqual(result.headers, { 'cache-control': 'private, no-store', 'content-type': 'application/json' });
  assert.deepEqual(result.body, { entries: [{ ...third, units: 5, source: 'TAP', group: null }, { ...second, units: 4, source: 'MANUAL', group: null }, { ...first, units: 0, source: 'TAP', group: null }] });
});

test('a day follows the zone of the account, on both sides of midnight, at the edges of the world and of a month', async () => {
  const cases = [
    ['Etc/GMT-14', [['2027-01-31T09:59:59.999Z', '2027-01-31'], ['2027-01-31T10:00:00.000Z', '2027-02-01']]],
    ['Etc/GMT+12', [['2027-02-01T11:59:59.999Z', '2027-01-31'], ['2027-02-01T12:00:00.000Z', '2027-02-01']]],
    ['America/New_York', [['2027-03-14T04:59:59Z', '2027-03-13'], ['2027-03-14T05:00:00Z', '2027-03-14'], ['2027-03-15T03:59:59Z', '2027-03-14'], ['2027-03-15T04:00:00Z', '2027-03-15']]], // 23 hours
    ['America/New_York', [['2027-11-07T03:59:59Z', '2027-11-06'], ['2027-11-07T04:00:00Z', '2027-11-07'], ['2027-11-08T04:59:59Z', '2027-11-07'], ['2027-11-08T05:00:00Z', '2027-11-08']]], // 25 hours
  ];
  for (const [zone, times] of cases) {
    const s = inZone(zone);
    const expected = {};
    for (const [time, date] of times) {
      await s.at(time, 1);
      expected[date] = (expected[date] ?? 0) + 1;
      const month = Object.fromEntries(Object.entries(expected).filter(([d]) => d.startsWith(date.slice(0, 7))));
      const result = await s.totals('', 'acct-3');
      assert.deepEqual(days(result), month, `${zone} ${time}`);
      assert.equal(result.body.lifetime_units, Object.values(expected).reduce((a, b) => a + b), time);
      assert.equal((await s.entries(date, 'acct-3')).body.entries.length, expected[date], time);
    }
  }
});

test('an earlier entry keeps its day after a zone change, and the month is the one in the zone now', async () => {
  const s = inZone('Etc/GMT-14');
  await s.at('2027-01-31T10:00:00Z', 3); // 1 February there
  move(s, 'Etc/GMT+12'); // where it is still 30 January
  assert.deepEqual(sums(await s.totals('', 'acct-3')), { lifetime_units: 3, days: [] });
  assert.deepEqual(refusal(await s.entries('2027-02-01', 'acct-3')), [400, 'VALIDATION_FAILED', false]);
  assert.equal((await s.entries('2027-01-30', 'acct-3')).status, 200);
  s.clock.now = Date.parse('2027-02-01T12:00:00Z');
  assert.deepEqual(sums(await s.totals('', 'acct-3')), { lifetime_units: 3, days: [{ local_date: '2027-02-01', units: 3 }] });
  assert.equal((await s.entries('2027-02-01', 'acct-3')).body.entries.length, 1);
});

test('a correction of a late submission lowers the day it was counted on', async () => {
  const s = service({ isOpen: (month) => month !== '2027-01' });
  s.clock.now = NOW + 15 * HOUR;
  const { body } = await s.send(1, { age: 10 * HOUR, units: 5 });
  await s.correct(2, body.submission_id, 2);
  assert.deepEqual(sums(await s.totals('')), { lifetime_units: 3, days: [{ local_date: '2027-02-01', units: 3 }] });
  assert.deepEqual((await s.entries('2027-02-01')).body.entries, [{ ...body, units: 3, source: 'TAP', group: null }]);
  assert.equal(body.late_attribution, true);
});

test('dates outside this month and bad parameters are refused, never adjusted, and return nothing', async () => {
  const s = service();
  await s.send(1);
  const bad = ['2026-12-31', '2027-02-01', '2027-01-32', '2027-1-31', '27-01-31', '2027-01-31T00:00:00Z', '2027-01-31T00:00', '2027-01', '', 'x', '%002027-01-31'];
  const queries = [...bad.flatMap((d) => [`?from=${d}`, `?to=${d}`]), '?from=2027-01-31&to=2027-01-30', '?from=2027-01-01&from=2027-01-02', '?to=2027-01-01&to=2027-01-01', '?account_id=acct-2', '?date=2027-01-31'];
  for (const query of queries) assert.deepEqual(refusal(await s.totals(query)), [400, 'VALIDATION_FAILED', false], query);
  for (const query of ['', ...bad.map((d) => `?date=${d}`), '?date=2027-01-31&date=2027-01-31', '?date=2027-01-31&account_id=acct-2', '?from=2027-01-31']) {
    const result = await s.call('me/entries', { query });
    assert.deepEqual([...refusal(result), Object.keys(result.body)], [400, 'VALIDATION_FAILED', false, ['code', 'retryable', 'message']], query);
  }
});

test('a date that does not exist is refused, also when its month is the current one', async () => {
  const s = service();
  s.clock.now = Date.parse('2027-02-10T10:00:00.000Z');
  await s.send(1);
  for (const [ask, date, status] of [[s.totals, '?from=2027-02-28', 200], [s.totals, '?from=2027-02-30', 400], [s.totals, '?to=2027-02-30', 400], [s.entries, '2027-02-30', 400]]) assert.equal((await ask(date)).status, status, date);
});

test('a day whose entries were all corrected to nothing is still there, with 0', async () => {
  const s = service();
  const { body } = await s.send(1, { units: 3 });
  await s.correct(2, body.submission_id, 3);
  assert.deepEqual(sums(await s.totals('')), { lifetime_units: 0, days: [{ local_date: TODAY, units: 0 }] });
});

test('without a known account nothing is returned, whatever is asked', async () => {
  const s = service();
  await s.send(1);
  const answers = [];
  for (const route of ['me/totals', 'me/entries']) {
    for (const account of [null, 'nobody']) for (const query of ['', '?date=2027-01-31', '?account_id=acct-1', '?from=x']) answers.push(await s.call(route, { account, query }));
    answers.push(await s.call(route, { headers: { 'x-account-id': 'acct-1' }, method: 'POST', body: JSON.stringify({ account_id: 'acct-1' }) }));
  }
  assert.deepEqual(refusal(answers[0]), [401, 'UNAUTHENTICATED', false]);
  for (const result of answers) assert.deepEqual(result, answers[0]);
});

test('a read changes nothing, and is not changed by what others do', async () => {
  const seen = [];
  for (const others of [0, 7]) {
    let n = 0;
    const s = service({ newId: () => `00000000-0000-4000-a000-00000000000${n += 1}` });
    const theirs = service({ sqlite: s.sqlite });
    await s.send(1);
    for (let i = 0; i < others; i += 1) await theirs.send(i, { account: 'acct-2' });
    await s.send(2);
    const before = dump(s.sqlite);
    seen.push([await s.totals(''), await s.entries(TODAY)]);
    assert.deepEqual(dump(s.sqlite), before);
  }
  assert.deepEqual(seen[1], seen[0]);
});

test('a save between any two steps never gives a lifetime and days that disagree', async () => {
  let n = 0;
  let busy = true;
  const s = service({ wrap: (db) => ({ ...db, all: async (...a) => { if (!busy) { busy = true; await s.send(n += 1, { units: 1 }); busy = false; } return db.all(...a); } }) });
  await s.send(50);
  busy = false;
  const { body } = await s.totals('');
  assert.ok(n >= 2, 'something was saved between the steps');
  assert.equal(body.lifetime_units, body.days.reduce((sum, d) => sum + d.units, 0));
});

test('a missing counter is an error, not a lifetime of nothing, and logs hold only the outcome', async () => {
  const s = service();
  await s.send(1);
  s.logs.length = 0;
  await s.totals('');
  await s.entries(TODAY);
  await s.entries('2026-01-01');
  s.sqlite.exec('DELETE FROM account_counters');
  assert.deepEqual(refusal(await s.totals('')), [500, 'INTERNAL', true]);
  assert.deepEqual(s.logs, [
    { event: 'totals', status: 200, outcome: 'READ' }, { event: 'entries', status: 200, outcome: 'READ' },
    { event: 'entries', status: 400, outcome: 'VALIDATION_FAILED' }, { event: 'totals', status: 500, outcome: 'INTERNAL', reason: 'COUNTER_MISSING' },
  ]);
});
