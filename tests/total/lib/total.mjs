// A database with made-up accounts, counts put straight into it, and the batch. Local SQLite, not Cloudflare D1.
import { DatabaseSync } from 'node:sqlite';
import { localDatabase } from '../../../src/db/local.mjs';
import { migrate } from '../../../src/db/migrate.mjs';
import { createDeletion } from '../../../src/deletion/steps.mjs';
import { createPublicTotal } from '../../../src/total/batch.mjs';
import { ADD, JOURNAL_MIGRATIONS, MIGRATIONS, insert } from '../../db/lib/database.mjs';

export const NOW = Date.parse('2027-01-31T10:00:00.000Z');
export const HOUR = 3_600_000;
/** Test placeholders only. No value here is approved or proposed for real use. */
export const VALUES = { PUB_INTERVAL: HOUR, PUB_STEP: 10, PUB_MIN_DELTA: 10, PUB_MIN_CONTRIBUTORS: 3, PUB_MIN_TOTAL_CONTRIBUTORS: 4 };

export function open({ values = VALUES, wrap = (db) => db } = {}) {
  const [sqlite, journal] = [MIGRATIONS, JOURNAL_MIGRATIONS].map((migrations) => { const db = new DatabaseSync(':memory:'); migrate(db, migrations); return db; });
  const clock = { now: NOW };
  const logs = [];
  const log = (line) => logs.push(line);
  const db = wrap(localDatabase(sqlite));
  let last = 0;
  const row = (account, more) => {
    last += 1;
    if (!sqlite.prepare('SELECT 1 FROM accounts WHERE id = ?').get(account)) insert(sqlite, 'accounts', { id: account, zone: 'UTC', created_at: 0 });
    return Number(insert(sqlite, 'ledger', { ...ADD, account_id: account, op_id: `op-${last}`, public_id: `00000000-0000-4000-8000-${String(last).padStart(12, '0')}`, accepted_at: clock.now, ...more }).lastInsertRowid);
  };
  const total = (own = values) => createPublicTotal({ db, clock: () => clock.now, log, settings: own });
  const deletion = createDeletion({ db: localDatabase(sqlite), journal: localDatabase(journal), clock: () => clock.now, log, rows: 3 });
  return {
    sqlite, clock, logs, total,
    count: (account, units, month = '2027-01') => row(account, { units, occurred_local_date: `${month}-15`, attributed_local_date: `${month}-15`, attributed_month: month }),
    correct: (account, id, units, month = '2027-01') => row(account, { kind: 'CORRECTION', units: -units, corrected_submission_id: id, occurred_local_date: `${month}-15`, attributed_local_date: `${month}-15`, attributed_month: month }),
    remove: async (account) => { await deletion.begin(account); await deletion.goOn(account); },
    /** One batch in the next time slot. */
    batch: (own) => { clock.now += HOUR; return total(own).run(); },
    shown: () => sqlite.prepare('SELECT published_units AS p FROM publication_basis').get()?.p ?? null,
    basis: () => { const { id, slot, ...rest } = sqlite.prepare('SELECT * FROM publication_basis').get(); return Object.values(rest); },
    people: () => Object.values(sqlite.prepare('SELECT period_id, n FROM period_cohort').get()),
    everything: () => JSON.stringify(['publication_basis', 'publication_run', 'period_cohort', 'total_cohort', 'global_counter', 'month_totals', 'account_counters'].map((t) => sqlite.prepare(`SELECT * FROM ${t}`).all())),
  };
}
/** Four people with 30 in all, which is just enough of everything. */
export function four(options) {
  const s = open(options);
  s.first = s.count('a', 12);
  for (const [account, units] of [['b', 8], ['c', 7], ['d', 3]]) s.count(account, units);
  return s;
}
