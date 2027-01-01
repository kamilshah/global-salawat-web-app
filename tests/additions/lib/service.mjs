// Counting without an account, on a local SQLite database, not Cloudflare D1. Synthetic data only.
import { DatabaseSync } from 'node:sqlite';
import { createAdditions } from '../../../src/additions/handler.mjs';
import { localDatabase } from '../../../src/db/local.mjs';
import { migrate } from '../../../src/db/migrate.mjs';
import { MIGRATIONS, dump } from '../../db/lib/database.mjs';
import { drift } from '../../submissions/lib/oracle.mjs';

export const NOW = Date.parse('2027-01-31T10:00:00.000Z');
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
/** Test placeholders only. No value here is approved or proposed for real use. */
export const VALUES = { MAX_UNITS: 50, RETRY_FOR: 10 * HOUR, CODE_SLACK: HOUR, CODE_KEPT: 30 * HOUR, DAY_CEILING: 120, MAX_BODY_BYTES: 300, CLEAR_ROWS: 2, CLEAR_STEPS: 3 };
export const code = (n) => `abcdef00-0000-4000-9000-${String(n).padStart(12, '0')}`;

export function service({ settings = {}, wrap = (db) => db } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  migrate(sqlite, MIGRATIONS);
  const clock = { now: NOW };
  const logs = [];
  const { add, undo, clean } = createAdditions({ db: wrap(localDatabase(sqlite)), clock: () => clock.now, settings: { ...VALUES, ...settings }, log: (entry) => logs.push(entry) });
  async function post(handle, body, headers = {}) {
    const response = await handle(new Request('https://example.com/', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    const text = await response.text();
    return { status: response.status, body: JSON.parse(text), text, headers: Object.fromEntries(response.headers) };
  }
  return {
    sqlite, clock, logs, clean,
    add: (n, units = 3, more = {}, headers) => post(add, { code: code(n), units, tried_for: 0, ...more }, headers),
    undo: (n, more = {}) => post(undo, { code: code(n), ...more }),
    raw: (name, body) => post({ add, undo }[name], body),
    rows: () => sqlite.prepare('SELECT * FROM additions ORDER BY expires_at, code').all().map((r) => ({ ...r })),
    fresh: () => sqlite.prepare('SELECT n FROM addition_cohort').get().n,
    /** [added, taken back, accepted in each month] */
    totals: () => { const { global_counter: [g], month_totals: m } = dump(sqlite); return [g.gross_added_units, g.corrected_units, ...m.map((x) => x.accepted_units)]; },
    everything: () => JSON.stringify([dump(sqlite), ...['additions', 'addition_cohort'].map((t) => sqlite.prepare(`SELECT * FROM ${t}`).all())]),
    /** Every disagreement between the counters. Empty means that they are right. */
    wrong: () => drift(sqlite, { now: 1e15, retention: 1 }),
  };
}
