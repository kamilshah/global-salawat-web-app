// Sending what the device holds (#101), to the real handler where counting matters. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { NotSavedError } from '../../src/client/errors.mjs';
import { dump, group } from '../db/lib/database.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { HOUR, MINUTE, NOW, SETTINGS, device } from './lib/device.mjs';
import { server } from './lib/server.mjs';

const YEAR = 365 * 24 * HOUR;
const saved = { submission_id: 'id', accepted_at: '2027-01-31T10:00:00.000Z', attributed_local_date: '2027-01-31', late_attribution: false };
const reply = (status, body, headers) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
const refusal = (status, code) => reply(status, { code, retryable: false, message: 'x' });
const offline = async () => { throw new TypeError('Failed to fetch'); };
const states = (d) => d.held().map((i) => i.state);

/** A device with a server. The clocks move together unless a test changes one. */
function pair() {
  const s = server();
  const d = device();
  const pass = (ms) => { d.clock += ms; s.clock.now += ms; };
  const lost = async (body) => { await s.sendAs()(body); throw new TypeError('connection lost'); };
  return { s, d, pass, lost, open: (send = s.sendAs(), more = {}) => d.open('ref-1', { send, ...more }) };
}
const add = (app, ...numbers) => numbers.reduce((done, n) => done.then(() => app.form().add(String(n))), Promise.resolve());

test('what was counted offline is sent once when back online, oldest first, with its own times', async () => {
  const { s, d, pass, open } = pair();
  let online = false;
  const bodies = [];
  const app = open(async (body) => { bodies.push(body); return s.sendAs()(body); }, { online: () => online });
  await app.tap();
  await add(app, 7);
  await app.submit();
  assert.deepEqual({ ...(await app.sync()), view: null }, { saved: [], stopped: 'offline', wait: null, view: null });
  assert.deepEqual([bodies.length, states(d)], [0, ['waiting', 'waiting']]);
  const [first] = d.held();
  pass(HOUR);
  online = true;
  const result = await app.sync();
  assert.deepEqual([result.stopped, result.view.items], [null, []]);
  assert.deepEqual(result.saved.map((a) => [a.attributed_local_date, a.late_attribution]), [['2027-01-31', false], ['2027-01-31', false]]);
  assert.deepEqual(bodies[0], { op_id: first.opId, units: 1, source: 'TAP', group_id: null, claimed_occurred_at: '2027-01-31T10:00:00.000Z', sent_at: '2027-01-31T11:00:00.000Z' });
  assert.deepEqual(s.counted().map(([, units]) => units), [1, 7]);
});

test('a count that is not submitted is never sent', async () => {
  const { s, d, open } = pair();
  const app = open();
  await app.tap();
  await app.sync();
  assert.deepEqual([s.counted(), states(d)], [[], ['open']]);
});

test('a lost answer, a server fault and two tabs at once each end with every entry counted once', async () => {
  const { s, d, pass, lost, open } = pair();
  await add(open(), 5, 6);
  const { stopped } = await open(lost).sync();
  assert.deepEqual([stopped, states(d)], ['later', ['sent', 'waiting']]);
  pass(MINUTE);
  s.sqlite.exec("CREATE TRIGGER fault AFTER INSERT ON operation_keys BEGIN SELECT RAISE(ABORT, 'FAULT'); END");
  await open().sync();
  assert.deepEqual(states(d), ['sent']); // the 5 was already counted; the 6 met the fault
  s.sqlite.exec('DROP TRIGGER fault');
  await add(open(), 7);
  const [one, two] = await Promise.all([open().sync(), open().sync()]);
  assert.deepEqual([one.stopped, two.stopped, d.held()], [null, null, []]);
  assert.deepEqual(s.counted().map(([, units]) => units), [5, 6, 7]);
});

test('two devices of one account add up', async () => {
  const { s, open } = pair();
  const second = device({ newId: () => crypto.randomUUID() }).open('ref-1', { send: s.sendAs() });
  await add(open(), 5);
  await add(second, 6);
  await Promise.all([open().sync(), second.sync()]);
  assert.deepEqual(s.counted().map(([, units]) => units).sort(), [5, 6]);
});

