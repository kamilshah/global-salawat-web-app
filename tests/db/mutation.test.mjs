// Removes one database protection at a time, in a throwaway copy of the migrations, and checks that the named
// test fails. The shipped migrations are never changed. Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { MIGRATIONS } from './lib/database.mjs';

const REAL = 'CHECK (attributed_local_date IS date(attributed_local_date))';
const FLAG = 'CHECK (late_attribution IN (0, 1))';
const MONTH = 'CHECK (attributed_month = substr(attributed_local_date, 1, 7))';
const SCHEMA = 'the schema equals the column table';

// Tables and constraints: [table, text to remove, start of the test that must fail].
const CONSTRAINTS = [
  ['timezone_history', ' REFERENCES accounts (id)', SCHEMA],
  ['timezone_history', ',\n  PRIMARY KEY (account_id, effective_from)', SCHEMA],
  ['salawat_type', ' CHECK (id = 1)', 'only the platform Salawat type'],
  ['salawat_type', " CHECK (code = 'default')", 'only the platform Salawat type'],
  ['ledger', ' AUTOINCREMENT', 'ledger ids are not reused'],
  ['ledger', ' REFERENCES accounts (id)', 'only the platform Salawat type'],
  ['ledger', ' REFERENCES salawat_type (id)', 'only the platform Salawat type'],
  ['ledger', " CHECK (source IN ('TAP', 'MANUAL', 'MIXED'))", 'ledger: dates are real'],
  ['ledger', ' CHECK (occurred_local_date IS date(occurred_local_date))', 'ledger: dates are real'],
  ['ledger', ` ${REAL}`, 'ledger: dates are real'],
  ['ledger', ` ${FLAG}`, 'ledger: dates are real'],
  ['ledger', `,\n  ${MONTH}`, 'ledger: dates are real'],
  ['ledger', "\n  CHECK ((kind = 'ADD' AND units > 0) OR (kind = 'CORRECTION' AND units < 0)),", 'ledger: units must be whole'],
  ['ledger', "\n  CHECK ((kind = 'CORRECTION') = (corrected_submission_id IS NOT NULL)),", 'ledger: kind and reference'],
  ['ledger', "\n  CHECK (kind = 'CORRECTION' OR reason_code IS NULL),", 'ledger: kind and reference'],
  ['ledger', ' STRICT', 'ledger: units must be whole'],
  ['operation_keys', ' REFERENCES accounts (id)', 'operation_keys: expiry'],
  ['operation_keys', '\n  PRIMARY KEY (account_id, op_id),', 'operation_keys: a duplicate key'],
  ['operation_keys', ` ${REAL}`, 'operation_keys: expiry'],
  ['operation_keys', ` ${FLAG}`, 'operation_keys: expiry'],
  ['operation_keys', `\n  ${MONTH},`, 'operation_keys: expiry'],
  ['operation_keys', ',\n  CHECK (expires_at > accepted_at)', 'operation_keys: expiry'],
  ['account_counters', ' REFERENCES accounts (id)', SCHEMA],
  ['account_counters', ' CHECK (lifetime_units >= 0)', 'counters cannot go below zero'],
  ['global_counter', ' CHECK (id = 1)', 'the single Global'],
  ['global_counter', ' CHECK (corrected_units >= 0)', 'counters cannot go below zero'],
  ['global_counter', ',\n  CHECK (corrected_units <= gross_added_units)', 'counters cannot go below zero'],
  ...['accepted_units', 'accepted_rows', 'gross_units', 'corrected_units'].map((c) => ['month_totals', ` CHECK (${c} >= 0)`, 'counters cannot go below zero']),
  ['ledger_high_water', ' CHECK (id = 1)', 'the single Global'],
  ['ledger_high_water', ' CHECK (last_id >= 0)', 'counters cannot go below zero'],
];

// Triggers removed whole: [trigger, start of the test that must fail].
const TRIGGERS = [
  ['accounts_create_counters', 'an ADD and a CORRECTION'],
  ['salawat_type_no_update', 'the Salawat type'],
  ['salawat_type_no_delete', 'the Salawat type'],
  ['ledger_no_update', 'ledger rows cannot'],
  ['ledger_no_delete', 'ledger rows cannot'],
  ['ledger_no_live_duplicate', 'a live duplicate'],
  ['ledger_count', 'an ADD and a CORRECTION'],
];

