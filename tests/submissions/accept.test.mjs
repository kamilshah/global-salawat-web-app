// Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSubmissionHandler } from '../../src/submissions/handler.mjs';
import { dump, insert } from '../db/lib/database.mjs';
import { TEST_VALUES } from './lib/config.mjs';
import { MINUTE, NOW, op, openDatabase, service } from './lib/service.mjs';

const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const claimed = new Date(NOW).toISOString();
const lifetimes = (sqlite) => dump(sqlite).account_counters.map((r) => r.lifetime_units);
const refusal = (result) => [result.status, result.body.code, result.body.retryable];

async function changesNothing(s, act) {
  const before = dump(s.sqlite);
  const result = await act();
  assert.deepEqual(dump(s.sqlite), before);
  return result;
}

test('the same op twice is counted once: 201, then 200 with the identical body', async () => {
  const s = service();
  const first = await s.send(1, { claimed_occurred_at: claimed });
  assert.equal(first.status, 201);
  assert.deepEqual({ ...first.body, submission_id: 'id' }, { submission_id: 'id', accepted_at: claimed, attributed_local_date: '2027-01-31', late_attribution: false });
  assert.match(first.body.submission_id, UUID4);
  s.clock.now += MINUTE;
  const again = await changesNothing(s, () => s.send(1, { claimed_occurred_at: claimed }));
  assert.deepEqual([again.status, again.text], [200, first.text]);
  assert.equal(dump(s.sqlite).ledger.length, 1);
  assert.deepEqual(lifetimes(s.sqlite), [3, 0]);
});

test('a replay is answered before any check: later sent_at, lower limit, changed zone, same time written differently', async () => {
  const s = service();
  const first = await s.send(1, { claimed_occurred_at: claimed });
  insert(s.sqlite, 'timezone_history', { account_id: 'acct-1', effective_from: NOW - MINUTE, zone: 'Etc/GMT-14' });
  const strict = service({ sqlite: s.sqlite, settings: { MAX_UNITS_PER_OP: 1 } });
  strict.clock.now = NOW + TEST_VALUES.MAX_OP_AGE + MINUTE;
  for (const change of [{ claimed_occurred_at: claimed }, { claimed_occurred_at: '2027-01-31T12:00:00+02:00' }, { claimed_occurred_at: claimed, sent_at: 'x' }]) {
    const again = await changesNothing(s, () => strict.send(1, change));
    assert.deepEqual([again.status, again.text], [200, first.text]);
  }
});

test('an op id sent in capitals and then in small letters is one op', async () => {
  const s = service();
  const upper = op(1).replace('9000', 'ABCD');
  const first = await s.send(1, { op_id: upper });
  const again = await changesNothing(s, () => s.send(1, { op_id: upper.toLowerCase() }));
  assert.deepEqual([first.status, again.status, again.text], [201, 200, first.text]);
});

test('the same op with different details is a conflict and changes nothing', async () => {
  const s = service();
  await s.send(1);
  for (const change of [{ units: 4 }, { source: 'MANUAL' }, { age: 1 }, { units: 0 }]) assert.deepEqual(refusal(await changesNothing(s, () => s.send(1, change))), [409, 'OP_CONFLICT', false]);
});

test('two ops count once each, and two accounts may use the same op_id, while keys are live', async () => {
  const s = service();
  for (const [n, account] of [[1, 'acct-1'], [2, 'acct-1'], [1, 'acct-2']]) assert.equal((await s.send(n, { account })).status, 201);
  assert.deepEqual(lifetimes(s.sqlite), [6, 3]);
  assert.equal(dump(s.sqlite).global_counter[0].gross_added_units, 9);
  assert.equal(dump(s.sqlite).operation_keys.length, 3);
});

test('the ledger row and its key hold the values the server worked out', async () => {
  const s = service({ isOpen: (month) => month !== '2027-01' });
  s.clock.now = NOW + 15 * 60 * MINUTE;
  const { body } = await s.send(1, { age: 600 * MINUTE, units: 5, source: 'MANUAL' });
  assert.deepEqual([body.attributed_local_date, body.late_attribution], ['2027-02-01', true]);
  const shared = { account_id: 'acct-1', op_id: op(1), accepted_at: s.clock.now, attributed_local_date: '2027-02-01', attributed_month: '2027-02', late_attribution: 1, public_id: body.submission_id };
  const { ledger: [row], operation_keys: [{ payload_hash, ...key }] } = dump(s.sqlite);
  assert.deepEqual(row, { ...shared, id: 1, salawat_type_id: 1, kind: 'ADD', units: 5, source: 'MANUAL', group_id: null, effective_at: s.clock.now - 600 * MINUTE, occurred_local_date: '2027-01-31', corrected_submission_id: null, reason_code: null });
  assert.deepEqual(key, { ...shared, submission_id: 1, expires_at: s.clock.now + TEST_VALUES.KEY_RETENTION });
  assert.match(payload_hash, /^sha256-1:/);
});

