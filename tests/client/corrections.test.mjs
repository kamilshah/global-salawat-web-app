// A correction whose answer is lost (#106 scope 6, C-1), against the real handlers on local SQLite. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCorrections } from '../../src/client/corrections.mjs';
import { NotSavedError } from '../../src/client/errors.mjs';
import { memoryStore } from './lib/device.mjs';
import { server } from './lib/server.mjs';

/** A server with one entry of 10, and a device. open() starts the app on it: again, or in a second tab. */
async function setUp() {
  const s = server();
  const { body: { submission_id: id, attributed_local_date: date } } = await s.send(1, { units: 10 });
  const store = memoryStore();
  const real = async (body) => { const { status, text, headers } = await s.post(body, { to: 'corrections' }); return new Response(text, { status, headers }); };
  const lost = async (body) => { await real(body); throw new TypeError('connection lost'); };
  const open = (send = real, more = {}) => createCorrections({ store, account: 'ref-1', send, ...more });
  return { s, store, real, lost, open, entry: { id, date }, held: () => store.records.get('ref-1') ?? [], left: async () => (await s.entries(date)).body.entries[0].units };
}
const reply = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

test('a correction is taken off once and nothing stays on the device', async () => {
  const d = await setUp();
  const result = await d.open().start(d.entry, 3);
  assert.deepEqual([result.outcome, result.items, await d.left()], ['saved', [], 7]);
  assert.equal((await d.open().start(d.entry, 3)).outcome, 'saved'); // a new correction that the person chose
  assert.equal(await d.left(), 4);
});

test('it is stored before it is sent, with only the named fields, and not sent if that fails', async () => {
  const d = await setUp();
  let before;
  await d.open(async (body) => { before = structuredClone(d.held()); return d.real(body); }).start(d.entry, 3);
  assert.deepEqual(before.map((i) => [Object.keys(i).sort(), i.submissionId, i.units, i.date]), [[['date', 'opId', 'submissionId', 'units'], d.entry.id, 3, '2027-01-31']]);
  d.store.broken = true;
  let sent = 0;
  await assert.rejects(d.open(async () => { sent += 1; }).start(d.entry, 3), NotSavedError);
  assert.deepEqual([sent, await d.left()], [0, 7]);
});

test('the screen is told as soon as it is stored, before the answer', async () => {
  const d = await setUp();
  const seen = [];
  await d.open(async (body) => { seen.push('sent'); return d.real(body); }).start(d.entry, 3, (items) => seen.push(items.map((i) => i.units)));
  assert.deepEqual(seen, [[3], 'sent']);
});

test('after a lost answer the entry is locked, also after closing and in a second tab, and trying again takes it off once', async () => {
  const d = await setUp();
  const { outcome, items } = await d.open(d.lost).start(d.entry, 3);
  assert.deepEqual([outcome, items.length], ['unknown', 1]);
  for (const units of [3, 5]) assert.equal((await d.open().start(d.entry, units)).outcome, 'locked');
  assert.deepEqual([await d.left(), d.held().length], [7, 1]);
  const again = await d.open().retry();
  assert.deepEqual([again.settled.map((r) => [r.outcome, r.item.units]), again.items, await d.left()], [[['saved', 3]], [], 7]);
});

test('starting the same entry twice at once, in one tab or two, makes one correction', async () => {
  const d = await setUp();
  const [one, two] = [d.open(), d.open()];
  const outcomes = (await Promise.all([one.start(d.entry, 3), one.start(d.entry, 3), two.start(d.entry, 3)])).map((r) => r.outcome);
  assert.deepEqual(outcomes.sort(), ['locked', 'locked', 'saved']);
  assert.equal(await d.left(), 7);
});

test('two tabs that try again together take it off once; another entry is not locked', async () => {
  const d = await setUp();
  await d.open(d.lost).start(d.entry, 3);
  await Promise.all([d.open().retry(), d.open().retry(), d.open().retry()]);
  assert.deepEqual([await d.left(), d.held()], [7, []]);
  const { body } = await d.s.send(2, { units: 6 });
  await d.open(d.lost).start(d.entry, 1);
  assert.equal((await d.open().start({ id: body.submission_id, date: d.entry.date }, 2)).outcome, 'saved');
});