test('closing the app at any moment of a send loses nothing and counts nothing twice', async () => {
  for (const moment of ['before the server has it', 'after the server counted it']) {
    const { s, d, open } = pair();
    await add(open(), 5);
    await new Promise((reached) => { open(async (body) => { if (moment.startsWith('after')) await s.sendAs()(body); reached(); return new Promise(() => {}); }).sync(); });
    assert.deepEqual(states(d), ['sent'], moment);
    assert.equal((await open().sync()).saved.length, 1, moment);
    assert.deepEqual([s.counted().length, d.held()], [1, []], moment);
  }
});

test('each answer leads to its own state, and only a complete 200 or 201 counts as saved', async () => {
  const cases = [
    [reply(201, saved), [], null], [reply(200, saved), [], null],
    [reply(200, '<html>Sign in to Wi-Fi</html>'), ['sent'], 'later'], [reply(200, {}), ['sent'], 'later'], [reply(201, { ...saved, submission_id: 1 }), ['sent'], 'later'],
    [reply(200, { ...saved, attributed_local_date: undefined }), ['sent'], 'later'], [reply(200, null), ['sent'], 'later'], [reply(202, saved), ['sent'], 'later'],
    [offline, ['sent'], 'later'], [async () => undefined, ['sent'], 'later'], [refusal(503, 'STORAGE_TRANSIENT'), ['sent'], 'later'], [refusal(429, 'RATE'), ['sent'], 'later'],
    [reply(403, ''), ['sent'], 'later'], [reply(404, ''), ['sent'], 'later'], [reply(413, ''), ['sent'], 'later'], [reply(302, saved), ['sent'], 'later'],
    [refusal(500, 'INTERNAL'), ['sent'], 'later'], [refusal(422, 'LIMIT_EXCEEDED'), ['sent'], 'later'],
    [refusal(401, 'LOCKED'), ['sent'], 'locked'], [reply(401, 'Unauthorized'), ['sent'], 'signIn'], [refusal(429, 'TOO_MANY'), ['sent'], 'later'], [refusal(503, 'CLOSED'), ['sent'], 'later'],
    [refusal(401, 'UNAUTHENTICATED'), ['sent'], 'signIn'], [refusal(409, 'ACCOUNT_DELETING'), ['sent'], 'signIn'], [refusal(410, 'ACCOUNT_DELETED'), ['sent'], 'signIn'],
    [reply(410, 'Gone'), ['sent'], 'later'], [refusal(409, 'ACCOUNT_DELETED'), ['sent'], 'later'], [refusal(410, 'ACCOUNT_DELETING'), ['sent'], 'later'],
    [reply(400, 'Bad Request'), ['sent'], 'later'], [refusal(400, 'OP_CONFLICT'), ['sent'], 'later'], [refusal(422, 'NEW_CODE'), ['sent'], 'later'],
    [refusal(400, 'VALIDATION_FAILED'), ['refused'], null], [refusal(409, 'OP_CONFLICT'), ['refused'], null], [refusal(422, 'OP_INVALID_TIME'), ['refused'], null], [refusal(403, 'GROUP_MEMBERSHIP_INVALID'), ['refused'], null], [refusal(422, 'GROUP_DAILY_LIMIT'), ['refused'], null],
    [refusal(422, 'GROUP_MEMBERSHIP_INVALID'), ['sent'], 'later'], [reply(403, 'Forbidden'), ['sent'], 'later'],
    [refusal(422, 'OP_TOO_OLD'), ['expired'], null],
  ];
  for (const [i, [send, expected, stopped]] of cases.entries()) {
    const { d, open } = pair();
    await add(open(), 5);
    const result = await open(send).sync();
    assert.deepEqual([states(d), result.stopped, result.saved.length], [expected, stopped, expected.length ? 0 : 1], `case ${i}`);
    if (expected[0] === 'refused') {
      const [item] = result.view.items;
      assert.deepEqual([item.canRemove, item.canAddAgain, result.view.waiting, result.view.needsAttention], [true, ['OP_INVALID_TIME', 'GROUP_MEMBERSHIP_INVALID', 'GROUP_DAILY_LIMIT'].includes(item.reason), 0, 5], `case ${i}`);
      assert.equal((await open(async () => { throw new Error('sent again'); }).sync()).stopped, null);
      assert.deepEqual((await open().remove(item.opId)).items, []);
    }
  }
});