test('a zone change does not move an earlier submission, and later ones use the new zone', async () => {
  const s = service();
  await s.send(1);
  const before = dump(s.sqlite).ledger[0];
  insert(s.sqlite, 'timezone_history', { account_id: 'acct-1', effective_from: NOW + 1, zone: 'Etc/GMT-14' });
  insert(s.sqlite, 'timezone_history', { account_id: 'acct-2', effective_from: NOW + 2, zone: 'Etc/GMT+12' });
  s.clock.now += MINUTE;
  assert.equal((await s.send(2)).body.attributed_local_date, '2027-02-01');
  assert.equal((await s.send(3, { age: MINUTE })).body.attributed_local_date, '2027-01-31');
  assert.deepEqual(dump(s.sqlite).ledger[0], before);
});

test('the day is worked out in the zone recorded with the account', async () => {
  const s = service();
  insert(s.sqlite, 'accounts', { id: 'acct-3', zone: 'Etc/GMT-14', created_at: 0 });
  assert.equal((await s.send(1, { account: 'acct-3' })).body.attributed_local_date, '2027-02-01');
  assert.equal((await s.send(1)).body.attributed_local_date, '2027-01-31');
});

test('invalid submissions and times are refused with a stable code and change nothing', async () => {
  const s = service();
  const cases = [
    [{ units: 0 }, 400, 'VALIDATION_FAILED'], [{ units: TEST_VALUES.MAX_UNITS_PER_OP + 1 }, 400, 'VALIDATION_FAILED'], [{ units: '3' }, 400, 'VALIDATION_FAILED'],
    [{ group_id: op(9) }, 403, 'GROUP_MEMBERSHIP_INVALID'], [{ age: TEST_VALUES.MAX_OP_AGE + 1 }, 422, 'OP_TOO_OLD'], [{ age: -TEST_VALUES.CLOCK_SKEW - 1 }, 422, 'OP_INVALID_TIME'],
  ];
  for (const [change, status, code] of cases) assert.deepEqual(refusal(await changesNothing(s, () => s.send(1, change))), [status, code, false]);
  for (const text of ['{', '', JSON.stringify({ x: 'x'.repeat(TEST_VALUES.MAX_BODY_BYTES) })]) assert.deepEqual(refusal(await changesNothing(s, () => s.post(text))), [400, 'VALIDATION_FAILED', false]);
  assert.equal((await s.send(1)).status, 201); // A refusal does not use up the op.
});

test('no principal or an unknown account is refused the same way, before the body is read', async () => {
  const s = service();
  const none = await changesNothing(s, () => s.post('{', { account: null }));
  const unknown = await changesNothing(s, () => s.post('{', { account: 'nobody' }));
  assert.deepEqual(refusal(none), [401, 'UNAUTHENTICATED', false]);
  assert.deepEqual(unknown, none);
});

test('a failure at any step of the save stores nothing, and a retry then counts once', async () => {
  const faults = {
    ledger: "CREATE TRIGGER fault AFTER INSERT ON ledger BEGIN SELECT RAISE(ABORT, 'FAULT'); END",
    key: "CREATE TRIGGER fault AFTER INSERT ON operation_keys BEGIN SELECT RAISE(ABORT, 'FAULT'); END",
    'key delete': "CREATE TRIGGER fault BEFORE DELETE ON operation_keys BEGIN SELECT RAISE(ABORT, 'FAULT'); END",
    counter: "CREATE TRIGGER fault BEFORE UPDATE ON month_totals BEGIN SELECT RAISE(ABORT, 'FAULT'); END",
    'counter check': 'CREATE TRIGGER fault BEFORE UPDATE ON month_totals BEGIN UPDATE account_counters SET lifetime_units = -1; END',
  };
  for (const [name, sql] of Object.entries(faults)) {
    const s = service();
    if (name === 'key delete') { await s.send(1, { claimed_occurred_at: claimed }); s.clock.now = NOW + TEST_VALUES.KEY_RETENTION; }
    const counted = dump(s.sqlite).ledger.length;
    s.sqlite.exec(sql);
    assert.deepEqual(refusal(await changesNothing(s, () => s.send(1))), [500, 'INTERNAL', true], name);
    s.sqlite.exec('DROP TRIGGER fault');
    assert.equal((await s.send(1)).status, 201, name);
    assert.equal(dump(s.sqlite).ledger.length, counted + 1, name);
  }
});

test('a missing counter row is an internal error, never a success', async () => {
  const s = service();
  s.sqlite.exec('DELETE FROM global_counter');
  assert.deepEqual(refusal(await changesNothing(s, () => s.send(1))), [500, 'INTERNAL', true]);
  assert.deepEqual(s.logs, [{ event: 'submission', status: 500, outcome: 'INTERNAL', reason: 'COUNTER_MISSING' }]);
});

