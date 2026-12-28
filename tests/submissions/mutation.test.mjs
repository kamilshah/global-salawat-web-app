// Removes one protection of the accept path at a time, in a throwaway copy of the code, and checks that the named test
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
const START = 'it refuses to start when keys';
const FIELDS = 'fields are checked after the hash';
const HASH = 'the hash covers every field';

const LOOKUP = 'const known = replay(key, op.payloadHash, now);';
const NO_LIVE = '|| key.expires_at <= now';

// [test file, code to change, [[protection, text, replacement, start of the test that must fail], ...]]
const GROUPS = [
  ['accept', 'src/submissions/handler.mjs', [
    ['same-hash replay', 'if (known) return known;', '', REPLAY],
    ['payload conflict', "if (key.payload_hash !== payloadHash) throw new SubmissionError('OP_CONFLICT');", '', CONFLICT],
    ['lookup before validation', LOOKUP, `validateSubmission(op, config);\n    ${LOOKUP}`, REPLAY],
    ['expired key is not honoured', NO_LIVE, '', EXPIRY],
    ['a key ends exactly at its expiry', NO_LIVE, '|| key.expires_at < now', EXPIRY],
    ['expired key is deleted first', '        [DELETE_EXPIRED_KEY, accountId, op.opId, now],\n', '', EXPIRY],
    ['key lives for KEY_RETENTION', 'now + config.KEY_RETENTION, publicId', 'now + config.KEY_RETENTION - 1, publicId', STORED],
    ['key saved with the row', '        [INSERT_KEY, op.payloadHash, now + config.KEY_RETENTION, publicId],\n', '', 'the same op twice'],
    ['key and row in one batch', '        [INSERT_KEY,', '      ]);\n      await db.batch([\n        [INSERT_KEY,', FAULT],
    ['principal and account', "if (!account) throw new SubmissionError('UNAUTHENTICATED');", "if (!accountId) throw new SubmissionError('UNAUTHENTICATED');", NOBODY],
    ['account checked before the body', 'const [account] =', 'await parseSubmission(await readText(request.clone(), config.MAX_BODY_BYTES));\n    const [account] =', NOBODY],
    ['loser of a race looks again', "if (!error.message.includes('LEDGER_LIVE_DUPLICATE')) throw error;", 'throw error;', RACE],
    ['only a live duplicate is a race', "if (!error.message.includes('LEDGER_LIVE_DUPLICATE')) throw error;", '', FAULT],
    ['no key after a race', "if (!answer) throw new SubmissionError('STORAGE_TRANSIENT');", '', BUSY],
    ['busy storage is retryable', "error instanceof StorageBusyError ? 'STORAGE_TRANSIENT' : 'INTERNAL'", "'INTERNAL'", BUSY],
    ['one clock reading', 'publicId, accountId, op.opId, units, source, now,', 'publicId, accountId, op.opId, units, source, clock(),', CLOCK],
    ['zone of the account', 'creationZone: account.zone', "creationZone: 'UTC'", 'the day is worked out in the zone'],
    ['zone history', 'history, config, isOpen });', 'history: [], config, isOpen });', ZONE],
    ["only the account's own zone history", "FROM timezone_history WHERE account_id = ?', accountId", "FROM timezone_history', ...[]", ZONE],
    ['month rule', 'history, config, isOpen });', 'history, config });', STORED],
    ['ledger.id stays on the server', "return { status: 201, outcome: 'ACCEPTED', body: describe(publicId,", "return { status: 201, outcome: 'ACCEPTED', body: describe((await db.all('SELECT max(id) AS id FROM ledger'))[0].id,", OTHERS],
    ['response is not cached', ", 'cache-control': 'no-store'", '', OTHERS],
    ['log text is fixed', "code === 'INTERNAL' && /^[A-Z_]+$/.test(error?.message)", "code === 'INTERNAL'", LOGS],
    ['startup check', 'const config = loadConfig(settings);', 'const config = settings;', 'the handler does not start'],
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
    ['one op in either letter case', 'return { opId: opId.toLowerCase(),', 'return { opId,', 'an op id sent in capitals'],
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
    ['units above the maximum', ' && body.units <= config.MAX_UNITS_PER_OP', '', FIELDS],
    ['units below one', ' && body.units >= 1', '', FIELDS],
    ['whole units', 'Number.isInteger(body.units)', 'true', FIELDS],
    ['tapped or typed only', 'need(SOURCES.includes(body.source));', '', FIELDS],
    ['no group yet', 'need((body.group_id ?? null) === null);', '', FIELDS],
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

test('each protection of the accept path has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of ['accept', 'time', 'config', 'request']) assert.deepEqual(await failingTests(t, file), []);
});
