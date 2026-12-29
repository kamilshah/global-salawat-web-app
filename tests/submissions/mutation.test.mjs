// Removes one protection of the route at a time, in a throwaway copy of the code, and checks that the named test
// fails. The shipped code has no switches and is never changed. Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db/lib', 'tests/submissions', 'tests/synthetic/lib'];

// Start of the test that must fail.
const REPLAY = 'a replay is answered before any check';
const CONFLICT = 'the same op with different details';
const TWO_OPS = 'two ops count once each';
const STORED = 'the ledger row and its key hold';
const ZONE = 'a zone change does not move';
const NOBODY = 'no principal or an unknown account';
const FAULT = 'a failure at any step';
const RACE = 'two connections interleaved';
const BUSY = 'storage that is busy';
const EXPIRY = 'after key expiry';
const CLOCK = 'the clock is read once';
const OTHERS = 'nothing an account sees';
const LOGS = 'logs hold only the outcome';
const E7 = 'E7: both age limits';
const TOTALS = 'totals give the lifetime';
const ENTRIES = 'entries are the own submissions';
const BAD_DATES = 'dates outside this month';
const LATE_REPEAT = 'a correction repeated after its key';
const EITHER = 'either refusal by the database';
const UNKNOWN = 'an unknown, foreign or correction id';
const INVALID = 'invalid corrections are refused';
const OTHER_USE = 'an op used for something else';
const START = 'it refuses to start when keys';
const FIELDS = 'fields are checked after the hash';
const HASH = 'the hash covers every field';

const LOOKUP = 'const known = replay(key, op.payloadHash, now);';
const THEN_SOURCE = '\n  need(SOURCES';
const NO_LIVE = '|| key.expires_at <= now';