test('one entry that always meets a server fault does not hold back the others; a stop holds all', async () => {
  for (const fault of [refusal(422, 'LIMIT_EXCEEDED'), refusal(500, 'INTERNAL')]) {
    const { s, d, open } = pair();
    await add(open(), 5, 6, 7);
    const result = await open(async (body) => (body.units === 6 ? fault() : s.sendAs()(body))).sync();
    assert.deepEqual([result.saved.length, result.stopped, d.held().map((i) => i.units)], [2, 'later', [6]]);
  }
  const { d, open } = pair();
  await add(open(), 6);
  await open(refusal(500, 'INTERNAL')).sync();
  await add(open(), 8);
  let tries = 0;
  await open(async () => { tries += 1; return refusal(503, 'STORAGE_TRANSIENT')(); }).sync();
  assert.deepEqual([tries, states(d)], [1, ['resent', 'waiting']]);
});

test('waits grow up to a limit, follow Retry-After, and start over after a save', async () => {
  const { d, open } = pair();
  let send = offline;
  const app = open((body) => send(body));
  await add(app, 5);
  const waits = [];
  for (let i = 0; i < 8; i += 1) waits.push((await app.sync()).wait);
  assert.deepEqual(waits, [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000]);
  send = reply(503, '', { 'retry-after': '120' });
  assert.equal((await app.sync()).wait, 120_000);
  send = reply(429, '', { 'retry-after': 'soon' });
  assert.equal((await app.sync()).wait, SETTINGS.LONGEST_WAIT);
  send = reply(201, saved);
  assert.equal((await app.sync()).wait, null);
  send = offline;
  await add(app, 5);
  assert.deepEqual([(await app.sync()).wait, d.held().length], [1000, 1]);
});

test('an entry added while sending is sent too, and asking twice at once is one run', async () => {
  const { s, open } = pair();
  let app;
  let calls = 0;
  app = open(async (body) => { calls += 1; if (calls === 1) await add(app, 6); return s.sendAs()(body); });
  await add(app, 5);
  await Promise.all([app.sync(), app.sync()]);
  await Promise.all([app.sync(), add(app, 7).then(() => app.sync())]);
  assert.deepEqual([calls, s.counted().map(([, units]) => units)], [3, [5, 6, 7]]);
});

test('an entry added at the last moment of a run is still sent', async () => {
  const { s, d, open } = pair();
  const app = open();
  const { update } = d.store;
  let looked = false;
  d.store.update = async (...args) => {
    const result = await update(...args);
    if (result === null) looked = true; // nothing left to send; the run now reads the view
    else if (looked) { looked = false; d.store.update = update; await add(app, 6); app.sync(); }
    return result;
  };
  assert.equal((await app.sync()).saved.length, 1);
  assert.deepEqual([s.counted().map(([, units]) => units), d.held()], [[6], []]);
});

test('too old: never sent is expired; an answer lost is checking, then saved', async () => {
  const { s, d, pass, lost, open } = pair();
  await add(open(), 5, 6);
  await open(lost).sync(); // the 5 is counted, its answer lost; the 6 is never sent
  pass(SETTINGS.MAX_OP_AGE + 1);
  const { items, checking, waiting } = await open().view();
  assert.deepEqual([items.map((i) => [i.state, i.canAddAgain, i.canRemove]), checking, waiting], [[['checking', false, false], ['expired', true, true]], 5, 0]);
  assert.equal((await open().sync()).saved.length, 1);
  assert.deepEqual([s.counted().map(([, units]) => units), states(d)], [[5], ['expired']]);
});

test('sent before and answered as too old, or as a wrong time, is unknown for good: it may already be counted', async () => {
  const { s, d, pass, lost, open } = pair();
  await add(open(), 5);
  await open(lost).sync();
  pass(TEST_VALUES.KEY_RETENTION);
  const { view } = await open().sync();
  assert.deepEqual(view.items.map((i) => [i.state, i.canAddAgain, i.canRemove]), [['unknown', false, true]]);
  d.clock = NOW; // the clock is put back: it is still never sent again
  await open().sync();
  assert.deepEqual([s.counted().length, states(d)], [1, ['unknown']]);

  const other = pair();
  await add(other.open(), 5);
  await other.open(offline).sync();
  await other.open(refusal(422, 'OP_INVALID_TIME')).sync();
  assert.deepEqual(states(other.d), ['unknown']);
});

