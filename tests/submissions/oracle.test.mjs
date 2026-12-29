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

/** Three submissions and two corrections of the first, then raw changes made with the protections switched off. */
async function tampered(sql) {
  const s = service();
  const { body } = await s.send(1);
  await s.send(2);
  await s.send(1, { account: 'acct-2' });
  for (const n of [3, 4]) assert.equal((await s.correct(n, body.submission_id, 1)).status, 201);
  assert.deepEqual(drift(s.sqlite, { now: NOW, retention: RETENTION }), []);
  for (const name of ['ledger_no_update', 'ledger_leaves_group', 'ledger_no_delete', 'ledger_to_pool', 'ledger_count', 'ledger_no_live_duplicate', 'ledger_correction']) s.sqlite.exec(`DROP TRIGGER ${name}`);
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
    ['UPDATE operation_keys SET expires_at = expires_at + 1 WHERE submission_id = 1', 'I4'],
    ['UPDATE operation_keys SET expires_at = expires_at - 1 WHERE submission_id = 4', 'I4'],
    ['UPDATE global_counter SET gross_added_units = gross_added_units + 1, corrected_units = corrected_units + 1', 'I3'],
    ['UPDATE month_totals SET gross_units = gross_units + 1, corrected_units = corrected_units + 1; UPDATE global_counter SET gross_added_units = gross_added_units + 1, corrected_units = corrected_units + 1', 'I3'],
    ['UPDATE ledger SET units = -3 WHERE id = 4', 'I4'],
    ['UPDATE ledger SET corrected_submission_id = 3 WHERE id = 4', 'I4'],
    ['UPDATE ledger SET corrected_submission_id = 4 WHERE id = 5', 'FIX'],
    ["UPDATE ledger SET attributed_local_date = '2027-01-30' WHERE id = 4", 'FIX'],
    ['UPDATE ledger SET effective_at = effective_at + 1 WHERE id = 4', 'FIX'],
    [`UPDATE ledger SET op_id = '${op(3)}' WHERE id = 5`, 'FIX'],
    ['UPDATE account_counters SET folded_units = folded_units + 1', 'I1'],
    ['UPDATE month_totals SET pool_units = pool_units + 1', 'I6'],
    ['UPDATE account_counters SET last_accepted_at = last_accepted_at + 1', 'LAST'],
    ['UPDATE period_cohort SET n = n - 1', 'I9'],
    ['UPDATE total_cohort SET n = n - 1', 'EVER'],
    ['UPDATE account_counters SET ever_contributed = 0', 'PART'],
    ['UPDATE account_counters SET last_period_id = 2', 'PART'],
    ["INSERT INTO groups (id, name, created_day) VALUES ('g-1', 'Test group', '2027-01-01'); UPDATE group_counters SET total_units = 1", 'I2'],
    ["INSERT INTO groups (id, name, created_day) VALUES ('g-1', 'Test group', '2027-01-01'); UPDATE group_counters SET folded_units = 1", 'I2'],
    ["UPDATE ledger SET group_id = 'gone' WHERE id = 2", 'I2'],
    ["UPDATE ledger SET group_id = 'gone' WHERE id = 4", 'FIX'],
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
 * One random history of submissions and corrections. The expected answer to each request is worked out here from the
 * rules alone, without the database: what each account was told decides what its totals and entries must be.
 */
async function history(seed, steps) {
  const pick = random(seed);
  const s = service();
  const told = new Map(); // account|op -> { details, expires, text }, the last one accepted
  const corrected = new Map(); // account|op -> { details, text }, kept for good (C-1)
  const entries = []; // { id, account, date, left }
  const oracle = { netUnits: 0, perAccount: { 'acct-1': 0, 'acct-2': 0 }, perGroup: {} };
  const seen = {};
  const count = (name) => { seen[name] = (seen[name] ?? 0) + 1; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let prev = snapshot(s.sqlite);
  for (let i = 0; i < steps; i += 1) {
    const where = `seed ${seed}, step ${i}`;
    s.clock.now += [0, 1, MINUTE, 90 * MINUTE, RETENTION][[0, 0, 1, 2, 2, 2, 3, 3, 3, 4][pick(10)]];
    const { now } = s.clock;
    const account = `acct-${1 + pick(2)}`;
    const n = pick(8);
    const key = `${account}|${n}`;
    const last = told.get(key);
    const before = corrected.get(key);
    // Half the time, repeat earlier details for this op, as a retry does.
    let details = pick(2) ? [last, before][pick(2)]?.details : null;
    if (!details && entries.length && pick(2)) details = { fix: pick(12) ? entries[Math.max(entries.length - 1 - pick(4), 0)].id : op(99), units: pick(20) };
    details ??= { units: pick(TEST_VALUES.MAX_UNITS_PER_OP + 2), source: ['TAP', 'MANUAL'][pick(2)], claimed: now - pick(2) * pick(700) * MINUTE };
    const sent = details.fix || pick(4) ? now : details.claimed; // sometimes a device whose clock moved back
    const target = entries.find((e) => e.id === details.fix && e.account === account);
    const fault = pick(8) === 0;

    const live = last && now < last.expires;
    let expected;
    let answer = last;
    if (live) expected = same(details, last.details) ? 200 : 409;
    else if (details.units < 1 || details.units > TEST_VALUES.MAX_UNITS_PER_OP) expected = 400;
    else if (details.fix && before) { expected = same(details, before.details) ? 200 : 409; answer = before; if (expected === 200) count('late repeat'); }
    else if (details.fix && !target) expected = 404;
    else if (details.fix ? details.units > target.left : sent - details.claimed > TEST_VALUES.MAX_OP_AGE) expected = 422;
    else expected = fault ? 500 : 201;

    if (fault) s.sqlite.exec("CREATE TRIGGER fault AFTER INSERT ON operation_keys BEGIN SELECT RAISE(ABORT, 'FAULT'); END");
    const result = details.fix ? await s.correct(n, details.fix, details.units, { account })
      : await s.post({ op_id: op(n), units: details.units, source: details.source, claimed_occurred_at: new Date(details.claimed).toISOString(), sent_at: new Date(sent).toISOString() }, { account });
    if (fault) s.sqlite.exec('DROP TRIGGER fault');
    assert.equal(result.status, expected, where);
    count(`${details.fix ? 'fix' : 'add'} ${expected}`);
    if (expected === 200) assert.equal(result.text, answer.text, where);
    if (expected === 201) {
      if (last && !details.fix) count('again');
      told.set(key, { details, expires: now + RETENTION, text: result.text });
      const change = details.fix ? -details.units : details.units;
      if (details.fix) {
        corrected.set(key, { details, text: result.text });
        target.left += change;
      } else {
        const date = new Date(now - Math.max(sent - details.claimed, 0)).toISOString().slice(0, 10);
        entries.push({ id: result.body.submission_id, account, date, left: change });
      }
      oracle.netUnits += change;
      oracle.perAccount[account] += change;
    }
    assert.deepEqual(drift(s.sqlite, { now, retention: RETENTION, prev }), [], where);
    const took = Object.keys(oracle.perAccount).filter((a) => entries.some((e) => e.account === a)).length;
    assert.deepEqual(s.sqlite.prepare('SELECT p.n AS period, t.n AS ever FROM period_cohort p, total_cohort t').all().map((r) => [r.period, r.ever]), [[took, took]], where);
    prev = snapshot(s.sqlite);
    assert.deepEqual(compareWithOracle(prev, oracle), [], where);

    // What the account can read is what it was told.
    const today = new Date(now).toISOString().slice(0, 10);
    const own = entries.filter((e) => e.account === account);
    const days = {};
    for (const e of own) if (e.date.startsWith(today.slice(0, 7))) days[e.date] = (days[e.date] ?? 0) + e.left;
    const { body } = await s.totals('', account);
    assert.deepEqual([body.lifetime_units, Object.fromEntries(body.days.map((d) => [d.local_date, d.units]))], [oracle.perAccount[account], days], where);
    assert.deepEqual((await s.entries(today, account)).body.entries.map((e) => [e.submission_id, e.units]), own.filter((e) => e.date === today).reverse().map((e) => [e.id, e.left]), where);
  }
  assert.equal(dump(s.sqlite).ledger.length, seen['add 201'] + (seen['fix 201'] ?? 0));
  return seen;
}

test('seeded random histories: every answer, every total and every entry is as expected after every step', async () => {
  const total = {};
  for (let seed = 1; seed <= 20; seed += 1) for (const [k, n] of Object.entries(await history(seed, 100))) total[k] = (total[k] ?? 0) + n;
  // Each kind of answer must really occur, including an op counted again after its key expired (Q-1), and a correction
  // repeated after its key expired (C-1).
  for (const kind of ['add 200', 'add 201', 'add 400', 'add 409', 'add 422', 'add 500', 'again', 'fix 200', 'fix 201', 'fix 400', 'fix 404', 'fix 409', 'fix 422', 'fix 500', 'late repeat']) assert.ok(total[kind] >= 10, `${kind}: ${total[kind]} of ${JSON.stringify(total)}`);
});
