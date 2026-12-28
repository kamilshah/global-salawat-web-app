// When the public total changes and when it doesn't (#121). Local SQLite, not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPublicTotal } from '../../src/total/batch.mjs';
import { drift } from '../submissions/lib/oracle.mjs';
import { HOUR, NOW, VALUES, four, open } from './lib/total.mjs';

const right = (s) => assert.deepEqual(drift(s.sqlite, { now: 1e15, retention: 1 }), []);

test('it publishes at exactly enough people, now and ever, and at exactly enough difference; at one fewer it doesn’t', async () => {
  for (const [change, outcome] of [
    [{}, 'PUBLISHED'], [{ PUB_MIN_CONTRIBUTORS: 4 }, 'PUBLISHED'], [{ PUB_MIN_CONTRIBUTORS: 5 }, 'NOT_YET'], [{ PUB_MIN_TOTAL_CONTRIBUTORS: 5 }, 'NOT_YET'],
    [{ PUB_MIN_DELTA: 30 }, 'PUBLISHED'], [{ PUB_MIN_DELTA: 31 }, 'NOT_YET'],
  ]) {
    const s = four();
    assert.equal(await s.batch({ ...VALUES, ...change }), outcome, JSON.stringify(change));
    assert.equal(s.shown(), outcome === 'PUBLISHED' ? 30 : null);
    assert.deepEqual(s.people(), outcome === 'PUBLISHED' ? [2, 0] : [1, 4]);
    right(s);
  }
});

test('the value is the exact total rounded down, and its basis is what it was made of', async () => {
  const s = four();
  s.count('a', 9);
  s.correct('a', s.first, 2);
  await s.batch();
  assert.deepEqual(s.basis(), [39, 2, 37, 30, 10, 1]);
  right(s);
});

test('the difference is measured up and down alike, and the people of a period only since the last published value', async () => {
  const s = four();
  await s.batch();
  for (const account of ['a', 'b']) s.count(account, 10);
  assert.equal(await s.batch(), 'NOT_YET'); // two people, and the ever number is enough
  const id = s.count('c', 1);
  assert.equal(await s.batch(), 'PUBLISHED'); // they need not all come in one slot
  assert.equal(s.shown(), 50);
  s.correct('c', id, 1);
  s.correct('a', s.first, 1);
  s.count('b', 1);
  assert.equal(await s.batch(), 'NOT_YET'); // 50: no difference
  s.correct('a', s.first, 1);
  assert.equal(await s.batch(), 'PUBLISHED'); // 49 is 40, and corrections count as taking part
  assert.equal(s.shown(), 40);
  right(s);
  // Down by less than the smallest change.
  s.count('b', 1);
  s.count('c', 1);
  s.correct('a', s.first, 10);
  assert.equal(await s.batch({ ...VALUES, PUB_MIN_DELTA: 11 }), 'NOT_YET');
  assert.equal(s.shown(), 40);
  assert.equal(await s.batch(), 'NOT_YET'); // 41
  right(s);
});

test('one person alone never moves it, however often they count, correct or wait', async () => {
  const s = four();
  await s.batch();
  for (let i = 0; i < 30; i += 1) {
    const id = s.count('a', 50);
    if (i % 3 === 0) s.correct('a', id, 20);
    assert.equal(await s.batch(), 'NOT_YET');
  }
  assert.deepEqual([s.shown(), s.people()], [30, [2, 1]]);
});

test('the example of the design: 10 published, 1 corrected, a step of 10', async () => {
  const s = open({ values: { ...VALUES, PUB_MIN_CONTRIBUTORS: 1, PUB_MIN_TOTAL_CONTRIBUTORS: 1 } });
  const id = s.count('a', 10);
  assert.equal(await s.batch(), 'PUBLISHED');
  s.correct('a', id, 1);
  right(s);
  assert.equal(await s.batch(), 'PUBLISHED');
  assert.deepEqual([s.shown(), s.basis()], [0, [10, 1, 9, 0, 10, 2]]);
  right(s);
});

test('a slot is used once, whatever came of it, also if the clock goes back', async () => {
  const s = four();
  s.clock.now = NOW + HOUR - 1;
  assert.equal(await s.total({ ...VALUES, PUB_MIN_CONTRIBUTORS: 9 }).run(), 'NOT_YET');
  s.clock.now = NOW;
  assert.equal(await s.total().run(), 'SLOT_USED');
  assert.equal(s.shown(), null);
  s.clock.now = NOW + HOUR;
  assert.equal(await s.total().run(), 'PUBLISHED');
  for (const account of ['a', 'b', 'c']) s.count(account, 100);
  const before = s.everything();
  assert.equal(await s.total().run(), 'SLOT_USED');
  s.clock.now = NOW - 5 * HOUR;
  assert.equal(await s.total().run(), 'SLOT_AHEAD');
  assert.equal(s.everything(), before);
  assert.deepEqual(s.logs.map((l) => l.outcome), ['NOT_YET', 'SLOT_USED', 'PUBLISHED', 'SLOT_USED', 'SLOT_AHEAD']);
});

