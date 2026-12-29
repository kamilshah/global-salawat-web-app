// Test helpers. Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { migrate, readMigrations } from '../../../src/db/migrate.mjs';

// The mutation test points this at a copy of the migrations with one protection removed.
export const MIGRATIONS = readMigrations(process.env.TEST_MIGRATIONS_DIR ?? fileURLToPath(new URL('../../../migrations/', import.meta.url)));
export const JOURNAL_MIGRATIONS = readMigrations(fileURLToPath(new URL('../../../migrations/journal/', import.meta.url)));

export function open(migrations = MIGRATIONS) {
  const db = new DatabaseSync(':memory:');
  migrate(db, migrations);
  for (const id of ['acct-1', 'acct-2']) insert(db, 'accounts', { id, zone: 'UTC', created_at: 0 });
  return db;
}

export function insert(db, table, row, conflict = '') {
  const names = Object.keys(row);
  return db.prepare(`INSERT ${conflict} INTO ${table} (${names}) VALUES (${names.map(() => '?')})`).run(...Object.values(row));
}

/** A group in use with every account in it, for a test that needs one but isn't about groups. */
export function group(db, id) {
  db.exec("UPDATE accounts SET display_name = 'Name' WHERE display_name IS NULL");
  insert(db, 'groups', { id, name: 'Test group', created_day: '2027-01-01' });
  db.prepare("INSERT INTO group_members (group_id, account_id, ref, role, may_invite, joined_day, words_version) SELECT ?, id, lower(hex(randomblob(16))), 'OWNER', 0, '2027-01-01', 'v1' FROM accounts").run(id);
  db.prepare("UPDATE groups SET state = 'ACTIVE' WHERE id = ?").run(id);
}

export const ADD = {
  account_id: 'acct-1', op_id: 'op-1', salawat_type_id: 1, kind: 'ADD', units: 3, source: 'TAP', group_id: null,
  accepted_at: 1000, effective_at: 900, occurred_local_date: '2027-01-31', attributed_local_date: '2027-01-31',
  attributed_month: '2027-01', late_attribution: 0, corrected_submission_id: null, reason_code: null,
};
export const CORRECTION = { ...ADD, op_id: 'op-2', kind: 'CORRECTION', units: -1, corrected_submission_id: 1 };
export const KEY = {
  account_id: 'acct-1', op_id: 'op-1', payload_hash: 'h', submission_id: 1, accepted_at: 1000,
  attributed_local_date: '2027-01-31', attributed_month: '2027-01', late_attribution: 0, expires_at: 2000,
};

export const CONFLICTS = ['', 'OR IGNORE', 'OR REPLACE', 'OR FAIL', 'OR ROLLBACK', 'OR ABORT'];
export const TABLES = ['ledger', 'operation_keys', 'account_counters', 'global_counter', 'month_totals', 'ledger_high_water'];

/** Every stored row, for before and after comparisons. Integers too large for a number come back as BigInt. */
export const dump = (db) => Object.fromEntries(TABLES.map((t) => {
  const all = db.prepare(`SELECT * FROM ${t}`);
  all.setReadBigInts(true);
  return [t, all.all().map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number.isSafeInteger(Number(v)) && typeof v === 'bigint' ? Number(v) : v])))];
}));