test('only one attempt, answered as too old, was surely not counted, so it can be added to today', async () => {
  const { s, d, open } = pair();
  await add(open(), 5);
  d.clock += SETTINGS.MAX_OP_AGE;
  await open(async (body) => s.sendAs()({ ...body, sent_at: new Date(d.clock + 1).toISOString() })).sync();
  assert.deepEqual(states(d), ['expired']);
  await open().addAgain(d.held()[0].opId);
  await open().sync();
  assert.deepEqual([s.counted().map(([, units]) => units), d.held()], [[5], []]);
});

test('a count for a group is counted there, and one that was refused can go to the person alone, once, with its own time', async () => {
  const { s, d, pass, lost, open } = pair();
  const leave = () => s.sqlite.exec("DELETE FROM group_members WHERE account_id = 'acct-1'");
  const groups = () => dump(s.sqlite).ledger.map((r) => [r.units, r.group_id, r.source, r.attributed_local_date]);
  group(s.sqlite, 'g-1');
  await open().form().add('5', 'g-1');
  await open(lost).sync(); // stored, but the answer is lost
  leave();
  assert.deepEqual([(await open().sync()).saved.length, d.held()], [1, []]);
  assert.deepEqual(groups(), [[5, 'g-1', 'MANUAL', '2027-01-31']]);

  const app = open();
  await app.tap();
  await app.submit('g-1');
  pass(HOUR);
  const { view } = await app.sync();
  assert.deepEqual([states(d), view.needsAttention, view.items[0].canAddAgain], [['refused'], 1, true]);
  const [{ opId, claimedAt }] = d.held();
  await Promise.all([app.addAgain(opId), app.addAgain(opId)]);
  assert.deepEqual(d.held().map((i) => [i.opId === opId, i.claimedAt, i.source, i.groupId, i.state]), [[false, claimedAt, 'TAP', null, 'waiting']]);
  await app.sync();
  assert.deepEqual([groups().slice(1), d.held()], [[[1, null, 'TAP', '2027-01-31']], []]);
});

test('a count refused for its group after an attempt that may have arrived is not offered again', async () => {
  const { d, open } = pair();
  await open().form().add('5', 'g-1');
  await open(offline).sync();
  await open(refusal(403, 'GROUP_MEMBERSHIP_INVALID')).sync();
  assert.deepEqual(states(d), ['unknown']);
});

test('one that was refused for its group and has become too old goes to today', async () => {
  const { d, pass, open } = pair();
  await open().form().add('5', 'g-1');
  await open(refusal(403, 'GROUP_MEMBERSHIP_INVALID')).sync();
  pass(SETTINGS.MAX_OP_AGE + 1);
  await open().addAgain(d.held()[0].opId);
  assert.deepEqual(d.held().map((i) => [i.claimedAt, i.groupId, i.state]), [[d.clock, null, 'waiting']]);
});

test('an attempt still travelling: what was never surely refused is not offered again, and a late answer settles it', async () => {
  const { s, d, open } = pair();
  await add(open(), 5);
  let arrive;
  const slow = open((body) => new Promise((resolve) => { arrive = () => resolve(s.sendAs()(body)); }));
  const travelling = slow.sync();
  while (!arrive) await null;
  await open(refusal(422, 'OP_TOO_OLD')).sync();
  assert.deepEqual(states(d), ['unknown']);
  await open().addAgain(d.held()[0].opId);
  arrive();
  assert.equal((await travelling).saved.length, 1);
  assert.deepEqual([s.counted().length, d.held()], [1, []]);

  // The other way round: the first tab's refusal comes back after a second tab has started its own attempt.
  await add(open(), 6);
  let answer;
  const first = open(() => new Promise((resolve) => { answer = resolve; })).sync();
  while (!answer) await null;
  await open(offline).sync();
  answer(await refusal(422, 'OP_TOO_OLD')());
  await first;
  assert.deepEqual(states(d), ['unknown']);
});

