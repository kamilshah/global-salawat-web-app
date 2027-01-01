// Counting without an account (#202, ADR-003): a number is counted once or not at all, and can be taken back once. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { StorageBusyError } from '../../src/db/local.mjs';
import { HOUR, MINUTE, NOW, VALUES, code, service } from './lib/service.mjs';

const MAX_TRIED = VALUES.RETRY_FOR / MINUTE;
const right = (s) => assert.deepEqual(s.wrong(), []);
const is = ({ status, body }, expected, name) => assert.deepEqual([status, body.code ?? body], expected, name);

test('a number is added once: the same code gives the first answer again, and other units are refused', async () => {
  const s = service();
  is(await s.add(1, 7), [201, { units: 7, undone: false }]);
  assert.deepEqual([s.totals(), s.fresh()], [[7, 0, 7], 1]);
  const before = s.everything();
  s.clock.now += HOUR;
  is(await s.add(1, 7, { tried_for: 60 }), [200, { units: 7, undone: false }]);
  is(await s.raw('add', { code: code(1).toUpperCase(), units: 7, tried_for: 1 }), [200, { units: 7, undone: false }]);
  is(await s.add(1, 8), [409, 'OP_CONFLICT']);
  assert.equal(s.everything(), before);
  is(await s.add(2, 7), [201, { units: 7, undone: false }]);
  assert.deepEqual([s.totals(), s.fresh()], [[14, 0, 14], 2]);
  right(s);
});

test('what is stored is a hash of the code, the units, the month, whether it was taken back and when it ends, and nothing else', async () => {
  const s = service();
  await s.add(1, 7, {}, { cookie: '__Host-session=x', 'x-account': 'acct-1' });
  const [row] = s.rows();
  assert.match(row.code, /^[0-9a-f]{64}$/);
  assert.deepEqual({ ...row, code: '' }, { code: '', units: 7, month: '2027-01', period: 1, undone: 0, expires_at: NOW + VALUES.CODE_KEPT });
  assert.ok(!s.everything().includes(code(1)) && !s.everything().includes('acct-1'));
  assert.deepEqual(s.logs, [{ event: 'addition', status: 201, outcome: 'ADDED' }]);
});

test('when a code ends is rounded up to the hour, so that the minute of a count is not kept', async () => {
  const s = service();
  s.clock.now = NOW + 1;
  await s.add(1);
  s.clock.now = NOW + HOUR;
  await s.add(2);
  assert.deepEqual(s.rows().map((r) => r.expires_at), Array(2).fill(NOW + HOUR + VALUES.CODE_KEPT));
});

test('of the separate additions since the last change, those taken back don’t count; one from before that is taken back lowers nothing', async () => {
  const s = service();
  for (const n of [1, 2, 3]) await s.add(n);
  await s.undo(1);
  await s.undo(1);
  assert.equal(s.fresh(), 2);
  s.sqlite.exec('UPDATE period_cohort SET period_id = 2; UPDATE addition_cohort SET n = 0'); // as the shared total changes
  await s.add(4);
  await s.undo(2);
  assert.equal(s.fresh(), 1);
  right(s);
});

test('an answer that is lost after the save: the next try meets the code, also when it comes after the time for retries', async () => {
  let lose = true;
  const s = service({ wrap: (db) => ({ ...db, batch: async (all) => { await db.batch(all); if (lose) throw new StorageBusyError('lost'); } }) });
  is(await s.add(1, 7), [503, 'STORAGE_TRANSIENT']);
  lose = false;
  is(await s.add(1, 7, { tried_for: 1 }), [200, { units: 7, undone: false }]);
  s.clock.now += VALUES.RETRY_FOR + MINUTE;
  is(await s.add(1, 7, { tried_for: MAX_TRIED + 1 }), [200, { units: 7, undone: false }]);
  assert.deepEqual(s.totals(), [7, 0, 7]);
  right(s);
});

test('a retry is new up to the longest time for retries, and refused after it, so it is never counted a second time', async () => {
  const s = service();
  is(await s.add(1, 1, { tried_for: MAX_TRIED - 1 }), [201, { units: 1, undone: false }]);
  is(await s.add(2, 1, { tried_for: MAX_TRIED }), [201, { units: 1, undone: false }]);
  is(await s.add(3, 1, { tried_for: MAX_TRIED + 1 }), [422, 'OP_TOO_OLD']);
  // The first one is sent again at every later time: counted once, whatever was cleared.
  for (let hour = 1; hour < 40; hour += 1) {
    s.clock.now = NOW + hour * HOUR;
    await s.clean();
    const { status } = await s.add(1, 1, { tried_for: hour * 60 });
    assert.equal(status, hour < VALUES.CODE_KEPT / HOUR ? 200 : 422, `${hour}`);
  }
  assert.deepEqual(s.totals(), [2, 0, 2]);
  right(s);
});

