// Removes one protection of the client modules at a time, in a throwaway copy, and checks that the named test fails.
// The shipped code has no switches and is never changed.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './lib/chromium.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/client', 'tests/submissions/lib', 'tests/db/lib', 'tests/synthetic/lib'];

const EXPIRES = 'a count or a waiting entry that is too old';
const AGAIN = 'adding an expired count again';
const ATTENTION = 'only an entry that needs attention';
const OTHER_COUNT = 'a tap on another date';
const FORM = 'the same form sent twice';
const NUMBER = 'a number that is not whole';
const ANSWERS = 'each answer leads to its own state';
const UNKNOWN = 'sent before and answered as too old';
const TRAVELLING = 'an attempt still travelling';
const TOO_OLD = 'too old: never sent is expired';
const WAITS = 'waits grow up to a limit';
const HOLDS = 'one entry that always meets';
const ADDED = 'an entry added while sending';
const RANDOM = 'random runs';
const SAME = 'two tabs send the same entry';
const LOCKED = 'after a lost answer the entry is locked';
const OWN = 'only the server’s own refusal';
const START = 'it does not start without';

const FOR_GROUP = 'a count for a group is counted there';
// [test file, code to change, [[protection, text, replacement, start of the test that must fail], ...]]
const GROUPS = [
  ['tally', 'src/client/tally.mjs', [
    ['the agreeing', "    if (!isReady(phone)) return { stop: 'agree' };\n", '', 'without the 18+'],
    ['the words of now', 'phone.adult && phone.agreed === words', 'phone.adult', 'without the 18+'],
    ['the first try is noted', 'item.triedAt ??= now;', 'item.triedAt = now;', 'an answer that is lost'],
    ['noted before sending', "      const answer = await attempt(add, { code: item.code, units: item.units, tried_for: item.triedFor }, item.units);\n      await settle(item, answer);", "      const answer = await attempt(add, { code: item.code, units: item.units, tried_for: 0 }, item.units);\n      await settle(item, answer);", 'an answer that is lost'],
    ['a clear refusal takes its try away', 'if (surely) item.triedAt = null;', '', 'a number that was clearly refused'],
    ['not while another is in doubt', 'item.tries === 0 && ', '', 'once a try got no answer'],
    ['each try counts', 'item.tries += 1;', 'item.tries = 1;', 'two tabs send the same number: one'],
    ['only the server’s own words', 'NOT_NOW[status]?.includes(code)', 'NOT_NOW[status]', 'once a try got no answer'],
    ['the number in the answer', 'body?.units === units && ', '', 'once a try got no answer'],
    ['never sent again when in doubt', "if (kind !== 'notNow') item.state", "if (kind === 'refused') item.state", 'too old to be sent again'],
    ['what was undone is not added', '      if (undone) return;\n', '', 'a number already undone'],
    ['today is the day of entering', 'if (date === phone.day.date) phone.day.units += units;', 'phone.day.units += units;', 'today is the day'],
    ['today starts at 0', 'if (phone.day.date !== date) phone.day = { date, units: 0 };', 'phone.day.date = date;', 'today is the day'],
    ['an undo of an earlier day', 'if (date === phone.day.date) phone.day.units = Math', 'phone.day.units = Math', 'undo after midnight'],
    ['no total below 0', 'Math.max(0, phone.total - units)', 'phone.total - units', 'undo after midnight'],
    ['an undo once', "if (at < 0) { if (outcome !== 'undone') outcome = 'gone'; return; }", "if (at < 0) { phone.total -= mine.units; return; }", 'undo takes a saved number'],
    ['an undo in doubt is noted', 'saved.undos += 1;', '', 'an undo without an answer'],
    ['a refused undo is not in doubt', "['notNow', 'undoEnded'].includes(kind)", "['undoEnded'].includes(kind)", 'an undo that was clearly refused'],
    ['undo ends', 's.undos > 0 || now - s.at <= RETRY_FOR', 'true', 'undo is offered as long'],
    ['not while it is in doubt', 's.undos > 0 || now', 'now', 'undo is offered as long'],
    ['only what needs attention', 'i.code === code && ENDED.includes(i.state)', 'i.code === code', 'only what needs'],
    ['only what may be counted is kept', "if (item.state === 'unknown') count(phone, item);", 'count(phone, item);', 'a refusal for good'],
    ['the cap', 'whole(value, 1, MAX_UNITS)', 'whole(value, 1, MOST)', 'one form is one number'],
    ['one form once', 'if (stored === null) phone.queue.push', 'phone.queue.push', 'one form is one number'],
    ['whole numbers only', '/^\\d{1,15}$/.test(text)', 'text', 'an old total can be typed'],
    ['a fault of one goes on', "answer.kind === 'unclear' && !answer.fault", "answer.kind === 'unclear'", 'one number that always meets'],
    ['a limit to waiting', 'Math.min(FIRST_WAIT * 2 ** failures, LONGEST_WAIT)', 'FIRST_WAIT * 2 ** failures', 'what is added while sending'],
    ['each value', "throw new Error(`${name} is [TBD]`)", 'continue', 'it does not start without each'],
  ]],
  ['counter', 'src/client/counter.mjs', [
    ['too old is marked', 'if ([\'open\', \'waiting\'].includes(item.state) && tooOld(item, now)) item.state = \'expired\';', ';', EXPIRES],
    ['a waiting entry expires too', "['open', 'waiting'].includes(item.state) && tooOld", "item.state === 'open' && tooOld", EXPIRES],
    ['the age limit is inclusive', 'now - item.claimedAt > config', 'now - item.claimedAt >= config', EXPIRES],
    ['a count belongs to one date', ' && i.localDate === today', '', OTHER_COUNT],
    ['a count has a maximum', ' && i.units < config.MAX_UNITS_PER_OP', '', OTHER_COUNT],
    ['only an open count grows', "i.state === 'open' && i.localDate", 'i.localDate', 'Submit twice makes nothing new'],
    ['only an open count is reduced', "findLastIndex((i) => i.state === 'open')", 'length - 1', 'one can be taken off'],
    ['an empty count is gone', 'if (items[at].units === 0) items.splice(at, 1);', '', 'one can be taken off'],
    ['Submit leaves the rest alone', "if (item.state === 'open') Object.assign(item", 'Object.assign(item', EXPIRES],
    ['one entry for one form', 'if (!stored) items.push', 'items.push', FORM],
    ['a form sent twice at once waits its turn', 'turn = added.catch(() => {});', '', FORM],
    ['a used form takes no other number', "if (stored && (stored.number !== number || stored.groupId !== groupId)) throw new Error('this form was already sent with another number or group');", '', 'a form stores the number last typed'],
    ['a failed form is not used up', 'const view = await step((items, now)', 'const before = stored; stored = { number, groupId }; const view = await step((items, now)', 'a form stores the number last typed'],
    ['whole numbers only', '/^\\d+$/.test(text)', 'true', NUMBER],
    ['1 or more', 'number < 1 || ', '', NUMBER],
    ['a typed number has a maximum', ' || number > config.MAX_UNITS_PER_OP', '', NUMBER],
    ['the old entry is replaced', 'items[at] = FOR_THE_GROUP', 'items[items.length] = FOR_THE_GROUP', AGAIN],
    ['only what is allowed is added again', 'i.opId === opId && canAddAgain(i)', 'i.opId === opId', ATTENTION],
    ['only what is allowed is removed', 'i.opId === opId && canRemove(i)', 'i.opId === opId', ATTENTION],
    ['the age is that of the oldest', 'Math.max(...open', 'Math.min(...open', 'the age of the oldest'],
    ['the reminder', 'oldest >= config.REMIND_AFTER', 'false', 'the age of the oldest'],
    ['an account is needed', "if (typeof account !== 'string' || !account) throw new Error('an account is needed');", '', START],
  ]],
  ['counter', 'src/client/counter.mjs', [
    ['a new choice leaves what was submitted', "if (item.state === 'open') Object.assign(item", "if (item.state !== 'x') Object.assign(item", 'the group chosen at Submit'],
    ['the form keeps its group', ' || stored.groupId !== groupId', '', 'a typed number has the group'],
  ]],
  ['send', 'src/client/counter.mjs', [
    ['an attempted entry never expires by age', "['open', 'waiting'].includes(item.state) && tooOld", "['open', 'waiting', 'sent'].includes(item.state) && tooOld", TOO_OLD],
    ['an attempted entry is checking', "(tooOld(i, now) ? 'checking' : 'waiting')", "'waiting'", TOO_OLD],
    ['the attempt is stored first', "item.state = item.state === 'waiting' ? 'sent' : 'resent';", '', ANSWERS],
    ['a second attempt is known', "item.state === 'waiting' ? 'sent' : 'resent'", "'sent'", UNKNOWN],
    ['final states are not sent', "const TO_SEND = ['waiting', 'sent', 'resent'];", "const TO_SEND = ['waiting', 'sent', 'resent', 'unknown', 'refused', 'expired'];", ANSWERS],
    ['a count not submitted is not sent', "const TO_SEND = ['waiting',", "const TO_SEND = ['open', 'waiting',", 'a count that is not submitted'],
    ['unknown is not offered again', "item.state === 'expired' || (", "item.state === 'expired' || item.state === 'unknown' || (", UNKNOWN],
    ['the daily limit is a refusal that can go to the person alone', "const FOR_THE_GROUP = ['GROUP_MEMBERSHIP_INVALID', 'GROUP_DAILY_LIMIT'];", "const FOR_THE_GROUP = ['GROUP_MEMBERSHIP_INVALID'];", ANSWERS],
    ['a refusal is not offered again', " && NOT_COUNTED.includes(item.reason)", '', ANSWERS],
    ['maybe counted after a wrong time', "['OP_TOO_OLD', ...NOT_COUNTED].includes(code)", "code === 'OP_TOO_OLD'", UNKNOWN],
    ['maybe counted after a refusal for the group', "['OP_TOO_OLD', ...NOT_COUNTED].includes(code)", "['OP_TOO_OLD', 'OP_INVALID_TIME'].includes(code)", 'a count refused for its group'],
    ['the group is sent', 'group_id: item.groupId ?? null', 'group_id: null', FOR_GROUP],
    ['the person alone', "newItem('waiting', source, units, claimedAt)", "newItem('waiting', source, units, claimedAt, items[at].groupId)", FOR_GROUP],
    ['not once it is too old', ' && !tooOld(items[at], now)', '', 'one that was refused for its group'],
    ['a late save settles any state', "if (kind === 'saved') items.splice(at, 1);", "if (kind === 'saved' && item.state !== 'unknown') items.splice(at, 1);", TRAVELLING],
    ['an entry that is gone is left alone', 'if (at < 0) return;\n    const item', 'const item', SAME],
    ['a settled entry stays as it is', "else if (['sent', 'resent'].includes(item.state))", 'else', SAME],
    ['a fault holds back only its own entry', "if (answer.kind !== 'skip') await", "if (answer.kind === 'skip') return { stopped: 'later', after: 0 };\n      await", HOLDS],
    ['a stop holds all', "if (['later', 'signIn', 'locked'].includes(answer.kind)) return { stopped: answer.kind, after: answer.after };", "if (answer.kind === 'signIn') return { stopped: answer.kind }; if (answer.kind === 'later') continue;", HOLDS],
    ['no attempt while offline', 'while (online())', 'while (true)', 'what was counted offline'],
    ['waits grow', ' * 2 ** failures', '', WAITS],
    ['waits have a limit', 'Math.min(config.FIRST_WAIT * 2 ** failures, config.LONGEST_WAIT)', 'config.FIRST_WAIT * 2 ** failures', WAITS],
    ['Retry-After is followed', 'Math.max(after, ', 'Math.max(0, ', WAITS],
    ['waits start over', 'failures = 0; }', '}', WAITS],
    ['one run at a time', 'running ??= run();', 'running = run();', ADDED],
    ['a new entry is not left behind', 'if (askedAgain && !stopped) continue;', '', 'an entry added at the last moment'],
    ['one attempt for each entry in a run', '      tried.add(item.opId);\n', '      if (tried.size > 50) return {};\n      tried.add(tried.size);\n', HOLDS],
    ['the age is by the clock of this attempt', 'sent_at: new Date(clock())', 'sent_at: new Date(item.claimedAt)', 'what was counted offline'],
  ]],
  ['send', 'src/client/answer.mjs', [
    ['saved needs the whole body', '(status === 200 || status === 201) && isSaved(body)', 'status === 200 || status === 201', ANSWERS],
    ['saved needs 200 or 201', '(status === 200 || status === 201) && isSaved(body)', 'isSaved(body)', ANSWERS],
    ['a limit holds back only its own entry', " || body?.code === 'LIMIT_EXCEEDED'", '', HOLDS],
    ['the daily limit is a refusal', ", 'GROUP_DAILY_LIMIT'] };", '] };', ANSWERS],
    ['refused needs the server code', 'REFUSED[status]?.includes(body?.code)', 'REFUSED[status]', ANSWERS],
    ['too old needs the server code', "status === 422 && body?.code === 'OP_TOO_OLD'", 'status === 422', ANSWERS],
    ['a locked site', "if (isLocked(status, body)) return { kind: 'locked' };", '', ANSWERS],
    ['signed out', "if (status === 401 || isEnding(status, body)) return { kind: 'signIn' };", '', ANSWERS],
    ['an ended account needs its status', 'status === 410 && ', '', ANSWERS],
    ['and its code', " && body?.code === 'ACCOUNT_DELETED'", '', ANSWERS],
    ['an unreadable answer', '.catch(() => null)', '', WAITS],
  ]],
  ['random', 'src/client/counter.mjs', [
    ['the attempt is stored first', "item.state = item.state === 'waiting' ? 'sent' : 'resent';", '', RANDOM],
    ['a second attempt is known', "item.state === 'waiting' ? 'sent' : 'resent'", "'sent'", RANDOM],
    ['an attempted entry never expires by age', "['open', 'waiting'].includes(item.state) && tooOld", "['open', 'waiting', 'sent'].includes(item.state) && tooOld", RANDOM],
    ['unknown is not offered again', "item.state === 'expired' || (", "item.state === 'expired' || item.state === 'unknown' || (", RANDOM],
    ['added again replaces the old one', 'items[at] = FOR_THE_GROUP', 'items[items.length] = FOR_THE_GROUP', RANDOM],
    ['expired is final', "const TO_SEND = ['waiting', 'sent', 'resent'];", "const TO_SEND = ['waiting', 'sent', 'resent', 'expired'];", RANDOM],
    ['an entry that is gone is left alone', 'if (at < 0) return;\n    const item', 'const item', RANDOM],
    ['only saved removes', "if (kind === 'saved') items.splice(at, 1);", "if (kind === 'saved' || kind === 'tooOld') items.splice(at, 1);", RANDOM],
  ]],
  ...(findBrowser() ? [['store', 'src/client/indexeddb-store.mjs', [
    ['stored means complete', 'tx.oncomplete = () => resolve(result);', "tx.oncomplete = () => {}; read.addEventListener('success', () => resolve(result));", 'browser: a write that fails at its very end'],
    ['on the disk', ", { durability: 'strict' }", '', 'browser: a write is asked to be safely on disk'],
    ['its own error is passed on', 'throw own ?? new', 'throw new', 'browser: a change that throws'],
    ['every failure is "not saved"', 'throw own ?? new NotSavedError({ cause });', 'throw cause;', 'browser: without storage'],
    ['a failed opening is reported', 'request.onerror = () => reject(request.error);', '', 'browser: an opening that fails later'],
    ['a failed opening is tried again', 'opening.catch(() => { opening = null; });', 'opening.catch(() => {});', 'browser: after a failure'],
    ['a lost connection is opened again', 'db.onclose = () => { opening = null; };', '', 'browser: after a failure'],
    ['cleared storage is opened again', '{ opening = null; db.close(); }', '{ db.close(); }', 'browser: if the browser clears'],
    ['only others are looked for', 'accounts.some((a) => a !== account)', 'accounts.length > 0', 'browser: what other accounts left'],
    ['only others are removed', 'if (a !== account) records', 'records', 'browser: what other accounts left'],
    ['an empty record is removed', 'else records.delete(account);', '', 'browser: accounts are kept apart'],
  ]]] : []),
  ['corrections', 'src/client/corrections.mjs', [
    ['one at a time for an entry', 'if (!locked) items.push(item);', 'items.push(item);', LOCKED],
    ['a locked one is not sent', "if (locked) return { outcome: 'locked', items: stored };", '', LOCKED],
    ['the lock is of one entry', 'i.submissionId === id', 'true', 'two tabs that try again together'],
    ['the same op again', 'results.push(await attempt(item))', 'results.push(await attempt({ ...item, opId: newId() }))', LOCKED],
    ['the shape of a saved answer', ' && isSaved(body)', '', OWN],
    ['the status of a saved answer', '(status === 200 || status === 201) && ', '', OWN],
    ['the code of the server', 'REFUSED.has(`${status} ${body?.code}`)', 'status >= 400 && status < 500', OWN],
    ['a refusal ends it', "|| outcome === 'refused'", '', OWN],
    ['locked is not signed out', '(status === 401 && !isLocked(status, body))', 'status === 401', OWN],
    ['signed out is told', "if ((status === 401 && !isLocked(status, body)) || isEnding(status, body)) return { outcome: 'signIn' };", '', OWN],
    ['nothing started offline', "if (!online()) return { outcome: 'offline' };", '', 'offline, none is started'],
    ['nothing tried offline', 'if (online()) results', 'results', 'offline, none is started'],
    ['an answer that is not stored', "return { item, outcome: 'unknown' };", 'return { item, ...answer };', 'if the answer cannot be stored'],
    ['told before it is sent', 'onStored(stored);', '', 'the screen is told'],
    ['another tab was first', 'if (at >= 0) items.splice(at, 1);', 'items.splice(at, 1);', 'another tab that has started'],
    ['an account is needed', "if (typeof account !== 'string' || !account) throw", 'if (false) throw', 'each account has its own'],
  ]],
  ['counter', 'src/client/settings.mjs', [
    ['no [TBD] value', 'if (value === TBD) throw', 'if (false) throw', START],
    ['whole numbers from 1', '!Number.isSafeInteger(value) || value < 1', 'false', START],
    ['known settings only', 'if (!NAMES.includes(name)) throw', 'if (false) throw', START],
    ['a reminder before the limit', 'if (values.REMIND_AFTER >= values.MAX_OP_AGE) throw', 'if (false) throw', START],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'client-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  if (target) writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', `tests/client/${file}.test.mjs`], { cwd: dir, env, timeout: 180_000 }, (error, stdout) => { // the random runs take 13 seconds alone, and up to a minute beside everything else
      if (error?.killed) t.diagnostic('stopped: it took too long');
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the client modules has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of new Set(GROUPS.map(([file]) => file))) assert.deepEqual(await failingTests(t, file), []);
});