test('two tabs send the same entry: the second answer never touches another entry, nor what the first has settled', async () => {
  const { s, d, open } = pair();
  await add(open(), 5);
  /** A tab whose first answer is held back until it is given one. After that it is offline. */
  const held = async () => {
    let answer;
    const run = open(() => (answer ? offline() : new Promise((resolve) => { answer = resolve; }))).sync();
    while (!answer) await null;
    return async (response) => { answer(await response); await run; };
  };
  const late = await held();
  await open().sync(); // saved, and gone from the device
  await add(open(), 6);
  await late(reply(200, saved)());
  assert.deepEqual([d.held().map((i) => i.units), s.counted().length], [[6], 1]);

  const again = await held();
  await open(refusal(422, 'OP_TOO_OLD')).sync();
  assert.deepEqual(states(d), ['unknown']);
  await again(refusal(422, 'OP_TOO_OLD')());
  assert.deepEqual(states(d), ['unknown']);
});

test('a clock that jumps ahead and is put right: added again, it is counted once', async () => {
  const { s, d, open } = pair();
  await add(open(), 5);
  d.clock += 24 * HOUR;
  await open().view();
  await open().addAgain(d.held()[0].opId);
  d.clock = NOW;
  await open().sync();
  const [item] = d.held();
  if (item) await open().addAgain(item.opId); // the new entry's time lay ahead of the clock, so the server refused it once
  await open().sync();
  assert.deepEqual([s.counted().map(([, units]) => units), d.held()], [[5], []]);
});

test('a device clock a year out changes nothing; one changed after counting gives a stated outcome and no loss', async () => {
  for (const wrong of [YEAR, -YEAR]) {
    const { s, d, pass, open } = pair();
    d.clock += wrong;
    await add(open(), 5);
    pass(HOUR);
    await open().sync();
    assert.deepEqual([s.counted(), d.held()], [[['acct-1', 5, '2027-01-31']], []]);
    await add(open(), 6);
    d.clock -= wrong; // put right
    await open().sync();
    assert.deepEqual([states(d), d.held()[0].units, s.counted().length], [[wrong > 0 ? 'refused' : 'expired'], 6, 1]);
    await open().addAgain(d.held()[0].opId);
    await open().sync();
    assert.deepEqual(s.counted().map(([, units]) => units), [5, 6]);
  }
});

test('the accepted leftover risk (O-3, Q-1): a lost answer and a clock moved far back can count twice', async () => {
  const { s, d, pass, lost, open } = pair();
  await add(open(), 5);
  await open(lost).sync();
  pass(TEST_VALUES.KEY_RETENTION);
  d.clock = NOW + MINUTE;
  await open().sync();
  assert.deepEqual([s.counted().length, d.held()], [2, []]);
});

test('only the own account is sent, and a sign-out keeps the rest', async () => {
  const { s, d, open } = pair();
  await add(open(), 5);
  await open(refusal(401, 'UNAUTHENTICATED')).sync();
  const other = d.open('ref-2', { send: s.sendAs('acct-2') });
  await add(other, 9);
  await other.sync();
  assert.deepEqual([s.counted(), states(d)], [[['acct-2', 9, '2027-01-31']], ['sent']]);
  await open().sync();
  assert.deepEqual(s.counted().at(-1), ['acct-1', 5, '2027-01-31']);
});

test('nothing is sent if the attempt cannot be stored first, and a save that cannot be stored is sent again safely', async () => {
  const { s, d, open } = pair();
  await add(open(), 5);
  d.store.broken = true;
  await assert.rejects(open(async () => assert.fail('sent')).sync(), NotSavedError);
  d.store.broken = false;
  await assert.rejects(open(async (body) => { const r = await s.sendAs()(body); d.store.broken = true; return r; }).sync(), NotSavedError);
  d.store.broken = false;
  assert.deepEqual(states(d), ['sent']);
  await open().sync();
  assert.deepEqual([s.counted().length, d.held()], [1, []]);
});

test('one refused for the daily limit of its group goes to the person alone, with its own time, once', async () => {
  const { d, open } = pair();
  await open().form().add('5', 'g-1');
  await open(refusal(422, 'GROUP_DAILY_LIMIT')).sync();
  const [{ opId, claimedAt }] = d.held();
  await Promise.all([open().addAgain(opId), open().addAgain(opId)]);
  assert.deepEqual(d.held().map((i) => [i.opId === opId, i.claimedAt, i.groupId, i.state]), [[false, claimedAt, null, 'waiting']]);
});
