// POST /v1/corrections (#96). Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createCorrectionHandler } from '../../src/submissions/correct.mjs';
import { dump, group, insert } from '../db/lib/database.mjs';
import { TEST_VALUES } from './lib/config.mjs';
import { MINUTE, NOW, op, openDatabase, service } from './lib/service.mjs';

const RETENTION = TEST_VALUES.KEY_RETENTION;
const lifetimes = (s) => dump(s.sqlite).account_counters.map((r) => r.lifetime_units);
const refusal = (result) => [result.status, result.body.code, result.body.retryable];

async function changesNothing(s, act) {
  const before = dump(s.sqlite);
  const result = await act();
  assert.deepEqual(dump(s.sqlite), before);
  return result;
}

/** A service where acct-1 has submitted 5 units as op 1. */
async function withFive(options) {
  const s = service(options);
  const { body } = await s.send(1, { units: 5 });
  return { ...s, original: body.submission_id };
}

test('a correction takes its units off once: 201, then 200 with the identical body', async () => {
  const s = await withFive();
  const before = dump(s.sqlite).ledger[0];
  s.clock.now += MINUTE;
  const first = await s.correct(2, s.original, 2);
  assert.equal(first.status, 201);
  assert.deepEqual(first.body, { submission_id: first.body.submission_id, accepted_at: new Date(NOW + MINUTE).toISOString(), attributed_local_date: '2027-01-31', late_attribution: false });
  assert.notEqual(first.body.submission_id, s.original);
  s.clock.now += MINUTE;
  const again = await changesNothing(s, () => s.correct(2, s.original.toUpperCase(), 2, { op_id: op(2).toUpperCase() }));
  assert.deepEqual([again.status, again.text], [200, first.text]);
  const { ledger, global_counter: [global], month_totals: [month] } = dump(s.sqlite);
  assert.deepEqual([ledger.length, ledger[0], ledger[1].units, ledger[1].corrected_submission_id], [2, before, -2, 1]);
  assert.deepEqual([lifetimes(s), global.gross_added_units, global.corrected_units, month.accepted_units], [[3, 0], 5, 2, 3]);
});

test('a retry is answered before any check, as for submissions', async () => {
  const s = await withFive();
  const first = await s.correct(2, s.original, 2);
  const strict = service({ sqlite: s.sqlite, settings: { MAX_UNITS_PER_OP: 1 } });
  const again = await changesNothing(s, () => strict.correct(2, s.original, 2));
  assert.deepEqual([again.status, again.text], [200, first.text]);
});

test('the correction counts on the day, month, source and time of its original, also when that was late', async () => {
  const s = service({ isOpen: (month) => month !== '2027-01' });
  s.clock.now = NOW + 15 * 60 * MINUTE;
  const { body } = await s.send(1, { age: 600 * MINUTE, units: 5, source: 'MANUAL' });
  s.clock.now += 3 * 24 * 60 * MINUTE;
  const result = await s.correct(2, body.submission_id, 1);
  assert.deepEqual([result.body.attributed_local_date, result.body.late_attribution], ['2027-02-01', true]);
  const { ledger: [original, row], operation_keys: keys } = dump(s.sqlite);
  assert.deepEqual(row, { ...original, id: 2, op_id: op(2), kind: 'CORRECTION', units: -1, accepted_at: s.clock.now, corrected_submission_id: 1, public_id: result.body.submission_id });
  assert.equal(keys.find((k) => k.op_id === op(2)).expires_at, s.clock.now + RETENTION);
});

test('corrections stop at exactly nothing left', async () => {
  const s = await withFive();
  await s.send(9, { units: 9 });
  assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, s.original, 6))), [422, 'LIMIT_EXCEEDED', false]);
  assert.equal((await s.correct(3, s.original, 3)).status, 201);
  assert.deepEqual(refusal(await changesNothing(s, () => s.correct(4, s.original, 3))), [422, 'LIMIT_EXCEEDED', false]);
  assert.equal((await s.correct(5, s.original, 2)).status, 201);
  assert.deepEqual(refusal(await changesNothing(s, () => s.correct(6, s.original, 1))), [422, 'LIMIT_EXCEEDED', false]);
  assert.deepEqual(lifetimes(s), [9, 0]);
});