test('deleting an account changes neither the exact nor the public total, and the number of people stays', async () => {
  const s = four();
  await s.batch();
  s.count('a', 10);
  s.count('b', 10);
  await s.remove('a');
  assert.deepEqual([s.shown(), s.people()], [30, [2, 2]]);
  right(s);
  s.count('c', 1);
  assert.equal(await s.batch(), 'PUBLISHED'); // the one who was deleted took part
  assert.equal(s.shown(), 50);
  right(s);
});

test('another step takes effect with the next published value, and the old one still fits its own', async () => {
  const s = four();
  await s.batch();
  for (const account of ['a', 'b', 'c']) s.count(account, 5);
  const seven = { ...VALUES, PUB_STEP: 7 };
  assert.equal(await s.batch({ ...seven, PUB_MIN_DELTA: 13 }), 'NOT_YET');
  assert.equal(await s.batch(seven), 'PUBLISHED'); // 45 is 42
  assert.deepEqual(s.basis(), [45, 0, 45, 42, 7, 2]);
  right(s);
});

const damage = {
  MONTHS_DISAGREE: ['UPDATE global_counter SET gross_added_units = gross_added_units + 1', 'UPDATE month_totals SET live_units = live_units - 1', 'UPDATE month_totals SET pool_units = pool_units + 1', 'UPDATE month_totals SET accepted_units = accepted_units + 1',
    'UPDATE month_totals SET gross_units = gross_units + 1', 'UPDATE month_totals SET corrected_units = corrected_units + 1', 'DELETE FROM month_totals'],
  VALUE_DISAGREES: ['UPDATE publication_basis SET published_units = 20', 'UPDATE publication_basis SET published_units = -10, exact_units = -10, gross_added_units = -10', 'UPDATE publication_basis SET published_units = 400, exact_units = 400, gross_added_units = 400',
    'UPDATE publication_basis SET exact_units = 31', 'UPDATE publication_basis SET step = NULL', 'UPDATE publication_basis SET ended_period = NULL', 'UPDATE publication_basis SET step = 0', 'UPDATE publication_basis SET slot = NULL, step = NULL', 'UPDATE publication_basis SET gross_added_units = 31, corrected_units = 1',
    'UPDATE publication_basis SET corrected_units = -5, gross_added_units = 25'],
  PERIOD_TOO_LOW: ['UPDATE period_cohort SET n = 2', 'UPDATE period_cohort SET period_id = 1', 'UPDATE account_counters SET last_period_id = 5 WHERE last_period_id = 2; UPDATE period_cohort SET n = 0'],
  COUNTER_MISSING: ['DELETE FROM period_cohort', 'DELETE FROM total_cohort', 'DELETE FROM global_counter', 'DELETE FROM publication_basis', 'DELETE FROM publication_run'],
};
for (const [reason, all] of Object.entries(damage)) {
  test(`with something damaged nothing is published, the value stays, and the reason is told: ${reason}`, async () => {
    for (const sql of all) {
      const s = four();
      await s.batch();
      for (const account of ['a', 'b', 'c']) s.count(account, 100);
      s.sqlite.exec(`DROP TRIGGER publication_basis_exact; DROP TRIGGER publication_basis_stays; PRAGMA ignore_check_constraints = ON; ${sql}`);
      const shown = s.shown();
      for (const _ of [1, 2]) assert.equal(await s.batch(), 'FAULT', sql); // every later one too
      assert.equal(s.shown(), shown, sql);
      assert.deepEqual(s.logs.slice(1), [1, 2].map(() => ({ event: 'public-total', outcome: 'FAULT', reason })), sql);
    }
  });
}

test('after the number of the period is repaired, the next slot publishes again', async () => {
  for (const [sql, period] of [['UPDATE period_cohort SET n = 1', 2], ['UPDATE period_cohort SET period_id = 1', 2], ['DELETE FROM period_cohort', 2],
    ['UPDATE account_counters SET last_period_id = 5 WHERE last_period_id = 2; UPDATE period_cohort SET n = 0', 5]]) {
    const s = four();
    await s.batch();
    for (const account of ['a', 'b', 'c']) s.count(account, 100);
    s.sqlite.exec(sql);
    assert.equal(await s.batch(), 'FAULT');
    await s.total().repairPeriod();
    assert.deepEqual(s.people(), [period, 3], sql);
    right(s);
    assert.equal(await s.total().run(), 'SLOT_USED'); // the slot of the fault counts as used
    assert.equal(await s.batch(), 'PUBLISHED');
    assert.equal(s.shown(), 330);
    assert.deepEqual(s.logs.map((l) => l.outcome), ['PUBLISHED', 'FAULT', 'PERIOD_REPAIRED', 'SLOT_USED', 'PUBLISHED']);
  }
});

