// Removes one protection of the operator's page at a time, in a throwaway copy, and checks that the named test fails. Synthetic data only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db/lib', 'tests/submissions/lib', 'tests/signin/lib', 'tests/groups/lib', 'tests/operator'];
const HANDLER = 'src/operator/handler.mjs';
const TABLES = 'migrations/0018_operator.sql';
const LISTED = 'only a listed account';
const SETTING = 'without a setting';
const VISIT = 'a visit ends';
const TRIES = 'after five wrong tries';
const TOLD = 'a report is told with';
const GONE = 'what was deleted';
const DEALT = 'dealing with a report';
const KEPT = 'a report goes 90 days';
const LOGGED = 'nothing of a report';
const MEASURES = 'src/operator/measures.mjs';
const DONE = 'migrations/0019_measures.sql';
const WORDS = 'the words of a group';
const NAME = 'the reported person, or another';
const NEEDS = 'an action needs';
const AGAIN = 'sent again after';
const TELLS = 'the person, or the owners';
const WHILE = 'what was done is kept';
const GOES = 'it goes with the account';
const JOURNAL = 'the journal holds an id';
const SECRET = 'a hidden group tells nobody';
const NOBODY = 'nobody joins, counts';
const ITSELF = 'the database itself refuses a new member';
const LEAVE = 'members can still leave';
const OUT = 'a suspended person is out';
const ONLY = 'the only owner of a group is not';
const ELSEWHERE = 'a group that was not reported';
const EVERYBODY = 'everybody who was in';
const SELF = 'operators can’t suspend';
const NEITHER = 'a restore undoes neither';
const RESTORE = 'a restore undoes nothing';

