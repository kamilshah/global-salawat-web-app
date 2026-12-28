// Compares the database with a separate calculation. Local SQLite, not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { compareWithOracle } from '../synthetic/lib/invariants.mjs';
import { dump } from '../db/lib/database.mjs';
import { TEST_VALUES } from './lib/config.mjs';
import { drift, snapshot } from './lib/oracle.mjs';
import { MINUTE, NOW, op, service } from './lib/service.mjs';

const RETENTION = TEST_VALUES.KEY_RETENTION;
const ids = (found) => [...new Set(found.map((d) => d.id))];

/** Three submissions, then raw changes made with the protections switched off. */
async function tampered(sql) {
  const s = service();
  await s.send(1);
  await s.send(2);
  await s.send(1, { account: 'acct-2' });
  assert.deepEqual(drift(s.sqlite, { now: NOW, retention: RETENTION }), []);
  for (const name of ['ledger_no_update', 'ledger_no_delete', 'ledger_count', 'ledger_no_live_duplicate']) s.sqlite.exec(`DROP TRIGGER ${name}`);
  s.sqlite.exec(sql);
  return ids(drift(s.sqlite, { now: NOW, retention: RETENTION }));
}

test('the separate calculation notices each kind of wrong total', async () => {
  const copy = `INSERT INTO ledger (public_id, account_id, op_id, salawat_type_id, kind, units, source, accepted_at, effective_at, occurred_local_date, attributed_local_date, attributed_month, late_attribution)
    SELECT '00000000-0000-4000-b000-000000000000', account_id, op_id, 1, kind, units, source, accepted_at + 1, effective_at, occurred_local_date, attributed_local_date, attributed_month, 0 FROM ledger WHERE id = 1`;
  const cases = [
    ['UPDATE account_counters SET lifetime_units = lifetime_units + 1', 'I1'],
    ['UPDATE global_counter SET gross_added_units = gross_added_units + 1', 'I3'],
    ['UPDATE month_totals SET gross_units = gross_units + 1', 'I3'],
    ['UPDATE month_totals SET live_units = live_units + 1', 'I6'],
    ['UPDATE month_totals SET accepted_rows = accepted_rows + 1', 'I6'],
    ['DELETE FROM ledger WHERE id = 1', 'I1'],
    ['UPDATE ledger SET units = units + 1 WHERE id = 1', 'I1'],
    [copy, 'I4'],
    ['DELETE FROM operation_keys WHERE submission_id = 1', 'I4'],
    ['UPDATE operation_keys SET submission_id = 2 WHERE submission_id = 1', 'I4'],
    ["UPDATE operation_keys SET attributed_local_date = '2027-01-30' WHERE submission_id = 1", 'I4'],
    ['UPDATE account_counters SET last_accepted_at = last_accepted_at + 1', 'LAST'],
  ];
  for (const [sql, expected] of cases) {
    const found = await tampered(sql);
    assert.ok(found.includes(expected), `${sql.slice(0, 70)}: found ${found.join() || 'nothing'}`);
  }
});

test('totals that go down between two observations are noticed (I5)', async () => {
  const s = service();
  await s.send(1);
  const prev = snapshot(s.sqlite);
  s.sqlite.exec('UPDATE global_counter SET gross_added_units = 0');
  assert.ok(ids(drift(s.sqlite, { now: NOW, retention: RETENTION, prev })).includes('I5'));
});

/** A small repeatable random source (mulberry32). */
function random(seed) {
  let a = seed;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

/**
 * One random history. The expected answer to each request is worked out here from the rules alone, without the
 * database: what each account was told decides what its totals must be.
 */
async function history(seed, steps) {
  const pick = random(seed);
  const s = service();
  const told = new Map(); // account|op -> { details, expires, text }
  const oracle = { netUnits: 0, perAccount: { 'acct-1': 0, 'acct-2': 0 }, perGroup: {} };
  const seen = {};
  let prev = snapshot(s.sqlite);
  for (let i = 0; i < steps; i += 1) {
    const where = `seed ${seed}, step ${i}`;
    s.clock.now += [0, 1, MINUTE, 90 * MINUTE, RETENTION][[0, 0, 1, 2, 2, 2, 3, 3, 3, 4][pick(10)]];
    const account = `acct-${1 + pick(2)}`;
    const n = pick(6);
    const last = told.get(`${account}|${n}`);
    // Half the time, repeat the earlier details for this op, as a retry does.
    const details = last && pick(2) ? last.details : { units: pick(TEST_VALUES.MAX_UNITS_PER_OP + 2), source: ['TAP', 'MANUAL', 'MIXED'][pick(3)], claimed: s.clock.now - pick(2) * pick(700) * MINUTE };
    const sent = pick(4) ? s.clock.now : details.claimed; // sometimes a device whose clock moved back
    const fault = pick(8) === 0;
    if (fault) s.sqlite.exec("CREATE TRIGGER fault AFTER INSERT ON operation_keys BEGIN SELECT RAISE(ABORT, 'FAULT'); END");

    const live = last && s.clock.now < last.expires;
    let expected;
    if (live) expected = JSON.stringify(details) === JSON.stringify(last.details) ? 200 : 409;
    else if (details.units < 1 || details.units > TEST_VALUES.MAX_UNITS_PER_OP) expected = 400;
    else if (sent - details.claimed > TEST_VALUES.MAX_OP_AGE) expected = 422;
    else expected = fault ? 500 : 201;

    const result = await s.post({ op_id: op(n), units: details.units, source: details.source, claimed_occurred_at: new Date(details.claimed).toISOString(), sent_at: new Date(sent).toISOString() }, { account });
    if (fault) s.sqlite.exec('DROP TRIGGER fault');
    assert.equal(result.status, expected, where);
    seen[expected] = (seen[expected] ?? 0) + 1;
    if (last && expected === 201) seen.again = (seen.again ?? 0) + 1;
    if (expected === 200) assert.equal(result.text, last.text, where);
    if (expected === 201) {
      told.set(`${account}|${n}`, { details, expires: s.clock.now + RETENTION, text: result.text });
      oracle.netUnits += details.units;
      oracle.perAccount[account] += details.units;
    }
    assert.deepEqual(drift(s.sqlite, { now: s.clock.now, retention: RETENTION, prev }), [], where);
    prev = snapshot(s.sqlite);
    assert.deepEqual(compareWithOracle(prev, oracle), [], where);
  }
  assert.equal(dump(s.sqlite).ledger.length, seen[201]);
  return seen;
}

test('seeded random histories: every answer and every total is as expected after every step', async () => {
  const total = {};
  for (let seed = 1; seed <= 20; seed += 1) for (const [k, n] of Object.entries(await history(seed, 100))) total[k] = (total[k] ?? 0) + n;
  // Each kind of answer must really occur, including an op counted again after its key expired (Q-1).
  for (const kind of ['200', '201', '400', '409', '422', '500', 'again']) assert.ok(total[kind] >= 20, `${kind}: ${total[kind]}`);
});