test('two connections interleaved: another request saves the op between the lookup and the save', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'accept-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, change, expected] of [['same details', {}, 200], ['different details', { units: 4 }, 409]]) {
    const path = join(dir, `${expected}.sqlite`);
    const other = service({ sqlite: openDatabase(path) });
    let winner;
    const s = service({ sqlite: openDatabase(path), wrap: (db) => ({ ...db, batch: async (statements) => { winner ??= await other.send(1, change); return db.batch(statements); } }) });
    const loser = await s.send(1);
    assert.equal(winner.status, 201, name);
    assert.equal(loser.status, expected, name);
    if (expected === 200) assert.equal(loser.text, winner.text);
    assert.equal(dump(s.sqlite).ledger.length, 1, name);
    assert.deepEqual(lifetimes(s.sqlite), [change.units ?? 3, 0], name);
    s.sqlite.close();
    other.sqlite.close();
  }
});

test('storage that is busy, or a duplicate whose key cannot be found, is a retryable refusal', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'accept-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'busy.sqlite');
  const s = service({ sqlite: openDatabase(path) });
  const other = openDatabase(path);
  other.exec('BEGIN IMMEDIATE');
  assert.deepEqual(refusal(await changesNothing(s, () => s.send(1))), [503, 'STORAGE_TRANSIENT', true]);
  other.exec('ROLLBACK');
  assert.equal((await s.send(1)).status, 201);
  s.sqlite.close();
  other.close();
  const odd = service({ wrap: (db) => ({ ...db, batch: async () => { throw new Error('LEDGER_LIVE_DUPLICATE'); } }) });
  assert.deepEqual(refusal(await changesNothing(odd, () => odd.send(1))), [503, 'STORAGE_TRANSIENT', true]);
});

test('after key expiry: too old with a consistent clock, accepted again with a clock moved back (O-3, Q-1)', async () => {
  const s = service();
  const first = await s.send(1, { claimed_occurred_at: claimed });
  s.clock.now = NOW + TEST_VALUES.KEY_RETENTION - 1;
  assert.equal((await changesNothing(s, () => s.send(1, { claimed_occurred_at: claimed }))).status, 200);
  s.clock.now += 1;
  assert.deepEqual(refusal(await changesNothing(s, () => s.send(1, { claimed_occurred_at: claimed }))), [422, 'OP_TOO_OLD', false]);
  const second = await s.send(1, { claimed_occurred_at: claimed, sent_at: claimed });
  assert.equal(second.status, 201);
  assert.notEqual(second.body.submission_id, first.body.submission_id);
  assert.deepEqual(lifetimes(s.sqlite), [6, 0]);
  assert.equal((await changesNothing(s, () => s.send(1, { claimed_occurred_at: claimed, sent_at: claimed }))).text, second.text);
});

test('the clock is read once, after the reads and just before the save', async () => {
  const steps = [];
  const s = service({
    clock: () => { steps.push('clock'); return NOW; },
    wrap: (db) => ({ all: (...a) => { steps.push('read'); return db.all(...a); }, batch: (...a) => { steps.push('save'); return db.batch(...a); } }),
  });
  await s.send(1);
  assert.deepEqual(steps, ['read', 'read', 'read', 'clock', 'save']);
});

test('nothing an account sees depends on how much others submitted', async () => {
  const seen = [];
  for (const others of [0, 7]) {
    let n = 0;
    const mine = service({ newId: () => `00000000-0000-4000-a000-00000000000${n += 1}` });
    const theirs = service({ sqlite: mine.sqlite });
    const answers = [await mine.send(1)];
    for (let i = 0; i < others; i += 1) await theirs.send(i, { account: 'acct-2' });
    answers.push(await mine.send(2), await mine.send(2), await mine.send(2, { units: 9 }), await mine.send(3, { units: 0 }));
    assert.equal(dump(mine.sqlite).ledger.at(-1).id, others + 2);
    seen.push({ answers, logs: mine.logs });
  }
  assert.deepEqual(seen[1], seen[0]);
  assert.deepEqual(seen[0].answers[0].headers, { 'cache-control': 'private, no-store', 'content-type': 'application/json' });
});

test('logs hold only the outcome: no ids, counts, times or error text', async () => {
  const s = service();
  await s.send(1);
  await s.send(1);
  await s.send(1, { units: 4 });
  await s.post('{');
  s.sqlite.exec('DROP TABLE operation_keys');
  await s.send(2);
  assert.deepEqual(s.logs, [
    { event: 'submission', status: 201, outcome: 'ACCEPTED' }, { event: 'submission', status: 200, outcome: 'REPLAYED' }, { event: 'submission', status: 409, outcome: 'OP_CONFLICT' },
    { event: 'submission', status: 400, outcome: 'VALIDATION_FAILED' }, { event: 'submission', status: 500, outcome: 'INTERNAL' },
  ]);
});

test('the handler does not start without approved settings', () => {
  assert.throws(() => createSubmissionHandler({ settings: { ...TEST_VALUES, MAX_OP_AGE: '[TBD]' } }), /MAX_OP_AGE is \[TBD\]/);
});
