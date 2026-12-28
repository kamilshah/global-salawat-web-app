// The adapter for Cloudflare D1 (#129) with a made-up binding: which statements it sends, and what it makes of D1's errors.
// The same adapter against D1's own engine: `npm run test:d1`. Error texts: Cloudflare's list, read 28 Dec 2026,
// https://developers.cloudflare.com/d1/observability/debug-d1/
import assert from 'node:assert/strict';
import test from 'node:test';
import { d1Database } from '../../src/db/d1.mjs';
import { StorageBusyError } from '../../src/db/local.mjs';

/** A binding that notes what it is asked, and fails with `message` if there is one. */
function binding({ message, rows = [] } = {}) {
  const asked = [];
  const end = async (answer) => { if (message) throw new Error(message); return answer; };
  const prepare = (sql) => ({ sql, values: [], bind(...values) { return { ...this, values }; }, all() { asked.push([this.sql, ...this.values]); return end({ results: rows, success: true }); } });
  return { asked, prepare, batch: (list) => { asked.push(list.map((s) => [s.sql, ...s.values])); return end(list.map(() => ({ results: [], success: true }))); } };
}
const failsWith = async (message) => {
  const db = d1Database(binding({ message }));
  const [one, many] = await Promise.all([db.all('SELECT 1'), db.batch([['SELECT 1']])].map((p) => p.then(() => assert.fail('no error'), (e) => e)));
  assert.deepEqual([one.message, one.constructor], [many.message, many.constructor]);
  return one;
};

test('a question gives its rows, and a batch goes as one', async () => {
  const d1 = binding({ rows: [{ n: 1 }] });
  const db = d1Database(d1);
  assert.deepEqual(await db.all('SELECT ? AS n', 1), [{ n: 1 }]);
  assert.equal(await db.batch([['INSERT A VALUES (?, ?)', 1, 'b'], ['DELETE B']]), undefined);
  assert.deepEqual(d1.asked, [['SELECT ? AS n', 1], [['INSERT A VALUES (?, ?)', 1, 'b'], ['DELETE B']]]);
});

test('an error of the database has the same text as on local SQLite', async () => {
  for (const [raw, plain] of [
    ['D1_ERROR: ACCOUNT_DELETING: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER)', 'ACCOUNT_DELETING'],
    ['D1_ERROR: ACCOUNT_DELETING: SQLITE_CONSTRAINT', 'ACCOUNT_DELETING'],
    ['D1_ERROR: UNIQUE constraint failed: sign_in_identities.sub: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_PRIMARYKEY)', 'UNIQUE constraint failed: sign_in_identities.sub'],
    ['D1_ERROR: no such table: ledger: SQLITE_ERROR', 'no such table: ledger'],
    ['D1_ERROR: something new', 'something new'],
    ['Something else: SQLITE_', 'Something else: SQLITE_'],
  ]) {
    const error = await failsWith(raw);
    assert.equal(error.message, plain);
    assert.equal(error.cause.message, raw);
    assert.ok(!(error instanceof StorageBusyError), raw);
  }
});

test('a passing fault, and a limit that is used up, are told as "busy"', async () => {
  for (const text of [
    "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue. See https://developers.cloudflare.com/d1/platform/limits/ for more details.",
    "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue. See https://developers.cloudflare.com/d1/platform/limits/ for more details.",
    "Your account has exceeded D1's maximum account storage limit, please contact Cloudflare to raise your limit",
    'Exceeded maximum DB size.',
    'D1 DB reset because its code was updated.',
    'Internal error while starting up D1 DB storage caused object to be reset.',
    'Network connection lost.',
    'Replica disconnected from primary.',
    'Internal error in D1 DB storage caused object to be reset.',
    'Cannot resolve D1 DB due to transient issue on remote node.',
    "Can't read from request stream because client disconnected.",
    'D1 DB storage operation exceeded timeout which caused object to be reset.',
    'D1 DB is overloaded. Requests queued for too long.',
    'D1 DB is overloaded. Too many requests queued.',
    'D1 DB is overloaded. Too many resources consumed within a 10 second window',
    "D1 DB's isolate exceeded its memory limit and was reset.",
    'D1 DB exceeded its CPU time limit and was reset.',
    'database is locked: SQLITE_BUSY',
    'database is locked: SQLITE_BUSY (extended: SQLITE_BUSY_SNAPSHOT)',
  ]) for (const raw of [text, `D1_ERROR: ${text}`]) assert.ok(await failsWith(raw) instanceof StorageBusyError, raw);
});

test('an error that only quotes such a text is no passing fault', async () => {
  for (const raw of ['D1_ERROR: Network connection lost. is no table: SQLITE_ERROR', 'D1_ERROR: no such column: Network connection lost.']) {
    assert.ok(!(await failsWith(raw) instanceof StorageBusyError), raw);
  }
});