test('a number is taken back once, whole, in the month that it was added to, and a late copy of it is not counted', async () => {
  const s = service();
  await s.add(1, 7);
  await s.add(2, 2);
  s.clock.now = Date.parse('2027-02-01T00:00:00.000Z');
  await s.add(3, 4);
  is(await s.undo(1), [200, { units: 7, undone: true }]);
  assert.deepEqual(s.totals(), [13, 7, 2, 4]);
  const before = s.everything();
  is(await s.undo(1), [200, { units: 7, undone: true }]);
  is(await s.add(1, 7, { tried_for: 5 }), [200, { units: 7, undone: true }]);
  assert.equal(s.everything(), before);
  right(s);
});

test('a code that is not known, or that has ended, can’t be taken back', async () => {
  const s = service();
  await s.add(1, 7);
  is(await s.undo(2), [410, 'UNDO_ENDED']);
  s.clock.now = NOW + VALUES.CODE_KEPT;
  is(await s.undo(1), [410, 'UNDO_ENDED']);
  assert.deepEqual(s.totals(), [7, 0, 7]);
  s.clock.now -= 1;
  is(await s.undo(1), [200, { units: 7, undone: true }]);
  right(s);
});

test('20 of the same at once: one is counted, and one is taken back', async () => {
  const s = service();
  const twenty = (send) => Promise.all(Array.from({ length: 20 }, send));
  const added = await twenty(() => s.add(1, 7));
  assert.ok(added.every((a) => [200, 201, 503].includes(a.status)), added.map((a) => a.status).join());
  assert.equal(added.filter((a) => a.status === 201).length, 1);
  await twenty(() => s.undo(1));
  assert.deepEqual([s.totals(), s.fresh()], [[7, 7, 0], 0]);
  right(s);
});

test('another request saves the same code in between: with the same units it is the first answer, with others it is refused', async () => {
  for (const [units, expected] of [[7, [200, { units: 7, undone: false }]], [8, [409, 'OP_CONFLICT']]]) {
    let between = true;
    const s = service({ wrap: (db) => ({ ...db, batch: async (all) => { if (between) { between = false; await s.add(1, units); } return db.batch(all); } }) });
    is(await s.add(1, 7), expected);
    assert.deepEqual(s.totals(), [units, 0, units]);
    right(s);
  }
});

test('another request saves the same code in between and the ceiling is full: the answer is what was saved, and not what was asked', async () => {
  for (const [units, undo, expected] of [[7, false, [409, 'OP_CONFLICT']], [20, false, [201, { units: 20, undone: false }]], [20, true, [201, { units: 20, undone: true }]]]) {
    let between = false;
    const s = service({ wrap: (db) => ({ ...db, batch: async (all) => { if (between) { between = false; await s.add(1, 20); if (undo) await s.undo(1); } return db.batch(all); } }) });
    for (const n of [2, 3]) await s.add(n, 50);
    between = true;
    is(await s.add(1, units), expected);
    assert.equal(s.totals()[0], 120);
    right(s);
  }
});

test('the code was there and is gone again: to be tried again, and not told that the day is full', async () => {
  const s = service({ wrap: (db) => ({ ...db, batch: async () => { throw new Error('ADDITION_KNOWN'); } }) });
  is(await s.add(1, 7), [503, 'STORAGE_TRANSIENT']);
});

test('all additions of 24 hours together stay within the ceiling, also those taken back, and what is over it is not counted', async () => {
  const s = service();
  await s.add(1, 50);
  s.clock.now += HOUR;
  await s.add(2, 50);
  await s.undo(2);
  is(await s.add(3, 21), [429, 'DAY_FULL']);
  is(await s.add(4, 20), [201, { units: 20, undone: false }]);
  is(await s.add(5, 1), [429, 'DAY_FULL']);
  is(await s.add(1, 50, { tried_for: 60 }), [200, { units: 50, undone: false }]); // a retry of a counted one is not an addition
  s.clock.now = NOW + 24 * HOUR - 1;
  is(await s.add(5, 1), [429, 'DAY_FULL']);
  s.clock.now += 1;
  is(await s.add(5, 50), [201, { units: 50, undone: false }]);
  assert.deepEqual(s.totals(), [170, 50, 70, 50]); // the last one is in February
  right(s);
});

