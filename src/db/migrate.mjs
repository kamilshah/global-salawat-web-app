// Applies SQL migrations to a local SQLite database (node:sqlite). Not for Cloudflare D1, which has its own
// migration tool; files use the same NNNN_name.sql naming so they can be reused there.
//
// Each migration and its record commit together, so a failure leaves nothing behind. An applied migration is
// never edited, renamed or removed: the recorded name and hash must still match.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /^(\d{4})_[a-z0-9_]+\.sql$/;
const TRANSACTION = /^(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/i;
const TRIGGER = /^CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i;

const hash = (sql) => createHash('sha256').update(sql).digest('hex');

/** The migrations in a folder, in order. Files that don't end in .sql are ignored. */
export function readMigrations(dir) {
  const names = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
  checkNames(names);
  return names.map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));
}

/** Applies the migrations not yet applied and returns their names. Throws, changing nothing, if history differs. */
export function migrate(db, migrations) {
  if (typeof db.isTransaction !== 'boolean') throw new Error('Migrations need Node.js 22.16.0 or later');
  if (db.isTransaction) throw new Error('Migrations cannot run inside an open transaction');
  checkNames(migrations.map((m) => m.name));
  for (const { name, sql } of migrations) {
    if (sql.includes('\0')) throw new Error(`${name}: NUL characters are not allowed`);
    if (controlsTransaction(sql)) throw new Error(`${name}: transaction control is not allowed in a migration`);
  }

  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, sha256 TEXT NOT NULL) STRICT');
  const applied = db.prepare('SELECT name, sha256 FROM schema_migrations ORDER BY name').all();
  applied.forEach((row, i) => {
    if (migrations[i]?.name !== row.name) throw new Error(`${row.name}: applied migration is missing`);
    if (hash(migrations[i].sql) !== row.sha256) throw new Error(`${row.name}: applied migration has changed`);
  });

  const pending = migrations.slice(applied.length);
  for (const migration of pending) apply(db, migration);
  return pending.map((m) => m.name);
}

function apply(db, { name, sql }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(sql);
    if (!db.isTransaction) throw new Error('the migration ended its transaction, so it may be partly applied');
    db.prepare('INSERT INTO schema_migrations (name, sha256) VALUES (?, ?)').run(name, hash(sql));
    db.exec('COMMIT');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw new Error(`${name}: ${error.message}`, { cause: error });
  }
}

/** Names must be NNNN_name.sql, numbered 0001, 0002 and so on with no gap or repeat. */
function checkNames(names) {
  names.forEach((name, i) => {
    if (Number(NAME.exec(name)?.[1]) !== i + 1) {
      throw new Error(`${name}: expected a name like ${String(i + 1).padStart(4, '0')}_name.sql`);
    }
  });
}

/** True if a statement would start or end a transaction. The BEGIN and END of a trigger body are allowed. */
function controlsTransaction(sql) {
  const bare = sql.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
  let inTrigger = false;
  for (const statement of bare.split(';').map((s) => s.trim())) {
    if (inTrigger) inTrigger = !/^END$/i.test(statement);
    else if (TRIGGER.test(statement)) inTrigger = true;
    else if (TRANSACTION.test(statement)) return true;
  }
  return false;
}
