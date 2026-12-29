// Reads the SQLite tables into the snapshot that the reconciliation checker (tests/synthetic/lib/invariants.mjs, #40)
// understands, and adds the checks this schema needs. It recomputes everything from rows and repairs nothing.
import { check } from '../../synthetic/lib/invariants.mjs';
import { dump } from '../../db/lib/database.mjs';

const sum = (rows, of) => rows.reduce((total, row) => total + of(row), 0);
const opOf = (row) => `${row.account_id}|${row.op_id}`;

/**
 * An op may be counted again once its key has expired (#83 Q-1), so I4 "unique (account, op)" is read among live keys.
 * The checker compares op ids across the whole ledger, so a later acceptance gets its number added here, and drift()
 * checks separately that the two were never live together.
 */
export function snapshot(sqlite) {
  const { ledger, account_counters, global_counter: [global], month_totals } = dump(sqlite);
  const times = new Map();
  const acceptance = (row) => { const n = (times.get(opOf(row)) ?? 0) + 1; times.set(opOf(row), n); return n; };
  const [basis] = sqlite.prepare('SELECT * FROM publication_basis WHERE slot IS NOT NULL').all();
  return {
    accounts: Object.fromEntries(account_counters.map((a) => [a.account_id, { id: a.account_id, lifetime: a.lifetime_units, folded: a.folded_units }])),
    groups: Object.fromEntries(sqlite.prepare('SELECT * FROM group_counters').all().map((g) => [g.group_id, { id: g.group_id, total: g.total_units, folded: g.folded_units }])),
    global: { gross: global.gross_added_units, corrected: global.corrected_units },
    months: Object.fromEntries(month_totals.map((m) => [m.attributed_month, {
      state: 'OPEN', accepted: m.accepted_units, live: m.live_units, aggregate: 0, pool: m.pool_units, acceptedRows: m.accepted_rows, liveRows: m.live_rows, aggregateRows: 0, poolRows: m.pool_rows,
    }])),
    ledger: ledger.map((r) => ({ id: r.id, accountId: r.account_id, opId: `${r.op_id}#${acceptance(r)}`, kind: r.kind, units: r.units, groupId: r.group_id, month: r.attributed_month, corrects: r.corrected_submission_id })),
    chunks: [], published: basis?.published_units ?? 0, step: basis?.step,
    basis: basis ? { G: basis.gross_added_units, C: basis.corrected_units, I: basis.exact_units, P: basis.published_units } : null,
  };
}

/** Every disagreement found, as { id, counter, detail }. Empty means the totals are right. */
export function drift(sqlite, { now, retention, prev = null }) {
  const seen = snapshot(sqlite);
  const found = check(seen, { prev, floorStep: seen.step }); // I8a to I8d with the step stored with the value
  const add = (id, counter, detail) => found.push({ id, counter, detail });
  const { ledger, operation_keys: keys, account_counters, global_counter: [global], month_totals } = dump(sqlite);

  // Half way through a deletion the keys and the last time are still there, but not all rows.
  const deleting = new Set(sqlite.prepare("SELECT id FROM accounts WHERE state = 'DELETING'").all().map((a) => a.id));

  // I3, gross and corrected parts, from the rows. The parts of rows that went to the pool are known only as at least 0.
  for (const m of month_totals) {
    const rows = ledger.filter((r) => r.attributed_month === m.attributed_month);
    const parts = [m.gross_units - sum(rows, (r) => Math.max(r.units, 0)), m.corrected_units - sum(rows, (r) => Math.max(-r.units, 0))];
    if (parts[0] - parts[1] !== m.pool_units || parts.some((left) => left < 0 || (left > 0 && !m.pool_rows))) add('I3', `month:${m.attributed_month}`, 'gross or corrected disagrees with the rows');
  }
  if (global.gross_added_units !== sum(month_totals, (m) => m.gross_units) || global.corrected_units !== sum(month_totals, (m) => m.corrected_units)) add('I3', 'global', 'gross or corrected disagrees with the months');

  // I4 among live keys: no two rows of one op were live together, and each live row has exactly its own key
  for (const [i, row] of ledger.entries()) {
    const until = row.accepted_at + retention;
    if (ledger.slice(i + 1).some((r) => opOf(r) === opOf(row) && r.accepted_at < until)) add('I4', `row:${row.id}`, 'counted again while its key was live');
    if (now < until && !keys.some((k) => k.submission_id === row.id)) add('I4', `row:${row.id}`, 'live row without a key');
  }
  for (const key of keys) {
    const row = ledger.find((r) => r.id === key.submission_id);
    if (!row && deleting.has(key.account_id)) continue;
    const same = row && ['account_id', 'op_id', 'public_id', 'accepted_at', 'attributed_local_date', 'attributed_month', 'late_attribution'].every((c) => row[c] === key[c]);
    if (!same || key.expires_at !== key.accepted_at + retention) add('I4', `key:${opOf(key)}`, 'key disagrees with its row');
  }

  // I2 is checked above for each group; here that no row names one that is gone.
  for (const row of ledger) if (row.group_id !== null && !seen.groups[row.group_id]) add('I2', `row:${row.id}`, 'names a group that is not there');

  // Half way through the deletion of a group, a correction can still be in it while its original is not, or the other way.
  const leaving = new Set(sqlite.prepare("SELECT id FROM groups WHERE state = 'DELETING'").all().map((g) => g.id));
  const inGroup = (row) => (leaving.has(row.group_id) ? null : row.group_id);

  // Corrections: each belongs to a submission it matches, and one op corrects once for good (#96 C-1)
  const fixes = ledger.filter((r) => r.kind === 'CORRECTION');
  for (const [i, row] of fixes.entries()) {
    const original = ledger.find((r) => r.id === row.corrected_submission_id && r.kind === 'ADD');
    const same = original && ['account_id', 'source', 'effective_at', 'occurred_local_date', 'attributed_local_date', 'attributed_month', 'late_attribution'].every((c) => row[c] === original[c]) && inGroup(row) === inGroup(original);
    if (!same) add('FIX', `row:${row.id}`, 'correction disagrees with its original');
    if (fixes.slice(i + 1).some((r) => opOf(r) === opOf(row))) add('FIX', `row:${row.id}`, 'the same correction is stored twice');
  }

  for (const a of account_counters.filter((a) => !deleting.has(a.account_id))) {
    const latest = ledger.filter((r) => r.account_id === a.account_id && r.kind === 'ADD').reduce((t, r) => Math.max(t ?? r.accepted_at, r.accepted_at), null);
    if (a.last_accepted_at !== latest) add('LAST', `account:${a.account_id}`, 'last accepted time disagrees with the rows');
  }

  // I9: the numbers of people are at least the accounts that are still there and took part. More is right after a deletion.
  const [{ period_id: period, n }] = sqlite.prepare('SELECT period_id, n FROM period_cohort').all();
  const [{ n: ever }] = sqlite.prepare('SELECT n FROM total_cohort').all();
  if (n < account_counters.filter((a) => a.last_period_id === period).length) add('I9', 'period', 'fewer people than accounts that took part');
  if (ever < sum(account_counters, (a) => a.ever_contributed)) add('EVER', 'ever', 'fewer people than accounts that ever took part');
  for (const a of account_counters) if (Boolean(a.ever_contributed) !== (a.last_accepted_at !== null) || Boolean(a.ever_contributed) !== (a.last_period_id !== null) || a.last_period_id > period) add('PART', `account:${a.account_id}`, 'what is noted of taking part disagrees');
  return found;
}
