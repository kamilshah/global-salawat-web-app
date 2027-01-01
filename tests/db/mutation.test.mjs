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

// Private groups (0009): [text, replacement, start of the test that must fail].
const IN_USE = 'a group comes into use only';
const OWNED = 'a group in use is never';
const NO_PLACE = 'nobody is in a group twice';
const WHOLE = 'what is stored about a group';
const COUNTED = 'a count for a group is stored';
const LEAVES = 'when an account is deleted it leaves';
const CLOSED = 'once a group is being deleted';
const ANOTHER_OWNER = "NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = OLD.group_id AND role = 'OWNER' AND account_id <> OLD.account_id)";
const NAME = 'nobody is in a group without a name';
const GROUPS = [
  [' CHECK (length(display_name) BETWEEN 1 AND 40)', '', NAME],
  [' CHECK (display_name = trim(display_name))', '', NAME],
  ["SELECT RAISE(ABORT, 'NAME_MISSING') WHERE EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND display_name IS NULL);", '', NAME],
  ['UPDATE accounts SET display_name = NULL WHERE id = NEW.id;', '', NAME],
  ['WHEN NEW.display_name IS NULL AND EXISTS (SELECT 1 FROM group_members WHERE account_id = OLD.id)', 'WHEN 0', NAME],
  [' AND EXISTS (SELECT 1 FROM group_members WHERE account_id = OLD.id)', '', NAME],
  [' CHECK (length(name) BETWEEN 1 AND 40)', '', WHOLE],
  [' CHECK (name = trim(name))', '', WHOLE],
  [' CHECK (created_day IS date(created_day))', '', WHOLE],
  [" CHECK (state IN ('NEW', 'ACTIVE', 'DELETING'))", '', IN_USE],
  [" CHECK (deletion_month IS strftime('%Y-%m', deletion_month || '-01'))", '', CLOSED],
  ["\n  CHECK ((state = 'DELETING') = (deletion_month IS NOT NULL)),", '', CLOSED],
  [",\n  CHECK (entry_stored = 0 OR state = 'DELETING')", '', CLOSED],
  [' UNIQUE CHECK (length(ref) = 32)', ' UNIQUE', WHOLE],
  [" CHECK (role IN ('OWNER', 'MEMBER'))", '', WHOLE],
  [' CHECK (may_invite IN (0, 1))', '', WHOLE],
  [' CHECK (joined_day IS date(joined_day))', '', WHOLE],
  [' CHECK (length(token_hash) = 64)', '', WHOLE],
  ["SELECT RAISE(ABORT, 'GROUP_STARTS_NEW') WHERE NEW.state <> 'NEW';", '', IN_USE],
  ["SELECT RAISE(ABORT, 'GROUP_EXISTS') WHERE EXISTS (SELECT 1 FROM groups WHERE id = NEW.id);", '', NO_PLACE],
  ['INSERT INTO group_counters (group_id) VALUES (NEW.id);', 'SELECT 1;', IN_USE],
  ["SELECT RAISE(ABORT, 'GROUP_FIXED');", 'SELECT 1;', NO_PLACE],
  ["OLD.state = 'NEW' AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = OLD.id AND role = 'OWNER')", '0', IN_USE],
  ["WHERE group_id = OLD.id AND role = 'OWNER'", "WHERE role = 'OWNER'", IN_USE],
  ["(NEW.state = 'NEW' AND OLD.state <> 'NEW')", '0', CLOSED],
  ["NEW.state <> 'DELETING' OR ", '', CLOSED],
  ['NEW.deletion_month <> OLD.deletion_month OR ', '', CLOSED],
  [' OR NEW.entry_stored < OLD.entry_stored', '', CLOSED],
  ['DELETE FROM group_members WHERE group_id = NEW.id;', '', CLOSED],
  ['DELETE FROM group_members WHERE group_id = NEW.id;', 'DELETE FROM group_members;', CLOSED],
  ['DELETE FROM group_invitations WHERE group_id = NEW.id;', '', CLOSED],
  ['DELETE FROM group_invitations WHERE group_id = NEW.id;', 'DELETE FROM group_invitations;', CLOSED],
  ["SELECT RAISE(ABORT, 'ACCOUNT_DELETING') WHERE EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND state <> 'ACTIVE');", '', LEAVES],
  ["(state = 'ACTIVE' OR (state = 'NEW' AND NEW.role = 'OWNER'))", "state <> 'DELETING'", IN_USE],
  ["(state = 'ACTIVE' OR (state = 'NEW' AND NEW.role = 'OWNER'))", '1', CLOSED],
  ['(group_id = NEW.group_id AND account_id = NEW.account_id) OR ref = NEW.ref', 'ref = NEW.ref', NO_PLACE],
  ['(group_id = NEW.group_id AND account_id = NEW.account_id) OR ref = NEW.ref', 'group_id = NEW.group_id AND account_id = NEW.account_id', NO_PLACE],
  ["SELECT RAISE(ABORT, 'MEMBER_FIXED');", 'SELECT 1;', NO_PLACE],
  [`WHEN OLD.role = 'OWNER' AND EXISTS (SELECT 1 FROM groups WHERE id = OLD.group_id AND state = 'ACTIVE')\n  AND ${ANOTHER_OWNER}`, 'WHEN 0', OWNED],
  ["EXISTS (SELECT 1 FROM groups WHERE id = OLD.group_id AND state = 'ACTIVE')", '1', CLOSED],
  [`WHEN OLD.role = 'OWNER' AND NEW.role <> 'OWNER'\n  AND ${ANOTHER_OWNER}`, 'WHEN 0', OWNED],
  ["WHEN NOT EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id AND state = 'ACTIVE') BEGIN", 'WHEN 0 BEGIN', IN_USE],
  ['DELETE FROM group_members WHERE account_id = NEW.id;', 'SELECT 1;', LEAVES],
  ["NEW.kind = 'ADD' AND NOT EXISTS (", 'NOT EXISTS (', 'who has left counts no more'],
  ["group_members.group_id = NEW.group_id AND account_id = NEW.account_id AND state = 'ACTIVE'", "account_id = NEW.account_id AND state = 'ACTIVE'", COUNTED],
  ["group_members.group_id = NEW.group_id AND account_id = NEW.account_id AND state = 'ACTIVE'", "group_members.group_id = NEW.group_id AND state = 'ACTIVE'", COUNTED],
  ["account_id = NEW.account_id AND state = 'ACTIVE'", 'account_id = NEW.account_id', IN_USE],
  ['CREATE TRIGGER ledger_group_count AFTER INSERT', 'CREATE TRIGGER ledger_group_count BEFORE INSERT', 'a repeat of a stored count'],
  ["SELECT RAISE(ABORT, 'GROUP_COUNTER_MISSING') WHERE NOT EXISTS (SELECT 1 FROM group_counters WHERE group_id = NEW.group_id);", '', COUNTED],
  ["SELECT RAISE(ABORT, 'GROUP_COUNTER_MISSING') WHERE NOT EXISTS (SELECT 1 FROM group_counters WHERE group_id = OLD.group_id);", '', 'a row can’t leave a group'],
  ['total_units = total_units + NEW.units,', '', COUNTED],
  ['total_units = total_units + NEW.units', 'total_units = total_units + max(NEW.units, 0)', COUNTED],
  ["CASE WHEN NEW.kind = 'ADD' THEN max(coalesce(last_accepted_at, NEW.accepted_at), NEW.accepted_at) ELSE last_accepted_at END\n    WHERE group_id = NEW.group_id;", 'last_accepted_at\n    WHERE group_id = NEW.group_id;', COUNTED],
  ["ELSE last_accepted_at END\n    WHERE group_id = NEW.group_id;", 'ELSE last_accepted_at END;', COUNTED],
  ['folded_units = folded_units + OLD.units WHERE group_id = OLD.group_id', 'folded_units = folded_units', LEAVES],
  ['folded_units = folded_units + OLD.units WHERE group_id = OLD.group_id', 'folded_units = folded_units + OLD.units', LEAVES],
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

// Of 0010: how a group is deleted.
const OUT = 'a count leaves its group only';
const FIXED = 'nothing else in a stored row';
const GOES = 'a group goes only once';
const DELETE_GROUP = [
  ['NEW.group_id IS NOT NULL OR ', '', FIXED],
  ['WHERE id = OLD.group_id AND entry_stored = 1)', 'WHERE id = OLD.group_id)', OUT],
  ['WHERE id = OLD.group_id AND entry_stored = 1)', 'WHERE entry_stored = 1)', OUT],
  ...['id', 'public_id', 'account_id', 'op_id', 'salawat_type_id', 'kind', 'units', 'source', 'accepted_at', 'effective_at', 'occurred_local_date', 'attributed_local_date', 'attributed_month',
    'late_attribution', 'corrected_submission_id', 'reason_code'].map((c) => [`NEW.${c} IS NOT OLD.${c}`, '0', FIXED]),
  ["SELECT RAISE(ABORT, 'GROUP_COUNTER_MISSING')", 'SELECT 1', 'a count can’t leave a group'],
  ['folded_units = folded_units + OLD.units', 'folded_units = folded_units', 'each count that leaves'],
  ['folded_units + OLD.units WHERE group_id = OLD.group_id', 'folded_units + OLD.units', 'each count that leaves'],
  ['OLD.entry_stored = 0 OR ', '', 'a group without a count'],
  [' OR EXISTS (SELECT 1 FROM ledger WHERE group_id = OLD.id)', '', GOES],
  ['INSERT INTO deleted_group_markers (id, deletion_month) VALUES (OLD.id, OLD.deletion_month);', 'SELECT 1;', GOES],
  ["SELECT RAISE(ABORT, 'GROUP_DELETED');", 'SELECT 1;', GOES],
];

// Of 0011: what a group is for.
const ABOUT = [
  [' CHECK (length(about) BETWEEN 1 AND 500)', '', 'the database keeps'],
  ['UPDATE groups SET about = NULL WHERE id = NEW.id;', 'SELECT 1;', 'a deletion empties'],
  ["SELECT RAISE(ABORT, 'GROUP_NOT_ACTIVE');", 'SELECT 1;', 'a deletion empties'],
];

// Of 0012: public groups.
const PUBLIC = [
  [" CHECK (visibility IN ('PRIVATE', 'PUBLIC'))", '', 'a group is private unless'],
  ["SELECT RAISE(ABORT, 'GROUP_KIND_FIXED');", 'SELECT 1;', 'a group is private unless'],
  ...['group_invitations_private', 'group_invitations_stay_private', 'group_members_public', 'group_members_stay_public'].map((name) => [`CREATE TRIGGER ${name} `, null, 'a public group takes no link']),
];

// Of 0013: the daily limit of a public group.
const LIMITED = 'who is not an owner adds at most';
const DAILY = [
  ["WHEN NEW.kind = 'ADD' AND", 'WHEN', LIMITED],
  [" AND g.visibility = 'PUBLIC'", '', LIMITED],
  [' AND m.account_id = NEW.account_id', '', LIMITED],
  [" AND m.role <> 'OWNER'", '', LIMITED],
  ['WHERE group_id = NEW.group_id AND', 'WHERE', LIMITED],
  [' AND attributed_local_date = NEW.attributed_local_date', '', LIMITED],
  [' AND account_id = NEW.account_id) > 10000', ') > 10000', LIMITED],
  ['> 10000', '> 10001', LIMITED],
  ['> 10000', '>= 10000', LIMITED],
];

// Of 0014: who counts toward the next published total of a public group.
const TAKEN = 'who has stored a count is counted once';
const FIGURES = [
  [' CHECK (period >= 1)', '', TAKEN],
  [' CHECK (fresh >= 0)', '', TAKEN],
  [' CHECK (published_units >= 0)', '', TAKEN],
  ["INSERT INTO group_figures (group_id) SELECT id FROM groups WHERE visibility = 'PUBLIC' AND state <> 'DELETING';", '', 'a public group made before'],
  ["WHEN NEW.visibility = 'PUBLIC'", '', TAKEN],
  ["WHEN NEW.kind = 'ADD' AND", 'WHEN', TAKEN],
  ['AND t.account_id = NEW.account_id ', '', TAKEN],
  [' AND t.period >= group_figures.period', '', TAKEN],
  ['DO UPDATE SET period = excluded.period', 'DO NOTHING', TAKEN],
  ['DELETE FROM group_takes WHERE group_id = NEW.id;', 'SELECT 1;', TAKEN],
  ['DELETE FROM group_figures WHERE group_id = NEW.id;', 'SELECT 1;', TAKEN],
  ['DELETE FROM group_takes WHERE account_id = NEW.id;', 'SELECT 1;', TAKEN],
];

// Of 0015: who is blocked.
const KEPT_OUT = 'whoever is blocked can’t be put back';
const BLOCKING = [
  ["SELECT RAISE(ABORT, 'GROUP_BLOCKED');", 'SELECT 1;', KEPT_OUT],
  ['WHERE group_id = NEW.group_id AND account_id = NEW.account_id) BEGIN', 'WHERE account_id = NEW.account_id) BEGIN', KEPT_OUT],
  ['WHERE group_id = NEW.group_id AND account_id = NEW.account_id) BEGIN', 'WHERE group_id = NEW.group_id) BEGIN', KEPT_OUT],
  ['DELETE FROM group_blocks WHERE group_id = NEW.id;', 'SELECT 1;', KEPT_OUT],
  ['DELETE FROM group_blocks WHERE account_id = NEW.id;', 'SELECT 1;', KEPT_OUT],
];

// Of the reports: what one holds, and what goes with a deletion.
const HOLDS = 'a report holds only';
const SAYS = 'a report never says something else';
const TAKES = 'each deletion takes what is about it';
const REPORTING = [
  [' CHECK (length(id) = 32)', '', HOLDS],
  [' CHECK (day IS date(day))', '', HOLDS],
  [" CHECK (subject IN ('GROUP', 'MEMBER', 'SAFETY'))", '', HOLDS],
  [' CHECK (length(reason) BETWEEN 1 AND 20)', '', HOLDS],
  [" CHECK (reported_id IS NULL OR subject = 'MEMBER')", '', HOLDS],
  [' CHECK (length(words) BETWEEN 1 AND 500)', '', HOLDS],
  ...['id', 'day', 'subject', 'reason'].map((name) => [`NEW.${name} IS NOT OLD.${name}`, '0', SAYS]),
  ...['reporter_id', 'group_id', 'reported_id', 'words', 'group_name', 'group_about', 'reported_name'].map((name) => [`(NEW.${name} IS NOT NULL AND NEW.${name} IS NOT OLD.${name})`, '0', SAYS]),
  ['SET reporter_id = NULL, words = NULL WHERE', 'SET reporter_id = NULL WHERE', TAKES],
  ['SET reporter_id = NULL, words', 'SET words', TAKES],
  ['SET reported_id = NULL, reported_name = NULL, words = NULL', 'SET reported_id = NULL, reported_name = NULL', TAKES],
  ['SET reported_id = NULL, reported_name = NULL', 'SET reported_id = NULL', TAKES],
  ['SET reported_id = NULL, ', 'SET ', TAKES],
  ['WHERE reporter_id = NEW.id', '', TAKES],
  ['WHERE reported_id = NEW.id', '', TAKES],
  ['WHERE group_id = NEW.id', '', TAKES],
  ...['group_id', 'group_name', 'group_about'].map((name) => [`${name} = NULL, `, '', TAKES]),
  ['group_about = NULL, reported_name = NULL, words = NULL', 'group_about = NULL, words = NULL', TAKES],
  ['group_about = NULL, reported_name = NULL, words = NULL', 'group_about = NULL, reported_name = NULL', TAKES],
];

const [tables, triggers, opaque, corrections, , , , , groups, deleteGroup, about, publicGroups, dailyLimit, figures, blocks] = MIGRATIONS.map((m) => m.sql);
const REPORTS = MIGRATIONS.findIndex((m) => m.name.endsWith('_reports.sql'));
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
  ...GROUPS.map(([text, replacement, expected]) => [`groups ${text}`, './groups.test.mjs', 8, expected,
    () => cut(groups, text, replacement)]),
  ...DELETE_GROUP.map(([text, replacement, expected]) => [`delete a group ${text}`, './delete-group.test.mjs', 9, expected,
    () => cut(deleteGroup, text, replacement)]),
  ...ABOUT.map(([text, replacement, expected]) => [`what a group is for ${text}`, './about.test.mjs', 10, expected,
    () => cut(about, text, replacement)]),
  ...PUBLIC.map(([text, replacement, expected]) => [`public groups ${text}`, './public.test.mjs', 11, expected,
    () => (replacement === null ? change(publicGroups, text.trim(), '\nEND;', () => '') : cut(publicGroups, text, replacement))]),
  ...FIGURES.map(([text, replacement, expected]) => [`group totals ${text}`, './public.test.mjs', 13, expected,
    () => cut(figures, text, replacement)]),
  ...BLOCKING.map(([text, replacement, expected]) => [`blocking ${text}`, './public.test.mjs', 14, expected,
    () => cut(blocks, text, replacement)]),
  ...REPORTING.map(([text, replacement, expected]) => [`reports ${text}`, './reports.test.mjs', REPORTS, expected,
    () => cut(MIGRATIONS[REPORTS].sql, text, replacement)]),
  ...DAILY.map(([text, replacement, expected]) => [`daily limit ${text}`, './public.test.mjs', 12, expected,
    () => cut(dailyLimit, text, replacement)]),
];

test('each protection has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(mutants.map(([name, file, index, expected, mutate]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, index, mutate());
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  })));
});

test('the unchanged migrations pass every file, so a failure above means the removal was noticed', async (t) => {
  for (const file of ['./schema.test.mjs', './triggers.test.mjs', './opaque-id.test.mjs', './corrections.test.mjs', './groups.test.mjs', './delete-group.test.mjs', './about.test.mjs', './public.test.mjs', './reports.test.mjs']) assert.deepEqual(await failingTests(t, file, 0, tables), []);
});
