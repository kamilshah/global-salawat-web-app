// Removes one protection of sign-in at a time, in a throwaway copy, and checks that the named test fails.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db/lib', 'tests/submissions/lib/config.mjs', 'tests/signin'];

// Start of the test that must fail.
const KEPT = 'only what the plan names is kept';
const NEW = 'a new person signs in';
const ASKED = 'Google is asked for no more';
const LEFT = 'somebody who leaves at the 18+ screen';
const CONTINUE = 'Continue is refused without the tick';
const TWICE = 'two presses of Continue at once';
const BETWEEN = 'an account made between';
const YOUNG = 'I am under 18';
const RENEWED = 'a session is renewed';
const LONGER = 'a session made when they lasted 400 days';
const OVER = 'a sign-in never takes over';
const OLD_TAB = 'an old tab of one person';
const OUT = 'signing out ends this session';
const EVERYWHERE = 'signing out on all devices';
const OTHERS = 'a change is taken only from';
const FIXED = 'Google’s addresses are fixed';

const MISLEADS = 'what is no name';
const LIMITED = 'whatever changes something is counted';
// [test file, code to change, [[protection, text, replacement, start of the test that must fail], ...]]
const GROUPS = [
  ['signin', 'src/signin/handler.mjs', [
    ['late', "if (!(Number(until) > now)) throw new NotSignedIn('late');", '', 'nobody is signed in: too late, with'],
    ['a way back works once', "nameOf(hash)}`, [dropCookie('sign-in'), ", "nameOf(hash)}`, [", 'nobody is signed in: the same way back'],
    ['the old session ends, known person', 'await db.batch([endOld, [\'INSERT INTO sessions', 'await db.batch([[\'INSERT INTO sessions', OVER],
    ['the old session ends, new person', 'await db.batch([endOld, [\'INSERT INTO started', 'await db.batch([[\'INSERT INTO started', OVER],
    ['the tick', 'body.adult === true && ', '', CONTINUE],
    ['the second tick', 'body.consent === true && ', '', CONTINUE],
    ['a known zone', "ZONE.test(zone) ? new", 'zone ? new', CONTINUE],
    ['nothing else in the body', ' && Object.keys(body).length === 5', '', CONTINUE],
    ['ended sign-ups are refused', "const from = 'FROM started_sign_ups WHERE token_hash = ? AND ends_at > ?'", "const from = 'FROM started_sign_ups WHERE token_hash = ? AND ends_at + 1e12 > ?'", LEFT],
    ['ended sign-ups are removed', ", ['DELETE FROM started_sign_ups WHERE ends_at <= ?', now]", '', LEFT],
    ['ended sessions are removed', "['DELETE FROM sessions WHERE ends_day <= ? OR renewed_day <= ?', utcDay(now), unusedSince(now)], ", '', RENEWED],
    ['sessions not used for too long are removed', 'WHERE ends_day <= ? OR renewed_day <= ?\', utcDay(now), unusedSince(now)]', 'WHERE ends_day <= ?\', utcDay(now)]', LONGER],
    ['removed at a way back too', "if (!google) throw new NotSignedIn('unavailable');\n    const now = clock();\n    await db.batch(removeEnded(now));\n    const [state", "if (!google) throw new NotSignedIn('unavailable');\n    const now = clock();\n    const [state", LEFT],
    ['used up by Continue', "accountId, ...daysFrom(now), started, now],\n        endStarted,", 'accountId, ...daysFrom(now), started, now],', NEW],
    ['of every device', "sub IN (SELECT sub FROM started_sign_ups WHERE token_hash = ? AND ends_at > ?)', started", "token_hash = ? AND ends_at > ?', started", TWICE],
    ['one account for one person', "if (!error.message.includes('sign_in_identities.sub')) throw error;", 'throw error;', BETWEEN],
    ['only that fault is a second device', "if (!error.message.includes('sign_in_identities.sub')) throw error;", '', 'a failure at any step'],
    ['Continue that did nothing', "need(made, 'SIGN_UP_ENDED');", '', TWICE],
    ['under 18 on every device', "sub IN (SELECT sub FROM started_sign_ups WHERE substr(token_hash, 1, 16) = ?)', name", "substr(token_hash, 1, 16) = ?', name", YOUNG],
    ['ended sessions are refused', 'AND s.ends_day > ? AND s.renewed_day > ?`, hash, utcDay(now), unusedSince(now)', '`, hash', RENEWED],
    ['sessions not used for too long are refused', 'AND s.renewed_day > ?`, hash, utcDay(now), unusedSince(now)', '`, hash, utcDay(now)', LONGER],
    ['Continue only for its own person', "need(body.for === nameOf(started), 'SIGN_UP_ENDED');", '', 'an 18+ screen left open'],
    ['the app can know its own account', 'await accountOf(nameOf(started)), name', 'newId(), name', 'the app can tell the account'],
    ['the cookie of the next person stays', "cookies: own ? [dropCookie('sign-up')] : []", "cookies: [dropCookie('sign-up')]", 'an 18+ screen left open'],
    ['once a day', 'const renew = session.renewed_day < today;', 'const renew = true;', RENEWED],
    ['renewed at all', 'const renew = session.renewed_day < today;', 'const renew = false;', RENEWED],
    ['only the hash is kept', "'INSERT INTO started_sign_ups (token_hash, sub, ends_at) VALUES (?, ?, ?)', hash", "'INSERT INTO started_sign_ups (token_hash, sub, ends_at) VALUES (?, ?, ?)', token.padEnd(64)", KEPT],
    ['the id stays on the server', 'account: session.ref', 'account: session.id', NEW],
    ['signing out names the account', "need(session === null || names(request, session), 'UNAUTHENTICATED');", '', OLD_TAB],
    ['the server ends it', "if (session) await db.batch([['DELETE FROM sessions WHERE token_hash = ?', session.hash]]);", '', OUT],
    ['on every device', "'DELETE FROM sessions WHERE account_id = ?', session.id", "'DELETE FROM sessions WHERE token_hash = ?', session.hash", EVERYWHERE],
    ['not said to be done', "await namedSession(request) ?? await refuseSignedOut(request);\n    await db.batch([['DELETE FROM sessions WHERE account", "await namedSession(request);\n    if (session) await db.batch([['DELETE FROM sessions WHERE account", EVERYWHERE],
    ['no private detail in the log', "'INTERNAL';\n      return [", 'error.message;\n      return [', 'a fault of the database'],
    ['a sign-in that is not set up', "const comeBack = visit('sign-in-return', async (request) => {\n    if (!google) throw new NotSignedIn('unavailable');", "const comeBack = visit('sign-in-return', async (request) => {", 'without a Google'],
    ['every setting', "if (!right) throw new Error(`${name} is [TBD]`);", '', 'it does not start until'],
  ]],
  ['signin', 'src/signin/from-the-app.mjs', [
    ['the Origin header', "request.headers.get('origin') === origin && ", '', OTHERS],
    ['JSON only', " && /^application\\/json *(;|$)/i.test(request.headers.get('content-type') ?? '')", '', OTHERS],
  ]],
  ['account', 'src/signin/handler.mjs', [
    ['counting names the account', 'session && names(request, session) ?', 'session ?', 'a request that names another account'],
    ['not in the address', "request.headers.get('x-account') === session.ref", "[request.headers.get('x-account'), new URL(request.url).searchParams.get('account')].includes(session.ref)", 'there are these thirty-eight routes'],
  ]],
  ['account', 'src/routes.mjs', [
    ['counts only from the app', "change('submission', createSubmissionHandler({ ...services, principal: changer, isClosed: groups.isClosed, consented }))", 'createSubmissionHandler({ ...services, principal: changer, isClosed: groups.isClosed, consented })', 'counts and corrections too'],
    ['corrections only from the app', "change('correction', createCorrectionHandler({ ...services, principal: changer }))", 'createCorrectionHandler({ ...services, principal: changer })', 'counts and corrections too'],
  ]],
  ['display-name', 'src/signin/handler.mjs', [
    ['a name at sign-up', '&& zone && name &&', '&& zone &&', 'signing up needs a name'],
    ['kept as it was meant', 'const name = cleanName(body.name);\n    need(body.adult', 'const { name } = body;\n    need(body.adult', 'signing up needs a name'],
    ['the app is told it', ', name: session.display_name, consented', ', consented', 'signing up needs a name'],
    ['no name while it is deleted', "SET display_name = ? WHERE id = ? AND state = 'ACTIVE'", 'SET display_name = ? WHERE id = ?', 'a name that arrives as the deletion starts'],
    ['told that it is deleted', "    need((await db.all(\"SELECT 1 FROM accounts WHERE id = ? AND state = 'ACTIVE'\", id)).length, 'ACCOUNT_DELETING');\n", '', 'a name that arrives as the deletion starts'],
    ['a new name is one', 'need(name && Object.keys(body).length === 1);', '', 'a person can change'],
    ['only their own', "WHERE id = ? AND state = 'ACTIVE'\", name, id]", "WHERE id = id OR id = ?\", name, id]", 'a person can change'],
    ['the limit on a new name', "need(await limits.account(id), 'TOO_MANY');\n    await needNotSuspended(id);\n    const body", 'const body', 'changing a name is counted'],
  ]],
  ['display-name', 'src/signin/display-name.mjs', [
    ['nothing unseen', "UNSEEN.test(seen.replace(JOINERS, '')) || ", '', MISLEADS],
    ['joiners only inside a word', ' || JOINER_OUT_OF_PLACE.test(given)', '', MISLEADS],
    ['joiners where they are needed', "seen.replace(JOINERS, '')", 'seen', 'a name is one line'],
    ['one way of writing', ".normalize('NFC')", '', 'a name is one line'],
    ['one space', ".replace(/\\p{Zs}+/gu, ' ')", '', 'a name is one line'],
    ['something to see', 'SOMETHING_SEEN.test(name) && ', '', MISLEADS],
    ['not too long', '[...name].length <= LONGEST_NAME && ', '', MISLEADS],
    ['letters, not halves', '[...name].length', 'name.length', 'a name is one line'],
    ['no words of the app', '!WORDS_OF_THE_APP.includes(plain)', 'true', MISLEADS],
    ['in any writing', "name.normalize('NFKC').replace(JOINERS, '').toLowerCase()", 'name.toLowerCase()', MISLEADS],
    ['no heap of marks', " && !MARKS_IN_A_HEAP.test(name.normalize('NFD'))", '', MISLEADS],
    ['no address', ' && !ADDRESS.test(plain)', '', MISLEADS],
    ['no long number', ' && !LONG_NUMBER.test(plain)', '', MISLEADS],
  ]],
  ['limits', 'src/signin/handler.mjs', [
    ['the limit on counting', "need(await limits.account(who.accountId), 'TOO_MANY');", '', LIMITED],
    ['the limit on deleting', "need(await limits.account(id), 'TOO_MANY');\n    await deletion", 'await deletion', LIMITED],
    ['no limit on signing out', 'if (session) await db.batch(', "if (session) need(await limits.account(session.id), 'TOO_MANY');\n    if (session) await db.batch(", 'signing out is never limited'],
    ['the limit on signing in', "if (!await limits.signIn(request)) throw new NotSignedIn('busy');", '', 'starting to sign in is counted'],
  ]],
  ['signin', 'src/signin/cookies.mjs', [
    ['no script can read it', ' HttpOnly;', '', RENEWED],
    ['not from other websites', ' SameSite=Lax;', '', RENEWED],
    ['only this address', '`__Host-${name}`', 'name', RENEWED],
  ]],
  ['signin', 'src/signin/openid.mjs', [
    ['state', 'validateAuthResponse(server, client, query, state)', 'validateAuthResponse(server, client, query, oauth.skipStateCheck)', 'nobody is signed in: a wrong state'],
    ['nonce', 'expectedNonce: nonce', 'expectedNonce: oauth.getValidatedIdTokenClaims && undefined', NEW],
    ['a right sub', "if (!SUB.test(sub)) throw new NotSignedIn('failed');", '', 'nobody is signed in: a sub that is too long'],
    ['the choice of account', ", prompt: 'select_account'", '', ASKED],
    ['Google that breaks', "if (response.status >= 500) throw new NotSignedIn('unreachable');", '', 'nobody is signed in: Google can’t'],
  ]],
  ['google', 'src/signin/google.mjs', [
    ['Google’s token address', 'https://oauth2.googleapis.com/token', 'https://example.com/token', FIXED],
    ['only this computer', "if (madeUp !== null && !/^http:\\/\\/127\\.0\\.0\\.1:\\d+$/.test(madeUp)) throw", 'if (false) throw', 'no other address is taken'],
  ]],
  ['google', 'src/signin/openid.mjs', [['no endless wait', 'signal: AbortSignal.timeout(patience), ', '', 'an answer that never comes']]],
  ['google', 'src/signin/openid.mjs', [['a secret is needed', '!clientId || !clientSecret', '!clientId', 'without an id and a secret']]],
  ['google', 'src/local/made-up-google.mjs', [['never production', "if (env.NODE_ENV === 'production') throw", 'if (false) throw', 'the made-up Google never']]],
  ['schema', 'migrations/0005_sign_in.sql', [
    ['a reference for older accounts', 'UPDATE accounts SET ref = lower(hex(randomblob(16)));', '', 'an account from before'],
    ['one account for one person', 'account_id TEXT NOT NULL UNIQUE REFERENCES', 'account_id TEXT NOT NULL REFERENCES', 'one person has one account'],
    ['no token in a session', 'token_hash TEXT NOT NULL PRIMARY KEY CHECK (length(token_hash) = 64),\n  account_id', 'token_hash TEXT NOT NULL PRIMARY KEY,\n  account_id', 'a token itself'],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'signin-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  if (target) writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, TEST_MIGRATIONS_DIR, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', `tests/signin/${file}.test.mjs`], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of sign-in has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of ['signin', 'account', 'google', 'schema', 'limits']) assert.deepEqual(await failingTests(t, file), []);
});