test('an unknown, foreign or correction id gives the same answer and changes nothing', async () => {
  const s = await withFive();
  const foreign = (await s.send(1, { account: 'acct-2' })).body.submission_id;
  const correction = (await s.correct(2, s.original, 1)).body.submission_id;
  const answers = [];
  for (const target of [op(77), foreign, correction]) answers.push(await changesNothing(s, () => s.correct(3, target, 1)));
  assert.deepEqual(refusal(answers[0]), [404, 'NOT_FOUND', false]);
  assert.deepEqual(answers[1], answers[0]);
  assert.deepEqual(answers[2], answers[0]);
});

test('invalid corrections are refused with a stable code and change nothing', async () => {
  const s = await withFive();
  for (const units of [0, -1, 1.5, '1', null, TEST_VALUES.MAX_UNITS_PER_OP + 1, 1e300]) assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, s.original, units))), [400, 'VALIDATION_FAILED', false], String(units));
  for (const id of ['1', 1, null, `${s.original}0`]) assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, id, 1))), [400, 'VALIDATION_FAILED', false], String(id));
  for (const change of [{ op_id: 'x' }, { reason_code: 'MISTAKE' }, { source: 'TAP' }]) assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, s.original, 1, change))), [400, 'VALIDATION_FAILED', false]);
  for (const text of ['{', 'null', '[]', 'x'.repeat(TEST_VALUES.MAX_BODY_BYTES + 1)]) assert.deepEqual(refusal(await changesNothing(s, () => s.post(text, { to: 'corrections' }))), [400, 'VALIDATION_FAILED', false]);
  assert.equal((await s.correct(2, s.original, 1)).status, 201); // A refusal does not use up the op.
});

test('an op used for something else is a conflict, between corrections and submissions too', async () => {
  const s = await withFive();
  const other = (await s.send(2)).body.submission_id;
  await s.correct(3, s.original, 1);
  for (const act of [() => s.correct(3, s.original, 2), () => s.correct(3, other, 1), () => s.correct(1, s.original, 5), () => s.send(3, { units: 1 })]) {
    assert.deepEqual(refusal(await changesNothing(s, act)), [409, 'OP_CONFLICT', false]);
  }
});

test('a correction repeated after its key has expired is not taken off twice (C-1)', async () => {
  const s = await withFive();
  const other = (await s.send(2)).body.submission_id;
  const first = await s.correct(3, s.original, 3); // 2 left, so a second one would be too much
  s.clock.now += RETENTION;
  const late = await changesNothing(s, () => s.correct(3, s.original.toUpperCase(), 3));
  assert.deepEqual([late.status, late.text], [200, first.text]);
  for (const [target, units] of [[s.original, 1], [other, 3]]) assert.deepEqual(refusal(await changesNothing(s, () => s.correct(3, target, units))), [409, 'OP_CONFLICT', false]);
  assert.deepEqual(lifetimes(s), [5, 0]);
});

test('an expired op of a submission can be used by a correction, which counts once', async () => {
  const s = await withFive();
  s.clock.now += RETENTION;
  const first = await s.correct(1, s.original, 1);
  assert.equal(first.status, 201);
  assert.equal((await changesNothing(s, () => s.correct(1, s.original, 1))).text, first.text);
  assert.deepEqual(lifetimes(s), [4, 0]);
});

test('a submission in a month that is not open cannot be corrected, but a retry is still answered', async () => {
  let open = true;
  const s = await withFive({ isOpen: () => open });
  const first = await s.correct(2, s.original, 1);
  open = false;
  assert.deepEqual(refusal(await changesNothing(s, () => s.correct(3, s.original, 9))), [409, 'MONTH_CLOSED', false]);
  s.clock.now += RETENTION;
  assert.equal((await changesNothing(s, () => s.correct(2, s.original, 1))).text, first.text);
});