// Parts of a trigger: [text, replacement, start of the test that must fail].
const RULES = [
  [' WHERE NOT EXISTS (SELECT 1 FROM account_counters WHERE account_id = NEW.id)', '', 'replacing an account row'],
  ['expires_at > NEW.accepted_at', 'expires_at >= NEW.accepted_at', 'a key whose expiry'],
  ['WHERE account_id = NEW.account_id AND op_id = NEW.op_id AND', 'WHERE op_id = NEW.op_id AND', 'the same op_id from another account'],
  ['WHERE account_id = NEW.account_id AND op_id = NEW.op_id AND', 'WHERE account_id = NEW.account_id AND', 'a different op from the same account'],
  ['NOT EXISTS (SELECT 1 FROM ledger_high_water)', '0', 'a missing counter row'],
  ['OR NOT EXISTS (SELECT 1 FROM global_counter)', '', 'a missing counter row'],
  ['OR NOT EXISTS (SELECT 1 FROM account_counters WHERE account_id = NEW.account_id)', '', 'a missing counter row'],
  ['NEW.id <= (SELECT last_id FROM ledger_high_water)', '0', 'an id at or below'],
  ['NEW.id <= (SELECT last_id FROM ledger_high_water)', '0', 'OR REPLACE cannot'],
  ['UPDATE ledger_high_water SET last_id = NEW.id;', '', 'an id at or below'],
  ['(SELECT lifetime_units FROM account_counters WHERE account_id = NEW.account_id) + NEW.units < 0', '0', 'a counter that would'],
  ['OR (SELECT accepted_units FROM month_totals WHERE attributed_month = NEW.attributed_month) + NEW.units < 0', '', 'a counter that would'],
  ['OR (SELECT gross_added_units - corrected_units FROM global_counter) + NEW.units < 0', '', 'a counter that would'],
  ["CASE WHEN NEW.kind = 'ADD' THEN max(coalesce(last_accepted_at, NEW.accepted_at), NEW.accepted_at) ELSE last_accepted_at END", 'NEW.accepted_at', 'last accepted time'],
];

// The opaque id (0003): [text, replacement, start of the test that must fail].
const NO_ID = 'a ledger row without a random';
const OWN_ROW = 'a key must point at its own';
const OPAQUE = [
  ['UNIQUE INDEX ledger_public_id_unique', 'INDEX ledger_public_id_unique', 'the opaque ids are unique'],
  ['UNIQUE INDEX operation_keys_public_id_unique', 'INDEX operation_keys_public_id_unique', 'the opaque ids are unique'],
  ['NEW.public_id IS NULL', '0', NO_ID],
  ["OR NEW.public_id NOT GLOB '????????-????-4???-[89ab]???-????????????'", '', NO_ID],
  ["OR replace(NEW.public_id, '-', '') GLOB '*[^0-9a-f]*'", '', NO_ID],
  ['EXISTS (SELECT 1 FROM ledger WHERE public_id = NEW.public_id)', '0', 'a reused opaque id'],
  ['EXISTS (SELECT 1 FROM operation_keys WHERE account_id = NEW.account_id AND op_id = NEW.op_id)', '0', 'a stored key cannot'],
  ['id = NEW.submission_id AND', '', OWN_ROW],
  ['account_id = NEW.account_id AND op_id = NEW.op_id\n', 'op_id = NEW.op_id\n', OWN_ROW],
  ['AND op_id = NEW.op_id\n', '\n', OWN_ROW],
  ['AND public_id = NEW.public_id AND', 'AND', OWN_ROW],
  ['AND accepted_at = NEW.accepted_at', '', OWN_ROW],
];