test('several at once can’t go over the ceiling together', async () => {
  const s = service();
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => s.add(i + 1, 50)));
  assert.equal(all.filter((a) => a.status === 201).length, 2);
  assert.deepEqual(s.totals(), [100, 0, 100]);
});

test('ended codes go in small steps, and no counter moves', async () => {
  const s = service();
  for (let n = 1; n <= 8; n += 1) await s.add(n, n);
  await s.undo(1);
  s.clock.now += MINUTE;
  await s.add(9, 9);
  s.clock.now = NOW + VALUES.CODE_KEPT - 1;
  await s.clean();
  assert.equal(s.rows().length, 9);
  const before = JSON.stringify([s.totals(), s.fresh()]);
  s.clock.now += 1;
  await s.clean();
  assert.equal(s.rows().length, 3); // three steps of two
  await s.clean();
  assert.deepEqual(s.rows().map((r) => r.units), [9]);
  assert.equal(JSON.stringify([s.totals(), s.fresh()]), before);
  right(s);
});

test('a request with anything else in it, or anything wrong, is refused, and stores and logs nothing of it', async () => {
  const s = service();
  await s.add(1, 7);
  const before = s.everything();
  const good = { code: code(2), units: 3, tried_for: 0 };
  const bad = [
    ...['name', 'email', 'account', 'group_id', 'claimed_occurred_at', 'sent_at', 'zone', 'source'].map((name) => ({ ...good, [name]: 'made-up' })),
    ...[undefined, null, '', 'x', 5, code(2).slice(1), `${code(2)}0`, code(2).replace('-4000-', '-1000-'), code(2).replace('-9000-', '-7000-')].map((value) => ({ ...good, code: value })),
    ...[undefined, null, '3', 0, -1, 1.5, VALUES.MAX_UNITS + 1, 1e300].map((units) => ({ ...good, units })),
    ...[undefined, null, '0', -1, 0.5, 2 ** 53].map((tried) => ({ ...good, tried_for: tried })),
    '', 'x', '[]', 'null', '5', JSON.stringify(good) + ' '.repeat(VALUES.MAX_BODY_BYTES),
  ];
  for (const body of bad) is(await s.raw('add', body), [400, 'VALIDATION_FAILED'], JSON.stringify(body));
  for (const body of [{ code: code(1), units: 7 }, { code: 'x' }, {}, 'x', { code: code(1), account: 'made-up' }]) is(await s.raw('undo', body), [400, 'VALIDATION_FAILED'], JSON.stringify(body));
  assert.equal(s.everything(), before);
  assert.ok(!JSON.stringify(s.logs).includes('made-up'));
  is(await s.add(3, VALUES.MAX_UNITS), [201, { units: 50, undone: false }]);
});

test('no answer can be kept by a browser or anything in between', async () => {
  const s = service();
  for (const answer of [await s.add(1), await s.undo(1), await s.undo(2)]) assert.equal(answer.headers['cache-control'], 'private, no-store');
});

test('it doesn’t start without each value, or if a code could end before a retry of it', () => {
  service({ settings: { CODE_KEPT: 24 * HOUR, RETRY_FOR: 23 * HOUR } });
  for (const name of Object.keys(VALUES)) for (const value of [undefined, '[TBD]', 0, 1.5, '5']) assert.throws(() => service({ settings: { [name]: value } }), new RegExp(name));
  assert.throws(() => service({ settings: { OTHER: 1 } }), /unknown setting: OTHER/);
  assert.throws(() => service({ settings: { CODE_KEPT: 24 * HOUR, RETRY_FOR: 23 * HOUR + MINUTE } }), /CODE_KEPT/);
  // The age of a try is in whole minutes, and a request takes a while.
  assert.throws(() => service({ settings: { CODE_SLACK: 5 * MINUTE - 1 } }), /CODE_SLACK/);
  service({ settings: { CODE_SLACK: 5 * MINUTE } });
  assert.throws(() => service({ settings: { CODE_KEPT: 24 * HOUR - 1 } }), /CODE_KEPT/); // or the ceiling would miss some of its 24 hours
});