// [file, what is protected, text (exactly one), replacement, start of the test that must fail]
const LIST = [
  [HANDLER, 'only who is listed', 'works && operator.accounts?.includes(ref)', 'works', LISTED],
  [HANDLER, 'a code that is long enough', 'operator.code.length >= SHORTEST', 'true', SETTING],
  [HANDLER, 'reading needs the code', 'await inside(principal, request);', 'await listed(principal, request);', LISTED],
  [HANDLER, 'dealing needs the code', "await inside(changer, request);\n    const { report, why }", "await listed(changer, request);\n    const { report, why }", LISTED],
  [HANDLER, 'acting needs the code', 'const own = await inside(changer, request);', 'const own = await listed(changer, request);', LISTED],
  [HANDLER, 'lifting needs the code', "await inside(changer, request);\n    const { measure", "await listed(changer, request);\n    const { measure", LISTED],
  [HANDLER, 'the right code', "need(await hashToken(code.trim()) === await hashToken(operator.code), 'OPERATOR_CODE');", '', LISTED],
  [HANDLER, 'the end of a visit', 'until !== null && clock() < Number(until)', 'until !== null', VISIT],
  [HANDLER, 'one sign-in', "`operator.${await hashToken(readCookie(request, 'session'))}`", "'operator'", VISIT],
  [HANDLER, 'how many tries', "need(tries <= TRIES, 'OPERATOR_LOCKED');", '', TRIES],
  [HANDLER, 'the next hour', 'iif(hour = excluded.hour, tries + 1, 1)', 'tries + 1', TRIES],
  [HANDLER, 'counting starts again', "    await db.batch([['DELETE FROM operator_tries WHERE account_id = ?', id]]);\n", '', TRIES],
  [HANDLER, 'no id of a group', '({ group_id: group, group_name: name,', '({ group_name: name,', TOLD],
  [HANDLER, 'the words as they were', 'then: { group: name, about, name: reported }', 'then: { group: name, name: reported }', TOLD],
  [HANDLER, 'a group that has gone', 'now.get(group) ?? null', 'now.get(group) ?? {}', GONE],
  [HANDLER, 'a reason', 'need(reason); return reason;', 'return reason ?? why;', DEALT],
  [HANDLER, 'once', "need(now.dealt_why === reason, 'REPORT_DEALT');", '', DEALT],
  [HANDLER, 'a report that is there', "need(now, 'NOT_FOUND');", 'if (!now) return { status: 200, outcome: \'DEALT\', body: {} };', DEALT],
  [HANDLER, 'those that wait come first', 'p.dealt_day IS NOT NULL, ', '', DEALT],
  [HANDLER, '90 days', 'KEPT_DAYS = 90', 'KEPT_DAYS = 91', KEPT],
  [HANDLER, 'and not fewer', 'KEPT_DAYS = 90', 'KEPT_DAYS = 89', KEPT],
  ['src/routes.mjs', 'only from the app', 'change(`operator-${name}`, handle)', 'handle', LISTED],
  ['src/routes.mjs', 'the clear-out', ' await desk.clean();', '', KEPT],
  [TABLES, 'not lost while it waits', "WHEN OLD.dealt_day IS NULL BEGIN\n  SELECT RAISE(ABORT, 'REPORT_WAITS');", "WHEN OLD.dealt_day IS NULL BEGIN\n  SELECT 1;", KEPT],
  [TABLES, 'the tries go with the account', 'DELETE FROM operator_tries WHERE account_id = NEW.id;', 'SELECT 1;', LOGGED],
  [HANDLER, 'a known kind', 'Object.hasOwn(KINDS, kind) && ', '', NEEDS],
  [HANDLER, 'no person for a group', '    need(group || !member);\n', '', NEEDS],
  [HANDLER, 'only who is in the reported group', 'WHERE group_id = p.group_id AND ref = ?)', 'WHERE ref = ?)', NEEDS],
  [HANDLER, 'the clear-out of what was done', '      await measures?.clean();\n', '', WHILE],
  [MEASURES, 'the first reason stays', "need((await find(`kind = ? AND ${column(kind)} = ? AND lifted_day IS NULL`, kind, target))?.why === why, 'MEASURE_TAKEN');", '', AGAIN],
  [MEASURES, 'lifted once', "need(now.lifted_why === why, 'MEASURE_TAKEN');", '', AGAIN],
  [MEASURES, 'a name of a group isn’t lifted', " AND kind IN (${LASTING})`, utcDay(clock()), why, id", '`, utcDay(clock()), why, id', 'a group gets a neutral name'],
  [MEASURES, 'lifting is noted too', 'lifted_why = ?, noted = 0', 'lifted_why = ?', JOURNAL],
  [MEASURES, 'done without the journal', 'const tryToNoteAll = () => noteAll().catch(stopped);', 'const tryToNoteAll = noteAll;', JOURNAL],
  [MEASURES, 'lifted again after a restore', '...(end ? [', '...(false ? [', RESTORE],
  [MEASURES, 'not anew after its time', "(end <= goneBy() && !await find('id = ?', id))", 'false', RESTORE],
  [MEASURES, 'not before its time', 'lifted_day <= ? OR', 'lifted_day IS NOT ? OR', WHILE],
  [MEASURES, 'the journal is cleared', "await journal.batch([['DELETE FROM measure_entries WHERE measure_id = ?', id]]);", ';', WHILE],
  [MEASURES, 'but not of what is in force', '!held.has(e.id)', 'true', WHILE],
  ['src/deletion/steps.mjs', 'after a restore', '    await measures.again();\n', '', RESTORE],
  ['src/deletion/steps.mjs', 'the timer', '    await measures.tryToNoteAll();\n', '', JOURNAL],
  ['src/submissions/accept.mjs', 'said as what it is', ", 'MEASURE_IN_FORCE'", '', WORDS],
  ['src/groups/handler.mjs', 'only owners are told of a group', " AND (role = 'OWNER' OR kind = 'GROUP_HIDDEN')", '', TELLS],
  [DONE, 'words can’t come back', "WHEN NEW.about IS NOT NULL AND EXISTS", 'WHEN 0 AND EXISTS', WORDS],
  [DONE, 'until it is lifted', "kind = 'GROUP_ABOUT' AND lifted_day IS NULL", "kind = 'GROUP_ABOUT'", WORDS],
  [DONE, 'a name can’t come back', "AND NEW.display_name <> 'Renamed person'", 'AND 0', NAME],
  [DONE, 'until that is lifted', "kind = 'ACCOUNT_NAME' AND lifted_day IS NULL", "kind = 'ACCOUNT_NAME'", NAME],
  [DONE, 'never another reason', 'OR NEW.why IS NOT OLD.why', '', WHILE],
  ['migrations/0021_suspend.sql', 'not lost while in force', "RAISE(ABORT, 'MEASURE_FIXED')", '1', WHILE],
  [DONE, 'it goes with the group', 'DELETE FROM measures WHERE group_id = NEW.id;', 'SELECT 1;', GOES],
  ['src/groups/handler.mjs', 'its name and total', 'g.hidden ? {', 'false ? {', SECRET],
  ['src/groups/handler.mjs', 'its page', "    need(!mine.hidden, 'GROUP_HIDDEN');\n", '', SECRET],
  ['src/groups/handler.mjs', 'not among the public ones', 'AND NOT ${HIDDEN} AND ${NOT_BLOCKED}', 'AND ${NOT_BLOCKED}', SECRET],
  ['src/groups/handler.mjs', 'everybody in it is told why', " OR kind = 'GROUP_HIDDEN'", '', SECRET],
  ['src/submissions/read.mjs', 'its name among the entries', "    AND NOT EXISTS (SELECT 1 FROM measures WHERE group_id = groups.id AND kind = 'GROUP_HIDDEN' AND lifted_day IS NULL)", '', SECRET],
  ['src/groups/handler.mjs', 'owners change nothing', "need(!member.hidden || LEFT_TO_MEMBERS.includes(event), 'GROUP_HIDDEN');", '', NOBODY],
  ['src/groups/handler.mjs', 'joining a public one', "state = 'ACTIVE' AND NOT ${HIDDEN}`;", "state = 'ACTIVE'`;", NOBODY],
  ['src/groups/handler.mjs', 'nobody is stuck in it', "['group-leave', 'group-delete']", "['group-delete']", LEAVE],
  ['src/groups/handler.mjs', 'nor its owner', "['group-leave', 'group-delete']", "['group-leave']", LEAVE],
  ['migrations/0020_hide_group.sql', 'links end', 'DELETE FROM group_invitations WHERE group_id = NEW.group_id;', 'SELECT 1;', 'shown again'],
  ['migrations/0020_hide_group.sql', 'no new member', "BEFORE INSERT ON group_members\nWHEN", 'BEFORE INSERT ON group_members\nWHEN 0 AND', ITSELF],
  ['migrations/0020_hide_group.sql', 'no new link', "BEFORE INSERT ON group_invitations\nWHEN", 'BEFORE INSERT ON group_invitations\nWHEN 0 AND', ITSELF],
  ['migrations/0020_hide_group.sql', 'no new count', "WHEN NEW.kind = 'ADD' AND", 'WHEN 0 AND', ITSELF],
  ['migrations/0020_hide_group.sql', 'a correction goes on', "WHEN NEW.kind = 'ADD' AND", 'WHEN', NOBODY],
  [HANDLER, 'deleting needs the code', "await inside(changer, request);\n    const { why, ...about", "await listed(changer, request);\n    const { why, ...about", LISTED],
  [HANDLER, 'not themselves', 'need(target !== own);', '', SELF],
  [HANDLER, 'nor in once suspended', ' && !suspended', '', SELF],
  [HANDLER, 'told which groups', 'if (groups.length) return', 'if (false) return', ONLY],
  [HANDLER, 'hidden first', "need((await db.all(HIDDEN, group)).length, 'GROUP_NOT_HIDDEN');", '', ONLY],
  [HANDLER, 'only as the only owner', "WHERE o.group_id = g.id AND o.role = 'OWNER' AND o.account_id <> m.account_id) ORDER", 'WHERE 0) ORDER', ELSEWHERE],
  [HANDLER, 'of the person in the report', '.some((g) => g.group === group)', '', ELSEWHERE],
  [HANDLER, 'no group for a person', '(isOfGroup(kind) || !about.group)', 'true', ELSEWHERE],
  [HANDLER, 'everybody is told', '[measures.ofDeleted(group, reason)]', '[]', EVERYBODY],
  [MEASURES, 'handed on after a restore', "if (kind === 'ACCOUNT_SUSPENDED') await handOver(target);", '', NEITHER],
  ['src/routes.mjs', 'nothing is changed', 'changer: unlessSuspended(changer)', 'changer', OUT],
  ['src/routes.mjs', 'no group is looked for', 'finder: unlessSuspended(principal)', 'finder: principal', OUT],
  ['src/signin/handler.mjs', 'no new name', '    await needNotSuspended(id);\n    const body', '    const body', OUT],
  ['src/signin/handler.mjs', 'no consent', '    await needNotSuspended(id);\n    const said', '    const said', OUT],
  ['src/signin/handler.mjs', 'the app is told', '...(await suspended(session.id) && { suspended: true })', '', OUT],
  ['migrations/0021_suspend.sql', 'out of their groups', 'DELETE FROM group_members WHERE account_id = NEW.account_id;', 'SELECT 1;', OUT],
  ['migrations/0021_suspend.sql', 'no new count', 'BEFORE INSERT ON ledger\nWHEN', 'BEFORE INSERT ON ledger\nWHEN 0 AND', OUT],
  ['migrations/0021_suspend.sql', 'until it is lifted', "BEFORE INSERT ON ledger\nWHEN EXISTS (SELECT 1 FROM measures WHERE account_id = NEW.account_id AND kind = 'ACCOUNT_SUSPENDED' AND lifted_day IS NULL)", "BEFORE INSERT ON ledger\nWHEN EXISTS (SELECT 1 FROM measures WHERE account_id = NEW.account_id AND kind = 'ACCOUNT_SUSPENDED')", 'lifted, a person'],
  ['migrations/0021_suspend.sql', 'in no group', 'BEFORE INSERT ON group_members\nWHEN', 'BEFORE INSERT ON group_members\nWHEN 0 AND', 'a count that was stored'],
  ['migrations/0021_suspend.sql', 'each time', " AND kind <> 'ACCOUNT_GROUP_DELETED'", '', EVERYBODY],
  [DONE, 'it goes with the account', 'DELETE FROM measures WHERE account_id = NEW.id;', 'SELECT 1;', GOES],
];

function failingTests(t, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'operator-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true, filter: (from) => !from.includes('.wrangler') });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', 'tests/operator/operator.test.mjs', 'tests/operator/measures.test.mjs', 'tests/operator/hide.test.mjs', 'tests/operator/suspend.test.mjs'], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the operator’s page has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(LIST.map(([target, name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  })));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => assert.deepEqual(await failingTests(t, HANDLER, (source) => source), []));