test("the month that must be open is the original's, not today's", async () => {
  const closed = new Set();
  const s = await withFive({ isOpen: (month) => !closed.has(month) });
  closed.add('2027-01');
  s.clock.now = NOW + 24 * 60 * MINUTE;
  assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, s.original, 1))), [409, 'MONTH_CLOSED', false]);
  const { body } = await s.send(3);
  assert.deepEqual([body.attributed_local_date, (await s.correct(4, body.submission_id, 1)).status], ['2027-02-01', 201]);
});

test('the correction carries the group of its original, although no route sets one yet (#42)', async () => {
  const s = await withFive();
  const { id, ...row } = dump(s.sqlite).ledger[0];
  group(s.sqlite, 'g-1');
  insert(s.sqlite, 'ledger', { ...row, op_id: op(8), public_id: op(8), group_id: 'g-1' });
  assert.equal((await s.correct(2, op(8), 1)).status, 201);
  assert.equal(dump(s.sqlite).ledger.at(-1).group_id, 'g-1');
});

test('no principal or an unknown account is refused the same way, before the body is read', async () => {
  const s = await withFive();
  const none = await changesNothing(s, () => s.post('{', { account: null, to: 'corrections' }));
  assert.deepEqual(refusal(none), [401, 'UNAUTHENTICATED', false]);
  assert.deepEqual(await changesNothing(s, () => s.post('{', { account: 'nobody', to: 'corrections' })), none);
});

test('a failure at any step of the save stores nothing, and a retry then applies once', async () => {
  for (const [event, table] of [['AFTER INSERT', 'ledger'], ['AFTER INSERT', 'operation_keys'], ['BEFORE UPDATE', 'account_counters'], ['BEFORE UPDATE', 'month_totals']]) {
    const s = await withFive();
    s.sqlite.exec(`CREATE TRIGGER fault ${event} ON ${table} BEGIN SELECT RAISE(ABORT, 'FAULT'); END`);
    assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, s.original, 2))), [500, 'INTERNAL', true], table);
    s.sqlite.exec('DROP TRIGGER fault');
    assert.equal((await s.correct(2, s.original, 2)).status, 201, table);
    assert.deepEqual(lifetimes(s), [3, 0], table);
  }
});

test('two connections interleaved: another correction is saved between the lookup and the save', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'correct-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cases = [
    ['more than is left together', (other, id) => other.correct(3, id, 3), 422, 2],
    ['the same correction', (other, id) => other.correct(2, id, 3), 200, 2],
    ['the same op, other details', (other, id) => other.correct(2, id, 1), 409, 4],
    ['the same op, as a submission', (other) => other.send(2, { units: 1 }), 409, 6],
    ['the same correction, whose key then expires', async (other, id) => { const r = await other.correct(2, id, 3); other.sqlite.exec('DELETE FROM operation_keys'); return r; }, 200, 2],
  ];
  for (const [i, [name, act, status, left]] of cases.entries()) {
    const path = join(dir, `${i}.sqlite`);
    const other = service({ sqlite: openDatabase(path) });
    let winner;
    let race = false;
    const s = await withFive({ sqlite: openDatabase(path), wrap: (db) => ({ ...db, batch: async (statements) => { if (race) winner ??= await act(other, s.original); return db.batch(statements); } }) });
    race = true;
    const loser = await s.correct(2, s.original, 3);
    assert.deepEqual([winner.status, loser.status], [201, status], name);
    if (status === 200) assert.equal(loser.text, winner.text, name);
    assert.deepEqual(lifetimes(s), [left, 0], name);
    s.sqlite.close();
    other.sqlite.close();
  }
});