test('damage just after a published value, before anybody has counted: a repair never goes back to the period that it ended', async () => {
  for (const sql of ['DELETE FROM period_cohort', 'UPDATE period_cohort SET period_id = 1', 'UPDATE period_cohort SET period_id = 1, n = 4']) {
    const s = four();
    await s.batch();
    s.sqlite.exec(sql);
    assert.equal(await s.batch(), 'FAULT', sql);
    await s.total().repairPeriod();
    assert.deepEqual(s.people(), [2, 0], sql);
    s.count('a', 500);
    assert.equal(await s.batch(), 'NOT_YET', sql);
    assert.equal(s.shown(), 30);
    for (const account of ['b', 'c']) s.count(account, 1);
    assert.equal(await s.batch(), 'PUBLISHED');
    right(s);
  }
});

test('without the published value nobody knows which period it ended, so nothing is repaired, and that is told', async () => {
  const s = four();
  await s.batch();
  s.sqlite.exec('DROP TRIGGER publication_basis_stays; DELETE FROM publication_basis; UPDATE period_cohort SET period_id = 1');
  await s.total().repairPeriod();
  assert.deepEqual(s.people(), [1, 0]);
  assert.deepEqual(s.logs.at(-1), { event: 'public-total', outcome: 'FAULT', reason: 'COUNTER_MISSING' });
});

test('a repair without a fault, and just after a published value, changes nothing', async () => {
  const s = four();
  await s.total().repairPeriod();
  assert.deepEqual(s.people(), [1, 4]);
  await s.batch();
  await s.total().repairPeriod();
  assert.deepEqual(s.people(), [2, 0]);
});

test('stopped before or after any statement, either all of a batch is stored or nothing, and the same slot can then be used', async () => {
  for (const at of [0, 1, 2, 3]) {
    let stop = true;
    // The statement after which it stops fails inside the transaction, as a crash there would leave it.
    const s = four({ wrap: (db) => ({ all: db.all, batch: (list) => db.batch(stop ? [...list.slice(0, at), ['INSERT INTO nowhere VALUES (1)'], ...list.slice(at)] : list) }) });
    const before = s.everything();
    await assert.rejects(() => s.batch(), /nowhere/);
    assert.equal(s.everything(), before);
    stop = false;
    assert.equal(await s.total().run(), 'PUBLISHED');
    assert.deepEqual([s.shown(), s.people()], [30, [2, 0]]);
    right(s);
  }
});

test('two batches at once, and a count while one runs, end as in one order', async () => {
  const s = four();
  s.clock.now += HOUR;
  assert.deepEqual((await Promise.all([s.total().run(), s.total().run()])).sort(), ['PUBLISHED', 'SLOT_USED']);
  assert.deepEqual([s.shown(), s.people()], [30, [2, 0]]);
  let count = () => {};
  const t = four({ wrap: (db) => ({ all: db.all, batch: async (list) => { await db.batch(list); count(); } }) });
  count = () => { count = () => {}; t.count('a', 10); }; // just after it was stored
  assert.equal(await t.batch(), 'PUBLISHED');
  assert.deepEqual([t.shown(), t.basis()[2], t.people()], [30, 30, [2, 1]]);
  right(t);
});

test('a number can’t be put in by hand', async () => {
  const s = four();
  await s.batch();
  for (const sql of ['UPDATE publication_basis SET published_units = 40', 'UPDATE publication_basis SET gross_added_units = 40, exact_units = 40, published_units = 40', "INSERT INTO publication_basis (id) VALUES (2)", 'UPDATE publication_basis SET step = NULL', 'UPDATE publication_basis SET slot = 0',
    'UPDATE publication_basis SET ended_period = NULL', 'UPDATE publication_basis SET ended_period = 0', 'UPDATE publication_basis SET id = 2', 'DELETE FROM publication_basis', 'INSERT OR REPLACE INTO publication_basis VALUES (1, 1, 990, 0, 990, 990, 10, 1)', 'INSERT OR REPLACE INTO publication_basis (id) VALUES (1)']) {
    assert.throws(() => s.sqlite.exec(sql), /CHECK constraint|PUBLICATION_NOT_EXACT|PUBLICATION_STAYS/, sql);
  }
  assert.equal(s.shown(), 30);
});

test('it does not start without every value', () => {
  for (const name of Object.keys(VALUES)) for (const value of [undefined, '[TBD]', 0, 1.5]) assert.throws(() => createPublicTotal({ settings: { ...VALUES, [name]: value } }), new RegExp(`${name} is \\[TBD\\]`));
  assert.throws(() => createPublicTotal({ settings: { ...VALUES, OTHER: 1 } }), /unknown setting: OTHER/);
  assert.throws(() => createPublicTotal({}), /is \[TBD\]/);
});

test('no log line holds a number', async () => {
  const s = four();
  await s.batch();
  await s.batch();
  await s.total().run();
  await s.total().repairPeriod();
  for (const line of s.logs) assert.ok(Object.values(line).every((v) => typeof v === 'string' && !/\d/.test(v)), JSON.stringify(line));
  assert.equal(s.logs.length, 4);
});
