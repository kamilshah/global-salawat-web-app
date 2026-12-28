// Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { migrate, readMigrations } from '../../src/db/migrate.mjs';

const A = { name: '0001_a.sql', sql: 'CREATE TABLE a (n INTEGER) STRICT; INSERT INTO a VALUES (1);' };
const B = { name: '0002_b.sql', sql: 'ALTER TABLE a ADD COLUMN m INTEGER; INSERT INTO a VALUES (2, 2);' };

const open = () => new DatabaseSync(':memory:');
const count = (db, table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
const tables = (db) => db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all().map((r) => r.name);

function folder(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'migrations-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql);
  return dir;
}

test('applies migrations in order and reports what it applied', () => {
  const db = open();
  assert.deepEqual(migrate(db, [A, B]), ['0001_a.sql', '0002_b.sql']);
  assert.equal(count(db, 'a'), 2);
});

test('a second run is a no-op', () => {
  const db = open();
  migrate(db, [A, B]);
  assert.deepEqual(migrate(db, [A, B]), []);
  assert.equal(count(db, 'a'), 2);
});

test('a later run applies only the new migration', () => {
  const db = open();
  migrate(db, [A]);
  assert.deepEqual(migrate(db, [A, B]), ['0002_b.sql']);
  assert.equal(count(db, 'a'), 2);
});

test('a migration that fails part-way leaves nothing behind and can be retried', () => {
  const db = open();
  const broken = { name: B.name, sql: 'CREATE TABLE b (n INTEGER); INSERT INTO a VALUES (9); INSERT INTO missing VALUES (1);' };
  assert.throws(() => migrate(db, [A, broken]), /0002_b\.sql.*missing/s);
  assert.deepEqual(tables(db), ['a', 'schema_migrations']);
  assert.equal(count(db, 'a'), 1);
  assert.equal(db.isTransaction, false);
  assert.deepEqual(migrate(db, [A, B]), ['0002_b.sql']);
});

test('a migration that breaks a foreign key is rolled back', () => {
  const db = open();
  const orphan = {
    name: '0001_fk.sql',
    sql: `PRAGMA defer_foreign_keys = ON; CREATE TABLE p (id INTEGER PRIMARY KEY);
      CREATE TABLE c (p INTEGER REFERENCES p (id)); INSERT INTO c VALUES (7);`,
  };
  assert.throws(() => migrate(db, [orphan]), /0001_fk\.sql.*FOREIGN KEY/s);
  assert.deepEqual(tables(db), ['schema_migrations']);
  assert.equal(db.isTransaction, false);
});

test('refuses to run when an applied migration was edited, and changes nothing', () => {
  const db = open();
  migrate(db, [A]);
  assert.throws(() => migrate(db, [{ ...A, sql: `${A.sql} ` }, B]), /0001_a\.sql.*changed/);
  assert.equal(count(db, 'a'), 1);
});

test('refuses to run when an applied migration is missing or was renamed', () => {
  const db = open();
  migrate(db, [A, B]);
  assert.throws(() => migrate(db, [A]), /0002_b\.sql.*missing/);
  assert.throws(() => migrate(db, [A, { ...B, name: '0002_c.sql' }]), /0002_b\.sql.*missing/);
});

test('refuses transaction control inside a migration before applying anything', () => {
  for (const line of ['COMMIT;', 'rollback;', 'BEGIN;', 'BEGIN IMMEDIATE;', 'SAVEPOINT s;', 'RELEASE s;', 'END;', 'END TRANSACTION;',
    '/* note */ COMMIT;', '-- note\nCOMMIT;', 'SELECT 1 AS [x\'y]; COMMIT; SELECT 1 AS [x\'y];', 'SELECT 1 AS `x\'y`; COMMIT; SELECT 1 AS `x\'y`;']) {
    const db = open();
    assert.throws(() => migrate(db, [{ name: '0001_x.sql', sql: `CREATE TABLE x (n INTEGER); ${line} CREATE TABLE y (n INTEGER);` }]), /0001_x\.sql.*transaction/, line);
    assert.deepEqual(tables(db), [], line);
  }
});

test('refuses a NUL character, which would hide the SQL after it', () => {
  const db = open();
  assert.throws(() => migrate(db, [{ name: '0001_x.sql', sql: 'CREATE TABLE x (n INTEGER);\0 CREATE TABLE y (n INTEGER);' }]), /0001_x\.sql.*NUL/);
  assert.deepEqual(tables(db), []);
});

test('refuses to run where the database cannot report an open transaction (Node before 22.16.0)', () => {
  assert.throws(() => migrate({ exec: () => assert.fail('must not touch the database') }, [A]), /22\.16\.0/);
});

test('reports a migration that ended its own transaction instead of recording it', () => {
  const db = open();
  // Stands in for any wording the transaction check does not recognise.
  const leaky = { get isTransaction() { return db.isTransaction; }, prepare: (sql) => db.prepare(sql),
    exec: (sql) => db.exec(sql === A.sql ? `${sql} COMMIT;` : sql) };
  assert.throws(() => migrate(leaky, [A]), /0001_a\.sql.*ended its transaction/);
  assert.equal(count(db, 'schema_migrations'), 0);
});

test('allows trigger bodies and text that only look like transaction control', () => {
  const db = open();
  const sql = `CREATE TABLE a (n INTEGER, s TEXT); -- then COMMIT; later
    /* BEGIN; */ INSERT INTO a VALUES (1, 'x; COMMIT; y');
    CREATE TRIGGER a_add AFTER INSERT ON a WHEN NEW.n = 1 BEGIN
      INSERT INTO a VALUES (CASE WHEN NEW.n = 1 THEN 2 ELSE 3 END, 'copy');
    END;
    INSERT INTO a VALUES (1, 'z');`;
  migrate(db, [{ name: '0001_t.sql', sql }]);
  assert.equal(count(db, 'a'), 3);
});

test('refuses to run inside a caller transaction', () => {
  const db = open();
  db.exec('BEGIN');
  assert.throws(() => migrate(db, [A]), /open transaction/);
});

test('reads .sql files in number order and ignores other files', (t) => {
  const dir = folder(t, { '0002_b.sql': B.sql, '0001_a.sql': A.sql, 'README.md': 'notes' });
  assert.deepEqual(readMigrations(dir), [A, B]);
});

test('refuses badly named, duplicate or skipped migration numbers', (t) => {
  assert.throws(() => readMigrations(folder(t, { '1_a.sql': '' })), /1_a\.sql/);
  assert.throws(() => readMigrations(folder(t, { '0001_a.sql': '', '0001_b.sql': '' })), /0001_b\.sql/);
  assert.throws(() => readMigrations(folder(t, { '0001_a.sql': '', '0003_c.sql': '' })), /0003_c\.sql/);
  assert.throws(() => migrate(open(), [B]), /0002_b\.sql/);
});