test('the same correction is saved before any one of the reads of the second: the second is answered as a retry', async () => {
  for (let before = 1; before <= 4; before += 1) {
    let reads = null;
    let winner;
    const other = service();
    const s = await withFive({ sqlite: other.sqlite, wrap: (db) => ({ ...db, all: async (...statement) => { if (reads !== null && (reads += 1) === before) winner = await other.correct(2, s.original, 3); return db.all(...statement); } }) });
    reads = 0;
    const loser = await s.correct(2, s.original, 3); // less than that is left of the 5 after the first
    assert.deepEqual([reads, winner.status, loser.status, loser.text], [4, 201, 200, winner.text], `before read ${before}`);
    assert.deepEqual(lifetimes(s), [2, 0]);
  }
});

test('either refusal by the database is answered as a retry, whichever rule speaks first', async () => {
  for (const missing of ['ledger_correction', 'ledger_no_live_duplicate']) {
    let race = false;
    let winner;
    const other = service();
    const s = await withFive({ sqlite: other.sqlite, wrap: (db) => ({ ...db, batch: async (statements) => { if (race) winner ??= await other.correct(2, s.original, 2); return db.batch(statements); } }) });
    s.sqlite.exec(`DROP TRIGGER ${missing}`);
    race = true;
    const loser = await s.correct(2, s.original, 2); // enough is left for a second one
    assert.deepEqual([winner.status, loser.status, loser.text], [201, 200, winner.text], missing);
    assert.deepEqual(lifetimes(s), [3, 0], missing);
  }
});

test('busy storage, or a duplicate that cannot be found, is a retryable refusal', async () => {
  let reason = null;
  const s = await withFive({ wrap: (db) => ({ ...db, batch: async (statements) => { if (reason) throw new Error(reason); return db.batch(statements); } }) });
  for (reason of ['LEDGER_LIVE_DUPLICATE', 'CORRECTION_REPEATED']) assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, s.original, 1))), [503, 'STORAGE_TRANSIENT', true]);
  reason = 'CORRECTION_ORIGINAL';
  assert.deepEqual(refusal(await changesNothing(s, () => s.correct(2, s.original, 1))), [500, 'INTERNAL', true]);
});

test('the clock is read once, after the reads and just before the save (C-2)', async () => {
  const steps = [];
  const s = await withFive({
    clock: () => { steps.push('clock'); return NOW; },
    wrap: (db) => ({ all: (...a) => { steps.push('read'); return db.all(...a); }, batch: (...a) => { steps.push('save'); return db.batch(...a); } }),
  });
  steps.length = 0;
  assert.equal((await s.correct(2, s.original, 1)).status, 201);
  assert.deepEqual(steps, ['read', 'read', 'read', 'read', 'clock', 'save']);
});

test('answers and logs show nothing about others, the ledger id or what is left', async () => {
  const seen = [];
  for (const others of [0, 7]) {
    let n = 0;
    const s = service({ newId: () => `00000000-0000-4000-a000-00000000000${n += 1}` });
    const theirs = service({ sqlite: s.sqlite });
    const original = (await s.send(1)).body.submission_id;
    for (let i = 0; i < others; i += 1) await theirs.send(i, { account: 'acct-2' });
    const answers = [await s.correct(2, original, 1), await s.correct(2, original, 1), await s.correct(3, original, 9), await s.correct(3, op(5), 1)];
    seen.push({ answers, logs: s.logs });
  }
  assert.deepEqual(seen[1], seen[0]);
  assert.deepEqual(seen[0].logs.slice(1), [
    { event: 'correction', status: 201, outcome: 'ACCEPTED' }, { event: 'correction', status: 200, outcome: 'REPLAYED' },
    { event: 'correction', status: 422, outcome: 'LIMIT_EXCEEDED' }, { event: 'correction', status: 404, outcome: 'NOT_FOUND' },
  ]);
  for (const { headers } of seen[0].answers) assert.deepEqual(headers, { 'cache-control': 'private, no-store', 'content-type': 'application/json' });
});

test('the correction handler does not start without approved settings', () => {
  assert.throws(() => createCorrectionHandler({ settings: { ...TEST_VALUES, KEY_RETENTION: '[TBD]' } }), /KEY_RETENTION is \[TBD\]/);
});