// The rules for corrections (0004): [text, replacement, start of the test that must fail].
const NO_ORIGINAL = 'a correction needs an original';
const KEEPS = 'a correction keeps the date';
const ONCE = 'the same correction is stored once';
const EITHER = 'another account may use the same op_id';
const TOO_MUCH = 'a correction of more than is left';
const LEFT = 'id = NEW.corrected_submission_id OR corrected_submission_id = NEW.corrected_submission_id';
const CORRECTIONS = [
  ['CREATE INDEX ledger_corrected ON ledger (corrected_submission_id) WHERE corrected_submission_id IS NOT NULL;', '', 'the sum of what is left'],
  ["EXISTS (SELECT 1 FROM ledger WHERE account_id = NEW.account_id AND op_id = NEW.op_id AND kind = 'CORRECTION')", '0', ONCE],
  ['WHERE account_id = NEW.account_id AND op_id = NEW.op_id AND kind', 'WHERE op_id = NEW.op_id AND kind', EITHER],
  ['AND op_id = NEW.op_id AND kind', 'AND kind', 'corrections take units off'],
  ["AND op_id = NEW.op_id AND kind = 'CORRECTION'", 'AND op_id = NEW.op_id', EITHER],
  ['id = NEW.corrected_submission_id AND kind', 'kind', NO_ORIGINAL],
  [" AND kind = 'ADD'", '', NO_ORIGINAL],
  ["'ADD' AND account_id = NEW.account_id", "'ADD'", NO_ORIGINAL],
  ['attributed_local_date = NEW.attributed_local_date AND', '', KEEPS],
  ['AND late_attribution = NEW.late_attribution', '', KEEPS],
  ['occurred_local_date = NEW.occurred_local_date AND', '', KEEPS],
  ['AND effective_at = NEW.effective_at', '', KEEPS],
  ['source = NEW.source AND', '', KEEPS],
  ['AND group_id IS NEW.group_id', '', KEEPS],
  [`(SELECT sum(units) FROM ledger WHERE ${LEFT}) + NEW.units < 0`, '0', TOO_MUCH],
  [LEFT, 'id = NEW.corrected_submission_id', TOO_MUCH],
  ['+ NEW.units < 0', '+ NEW.units <= 0', 'corrections take units off'],
];

function cut(text, from, replacement = '') {
  const parts = text.split(from);
  assert.equal(parts.length, 2, `expected exactly one: ${from}`);
  return parts.join(replacement);
}

/** Changes only the CREATE statement of one table or trigger. */
function change(sql, start, end, edit) {
  const from = sql.indexOf(start);
  assert.notEqual(from, -1, start);
  const to = sql.indexOf(end, from) + end.length;
  return sql.slice(0, from) + edit(sql.slice(from, to)) + sql.slice(to);
}

function failingTests(t, file, index, sql) {
  const dir = mkdtempSync(join(tmpdir(), 'mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  MIGRATIONS.forEach((m, i) => writeFileSync(join(dir, m.name), i === index ? sql : m.sql));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const args = ['--no-warnings', '--test', '--test-reporter=tap', fileURLToPath(new URL(file, import.meta.url))];
  return new Promise((resolve) => {
    execFile(process.execPath, args, { env: { ...env, TEST_MIGRATIONS_DIR: dir } }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

const [tables, triggers, opaque, corrections] = MIGRATIONS.map((m) => m.sql);
const mutants = [
  ...CONSTRAINTS.map(([table, text, expected]) => [`${table}: ${text.trim()}`, './schema.test.mjs', 0, expected,
    () => change(tables, `CREATE TABLE ${table} (`, ' STRICT;', (sql) => cut(sql, text))]),
  ['ledger: index on account and op', './schema.test.mjs', 0, 'ledger: op_id is not unique',
    () => cut(tables, 'CREATE INDEX ledger_account_op ON ledger (account_id, op_id);')],
  ...TRIGGERS.map(([name, expected]) => [`trigger ${name}`, './triggers.test.mjs', 1, expected,
    () => change(triggers, `CREATE TRIGGER ${name} `, '\nEND;', () => '')]),
  ...RULES.map(([text, replacement, expected]) => [`rule ${text}`, './triggers.test.mjs', 1, expected,
    () => cut(triggers, text, replacement)]),
  ...OPAQUE.map(([text, replacement, expected]) => [`opaque id ${text}`, './opaque-id.test.mjs', 2, expected,
    () => cut(opaque, text, replacement)]),
  ...CORRECTIONS.map(([text, replacement, expected]) => [`correction ${text}`, './corrections.test.mjs', 3, expected,
    () => cut(corrections, text, replacement)]),
];

test('each protection has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(mutants.map(([name, file, index, expected, mutate]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, index, mutate());
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  })));
});

test('the unchanged migrations pass every file, so a failure above means the removal was noticed', async (t) => {
  for (const file of ['./schema.test.mjs', './triggers.test.mjs', './opaque-id.test.mjs', './corrections.test.mjs']) assert.deepEqual(await failingTests(t, file, 0, tables), []);
});