// [test file, code to change, [[protection, text, replacement, start of the test that must fail, a second change if needed], ...]]
const GROUPS = [
  ['accept', 'src/submissions/handler.mjs', [
    ['same-hash replay', 'if (known) return known;', '', REPLAY],
    ['lookup before validation', LOOKUP, `validateSubmission(op, config);\n    ${LOOKUP}`, REPLAY],
    ['account checked before the body', 'const { id: accountId, zone } =', 'await parseSubmission(await readText(request.clone(), config.MAX_BODY_BYTES));\n    const { id: accountId, zone } =', NOBODY],
    ['loser of a race looks again', 'if (!refused) throw error;', 'throw error;', RACE],
    ['only a live duplicate is a race', 'if (!refused) throw error;', '', FAULT],
    ['no key after a race', "if (refused === 'LEDGER_LIVE_DUPLICATE') throw new SubmissionError('STORAGE_TRANSIENT');", '', BUSY],
    ['one clock reading', 'publicId, accountId, op.opId, units, source, groupId, now,', 'publicId, accountId, op.opId, units, source, groupId, clock(),', CLOCK],
    ['zone of the account', 'creationZone: zone', "creationZone: 'UTC'", 'the day is worked out in the zone'],
    ['zone history', 'history, config, isOpen });', 'history: [], config, isOpen });', ZONE],
    ['month rule', 'history, config, isOpen });', 'history, config });', STORED],
    ['ledger.id stays on the server', 'answer(201, { public_id: publicId,', "answer(201, { public_id: (await db.all('SELECT max(id) AS id FROM ledger'))[0].id,", OTHERS],
    ['startup check', 'const config = loadConfig(settings);', 'const config = settings;', 'the handler does not start'],
  ]],
  ['accept', 'src/submissions/accept.mjs', [
    ['payload conflict', "if (key.payload_hash !== payloadHash) throw new SubmissionError('OP_CONFLICT');", '', CONFLICT],
    ['expired key is not honoured', NO_LIVE, '', EXPIRY],
    ['a key ends exactly at its expiry', NO_LIVE, '|| key.expires_at < now', EXPIRY],
    ['expired key is deleted first', '  [DELETE_EXPIRED_KEY, accountId, op.opId, now],\n', '', EXPIRY],
    ['key lives for KEY_RETENTION', 'now + config.KEY_RETENTION, publicId', 'now + config.KEY_RETENTION - 1, publicId', STORED],
    ["only the account's own zone history", "FROM timezone_history WHERE account_id = ?', accountId", "FROM timezone_history', ...[]", ZONE],
    ['key saved with the row', '  [INSERT_KEY, op.payloadHash, now + config.KEY_RETENTION, publicId],\n', '', 'the same op twice'],
    ['key and row in one batch', '  insert,\n', '  insert,\n]).then(() => db.batch([\n', FAULT, ['publicId],\n]);', 'publicId],\n]));']],
    ['principal and account', "if (!account) throw new SubmissionError('UNAUTHENTICATED');\n  if (account.state !== 'ACTIVE')", "if (!accountId) throw new SubmissionError('UNAUTHENTICATED');\n  if (!account) return { id: accountId, zone: 'UTC' };\n  if (account.state !== 'ACTIVE')", NOBODY],
    ['busy storage is retryable', "error instanceof StorageBusyError ? 'STORAGE_TRANSIENT'", "error instanceof StorageBusyError ? 'INTERNAL'", BUSY],
    ['response is not cached', ", 'cache-control': 'private, no-store'", '', OTHERS],
    ['log text is fixed', "code === 'INTERNAL' && /^[A-Z_]+$/.test(error?.message)", "code === 'INTERNAL'", LOGS],
  ]],
  ['correct', 'src/submissions/correct.mjs', [
    ['retry is answered before the checks', 'if (known) return known;', '', 'a retry is answered before any check'],
    ['what is left is read first', `    const [original] = await db.all(FIND_ORIGINAL, op.originalId, accountId);\n    const key = await findKey(db, accountId, op.opId);\n    const earlier = await findEarlier(accountId, op);\n`, `    const key = await findKey(db, accountId, op.opId);\n    const earlier = await findEarlier(accountId, op);\n    const [original] = await db.all(FIND_ORIGINAL, op.originalId, accountId);\n`, 'the same correction is saved before any one'],
    ['late retry is answered from the row', 'if (repeated) return repeated;', '', LATE_REPEAT],
    ['late retry with another original', 'earlier.original_public_id !== op.originalId || ', '', LATE_REPEAT],
    ['late retry with other units', ' || earlier.units !== -op.body.units', '', LATE_REPEAT],
    ["earlier correction of the same account", 'WHERE c.account_id = ? AND c.op_id = ?', 'WHERE c.account_id IS NOT ? AND c.op_id = ?', LATE_REPEAT],
    ['only the own original', 'WHERE public_id = ? AND account_id = ?', "WHERE public_id = ? AND ? <> ''", UNKNOWN],
    ['a correction is not an original', "AND kind = 'ADD'", '', UNKNOWN],
    ['no original', "if (!original) throw new SubmissionError('NOT_FOUND');", '', UNKNOWN],
    ['month rule', "if (!isOpen(original.attributed_month)) throw new SubmissionError('MONTH_CLOSED');", '', 'a submission in a month that is not open'],
    ['month of the original', 'isOpen(original.attributed_month)', 'isOpen(new Date(now).toISOString().slice(0, 7))', 'the month that must be open'],
    ['group of the original', 'original.source, original.group_id,', 'original.source, null,', 'the correction carries the group'],
    ['earlier corrections count', '(SELECT coalesce(sum(units), 0) FROM ledger WHERE corrected_submission_id = original.id)', '0', 'two connections interleaved', ["refused === 'CORRECTION_TOO_LARGE' ? 'LIMIT_EXCEEDED' : ", '']],
    ['loser of a race looks again', "if (!refused || (refused === 'CORRECTION_ORIGINAL' && original.group_id === null)) throw error;", 'throw error;', RACE],
    ['a live duplicate is a race', 'LEDGER_LIVE_DUPLICATE|', '', EITHER],
    ['a repeat is a race', 'CORRECTION_REPEATED|', '', EITHER],
    ['a real fault is one', " || (refused === 'CORRECTION_ORIGINAL' && original.group_id === null)", '', 'busy storage, or a duplicate'],
    ['too much in a race', "refused === 'CORRECTION_TOO_LARGE' ? 'LIMIT_EXCEEDED' : ", '', RACE],
    ['late winner in a race', ' ?? repeat(await findEarlier(accountId, op), op)', '', RACE],
    ['one clock reading', 'original.group_id, now,', 'original.group_id, clock(),', 'the clock is read once'],
    ['ledger.id stays on the server', 'public_id: publicId, accepted_at: now }', 'public_id: original.id, accepted_at: now }', 'a correction takes its units off once'],
    ['startup check', 'const config = loadConfig(settings);', 'const config = settings;', 'the correction handler does not start'],
    ['units are taken off', 'op.opId, -units,', 'op.opId, -1,', 'a correction takes its units off once'],
  ]],
  ['read', 'src/submissions/read.mjs', [
    ['lifetime of the own account', 'account_counters WHERE account_id = ?', 'account_counters WHERE account_id <> ?', TOTALS],
    ['days of the own account', 'FROM ledger WHERE account_id = ? AND', "FROM ledger WHERE ? <> '' AND", TOTALS],
    ['days in the range asked for', 'BETWEEN ? AND ?', "BETWEEN min(?, '2') AND max(?, '3')", TOTALS],
    ['days in order', '\n  ORDER BY local_date', '\n  ORDER BY local_date DESC', TOTALS],
    ['a fully corrected day stays', 'GROUP BY attributed_local_date', 'GROUP BY attributed_local_date HAVING sum(units) <> 0', 'a day whose entries were all'],
    ['a date must exist', ' && new Date(ms).toISOString().startsWith(date)', '', 'a date that does not exist'],
    ['one statement for both', 'const rows = await db.all(TOTALS, accountId, accountId, from, to);', 'const rows = [...(await db.all(TOTALS, accountId, accountId, from, to)).slice(0, 1), ...(await db.all(TOTALS, accountId, accountId, from, to)).slice(1)];', 'a save between any two steps'],
    ['missing counter', "if (!lifetime) throw new Error('COUNTER_MISSING');", '', 'a missing counter is an error'],
    ['entries of the own account', "entry WHERE account_id = ? AND", "entry WHERE ? <> '' AND", ENTRIES],
    ['corrections are not entries', "AND kind = 'ADD' ", '', ENTRIES],
    ['entries of the day asked for', 'AND attributed_local_date = ? ORDER', "AND ? <> '' ORDER", ENTRIES],
    ['what is left of an entry', 'units + (SELECT coalesce(sum(units), 0) FROM ledger WHERE corrected_submission_id = entry.id)', 'units', ENTRIES],
    ['newest first', 'accepted_at DESC, id DESC', 'accepted_at, id DESC', ENTRIES],
    ['newest first at the same time', 'accepted_at DESC, id DESC', 'accepted_at DESC, id', ENTRIES],
    ['known parameters only', 'query.every(([name]) => names.includes(name)) && ', '', BAD_DATES],
    ['each parameter once', ' && new Set(query.map(([name]) => name)).size === query.length', '', BAD_DATES],
    ['date format', '/^\\d{4}-\\d{2}-\\d{2}$/.test(date)', 'true', BAD_DATES],
    ['this month only', ' && date.startsWith(month)', '', BAD_DATES],
    ['reversed range', 'need(from <= to);', '', BAD_DATES],
    ['a date is needed', 'need(date !== undefined);', '', BAD_DATES],
    ['month in the zone now', 'zoneIn(zone, history)(now)', 'zone', 'an earlier entry keeps its day'],
    ['zone of the account', 'zoneIn(zone, history)(now)', "'UTC'", 'a day follows the zone'],
  ]],
  ['correct', 'src/submissions/request.mjs', [
    ['whole units in range', 'Number.isInteger(body.units) && body.units >= 1 && body.units <= config.MAX_UNITS_PER_OP);\n  need(UUID', 'true);\n  need(UUID', INVALID],
    ['a real id', 'need(UUID.test(originalId));', '', INVALID],
    ['no unknown fields', 'need(Object.keys(body).every((name) => CORRECTION_FIELDS.includes(name)));', '', INVALID],
    ['hash covers the original', 'null, originalId, null]', 'null, null, null]', OTHER_USE],
    ['hash covers the units', "'CORRECTION', body.units,", "'CORRECTION',", OTHER_USE],
    ['id in either letter case', 'body.submission_id.toLowerCase()', 'body.submission_id', 'a correction takes its units off once'],
  ]],
  ['accept', 'src/db/local.mjs', [
    ['batch atomicity', "      sqlite.exec('BEGIN IMMEDIATE');\n", '', FAULT],
    ['rollback', "sqlite.exec('ROLLBACK')", "sqlite.exec('COMMIT')", FAULT],
    ['busy is recognised', "if ((error.errcode & 0xff) === BUSY) throw new StorageBusyError('storage is busy');", '', BUSY],
  ]],
  ['accept', 'migrations/0002_ledger_triggers.sql', [
    ['live duplicate refused by the database', 'AND expires_at > NEW.accepted_at', 'AND 0', RACE],
    ['counters move with the row', 'lifetime_units = lifetime_units + NEW.units,', '', 'the same op twice'],
    ['duplicate compares the op', 'WHERE account_id = NEW.account_id AND op_id = NEW.op_id AND', 'WHERE account_id = NEW.account_id AND', TWO_OPS],
  ]],
  ['accept', 'migrations/0003_opaque_submission_id.sql', [
    ['stored key compares the op', 'operation_keys WHERE account_id = NEW.account_id AND op_id = NEW.op_id', 'operation_keys WHERE account_id = NEW.account_id', TWO_OPS],
    ['stored key compares the account', 'operation_keys WHERE account_id = NEW.account_id AND op_id = NEW.op_id', 'operation_keys WHERE op_id = NEW.op_id', TWO_OPS],
  ]],
  ['accept', 'src/submissions/request.mjs', [
    ['one op in either letter case', 'opId: body.op_id.toLowerCase() }', 'opId: body.op_id }', 'an op id sent in capitals'],
  ]],
  ['correct', 'migrations/0004_correction_rules.sql', [
    ['database refuses too much', '+ NEW.units < 0', '+ NEW.units < -99', RACE],
    ['database refuses a repeat', "AND op_id = NEW.op_id AND kind = 'CORRECTION'", 'AND 0', EITHER],
  ]],
  ['time', 'src/submissions/time.mjs', [
    ['MAX_OP_AGE', 'if (age > config.MAX_OP_AGE)', 'if (age > config.MAX_OP_AGE + 1)', E7],
    ['MAX_OP_AGE is inclusive', 'if (age > config.MAX_OP_AGE)', 'if (age >= config.MAX_OP_AGE)', E7],
    ['CLOCK_SKEW', 'if (age < -config.CLOCK_SKEW)', 'if (age < -config.CLOCK_SKEW - 1)', E7],
    ['CLOCK_SKEW is inclusive', 'if (age < -config.CLOCK_SKEW)', 'if (age <= -config.CLOCK_SKEW)', E7],
    ['never in the future', 'Math.max(age, 0)', 'age', E7],
    ['device clock is not used', 'now - Math.max(age, 0)', 'claimedAt', 'E8: a device clock'],
    ['zone when the op was made', 'localDate(effectiveAt, zoneAt(effectiveAt))', 'localDate(effectiveAt, zoneAt(now))', 'E6: an op uses'],
    ['late rule', '!isOpen(occurredLocalDate.slice(0, 7))', 'false', 'E3, arithmetic only'],
  ]],
  ['config', 'src/submissions/config.mjs', [
    ['key outlives every retry', 'if (config.KEY_RETENTION < config.MAX_OP_AGE + config.CLOCK_SKEW + config.KEY_SLACK)', 'if (false)', START],
    ['no [TBD] value', 'if (value === TBD) throw', 'if (false) throw', 'it refuses to start while any value'],
  ]],
  ['request', 'src/submissions/request.mjs', [
    ['units above the maximum', ` && body.units <= config.MAX_UNITS_PER_OP);${THEN_SOURCE}`, `);${THEN_SOURCE}`, FIELDS],
    ['units below one', ` && body.units >= 1 && body.units <= config.MAX_UNITS_PER_OP);${THEN_SOURCE}`, ` && body.units <= config.MAX_UNITS_PER_OP);${THEN_SOURCE}`, FIELDS],
    ['whole units', `Number.isInteger(body.units) && body.units >= 1 && body.units <= config.MAX_UNITS_PER_OP);${THEN_SOURCE}`, `body.units >= 1 && body.units <= config.MAX_UNITS_PER_OP);${THEN_SOURCE}`, FIELDS],
    ['tapped or typed only', 'need(SOURCES.includes(body.source));', '', FIELDS],
    ['the group is passed on', 'groupId: body.group_id ?? null', 'groupId: null', FIELDS],
    ['no unknown fields', 'need(Object.keys(body).every((name) => FIELDS.includes(name)));', '', FIELDS],
    ['size limit', 'need(size <= maxBytes);', '', 'the body is read up to'],
    ['hash covers units', "'ADD', units, source", "'ADD', source", HASH],
    ['hash covers source', 'units, source, groupId', 'units, groupId', HASH],
    ['hash covers the time', 'groupId, claimedAt, null', 'groupId, null', HASH],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'accept-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  if (target) writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, TEST_MIGRATIONS_DIR, ...env } = process.env;
  const args = ['--no-warnings', '--test', '--test-reporter=tap', `tests/submissions/${file}.test.mjs`];
  return new Promise((resolve) => {
    execFile(process.execPath, args, { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the routes has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected, second]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      for (const [from, to] of [[text, replacement], ...(second ? [second] : [])]) {
        assert.equal(source.split(from).length, 2, `expected exactly one: ${from}`);
        source = source.replace(from, () => to);
      }
      return source;
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of ['accept', 'correct', 'read', 'time', 'config', 'request']) assert.deepEqual(await failingTests(t, file), []);
});