test('another tab that has started a new one meanwhile keeps it', async () => {
  const d = await setUp();
  const { body } = await d.s.send(2, { units: 6 });
  await d.open(d.lost).start(d.entry, 1);
  await d.open(async (answered) => {
    const answer = await d.real(answered);
    await d.open().retry(); // another tab gets the answer first, and then starts one of another entry
    await d.open(d.lost).start({ id: body.submission_id, date: d.entry.date }, 2);
    return answer;
  }).retry();
  assert.deepEqual(d.held().map((i) => i.units), [2]);
});

test('only the server’s own refusal ends it; everything else keeps it', async () => {
  for (const [status, code] of [[400, 'VALIDATION_FAILED'], [404, 'NOT_FOUND'], [409, 'OP_CONFLICT'], [409, 'MONTH_CLOSED'], [422, 'LIMIT_EXCEEDED']]) {
    const d = await setUp();
    const result = await d.open(reply(status, { code, retryable: false, message: 'x' })).start(d.entry, 3);
    assert.deepEqual([result.outcome, result.code, result.items], ['refused', code, []], code);
  }
  const saved = { submission_id: 'id', accepted_at: '2027-01-31T10:00:00.000Z', attributed_local_date: '2027-01-31', late_attribution: false };
  for (const [status, body] of [
    [404, 'Not found'], [404, {}], [400, { code: 'NOT_FOUND' }], [409, { code: 'LIMIT_EXCEEDED' }], [422, { code: 'NEW_CODE' }], [500, { code: 'INTERNAL' }], [503, { code: 'STORAGE_TRANSIENT' }], [429, {}], [401, { code: 'LOCKED' }],
    [200, '<html>Sign in to Wi-Fi</html>'], [200, {}], [202, saved], [404, { code: 'toString' }],
  ]) {
    const d = await setUp();
    const result = await d.open(reply(status, body)).start(d.entry, 3);
    assert.deepEqual([result.outcome, d.held().length], ['unknown', 1], `${status} ${JSON.stringify(body)}`);
  }
  for (const [status, code] of [[401, 'UNAUTHENTICATED'], [409, 'ACCOUNT_DELETING'], [410, 'ACCOUNT_DELETED']]) {
    const d = await setUp();
    assert.deepEqual([(await d.open(reply(status, { code })).start(d.entry, 3)).outcome, d.held().length], ['signIn', 1], code);
  }
});

test('more than is left is refused by the server and takes nothing off', async () => {
  const d = await setUp();
  const { outcome, code } = await d.open().start(d.entry, 11);
  assert.deepEqual([outcome, code, await d.left(), d.held()], ['refused', 'LIMIT_EXCEEDED', 10, []]);
});

test('offline, none is started, and one that waits is not tried', async () => {
  const d = await setUp();
  let sent = 0;
  const offline = () => d.open(async () => { sent += 1; }, { online: () => false });
  assert.deepEqual([(await offline().start(d.entry, 3)).outcome, d.held()], ['offline', []]);
  await d.open(d.lost).start(d.entry, 3);
  assert.deepEqual([(await offline().retry()).settled, d.held().length, sent], [[], 1, 0]);
});

test('if the answer cannot be stored, it still counts as unanswered, not as unsent, and is tried again safely', async () => {
  const d = await setUp();
  const breaks = async (body) => { const answer = await d.real(body); d.store.broken = true; return answer; };
  const first = await d.open(breaks).start(d.entry, 3);
  assert.deepEqual([first.outcome, first.items.map((i) => i.units)], ['unknown', [3]]);
  d.store.broken = false;
  const second = await d.open(breaks).retry();
  assert.deepEqual([second.settled, second.items.map((i) => i.units)], [[], [3]]);
  await assert.rejects(d.open().retry(), NotSavedError);
  d.store.broken = false;
  assert.equal(d.held().length, 1);
  await d.open().retry();
  assert.deepEqual([await d.left(), d.held()], [7, []]);
});

test('what an account holds can be removed, without touching the server or another account', async () => {
  const d = await setUp();
  await d.open(d.lost).start(d.entry, 3);
  await d.open(d.lost, { account: 'ref-2' }).start(d.entry, 1);
  await d.open().clear();
  assert.deepEqual([d.held(), (await d.open(d.real, { account: 'ref-2' }).list()).length, await d.left()], [[], 1, 6]);
});

test('each account has its own, and an account is needed', async () => {
  const d = await setUp();
  await d.open(d.lost).start(d.entry, 3);
  assert.deepEqual(await d.open(d.real, { account: 'ref-2' }).list(), []);
  assert.equal((await d.open().list()).length, 1);
  assert.throws(() => d.open(d.real, { account: '' }), /account/);
});
