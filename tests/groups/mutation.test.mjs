// Removes one protection of private groups at a time, in a throwaway copy, and checks that the named test fails. Synthetic data only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db/lib', 'tests/submissions/lib', 'tests/signin/lib', 'tests/groups'];
const HANDLER = 'src/groups/handler.mjs';
const RULES = 'src/groups/about.mjs';

const WHOLE = 'a person makes a group';
const RIGHT = 'without the tick';
const UNAGREED = 'without consent nothing new';
const KEPT = 'the database keeps each agreement';
const AGAIN = 'a create that is sent again';
const ENDS = 'a link works until it ends';
const SAME_LINK = 'an ended, wrong';
const SAME_GROUP = 'to somebody who is not a member';
const BETWEEN = 'what changes between';
const NAMES = 'members see each other';
const REMOVES = 'an owner removes a member';
const NOBODY = 'nobody but an owner';
const AGAINST = 'two owners who act';
const STOPS = 'who stops being an owner';
const NEVER = 'a count that is stored is never';
const ONCE = 'a count for a group counts once';
const LINES = 'figures are of this month';
const DAILY = 'what others counted or corrected shows';
const BACK = 'who comes back on a later day';
const LIMITS = 'no more groups, members';
const NOTHING = 'who has no name';

// [test file, code to change, [[protection, text, replacement, start of the test that must fail], ...]]
const GROUPS = [
  ['consent', 'src/submissions/handler.mjs', [
    ['nothing is counted without it', "    if (!agreed) throw new SubmissionError('CONSENT_MISSING');\n", '', UNAGREED],
  ]],
  ['consent', 'src/groups/handler.mjs', [
    ['no group is made without it', 'await needConsent(id);\n    await needName(id);', 'await needName(id);', UNAGREED],
    ['nobody is invited without it', "{ group, days }, member) => {\n    await needConsent(id);\n", "{ group, days }, member) => {\n", UNAGREED],
    ['nobody joins by a link without it', 'await needConsent(id);\n    const { id: group, name, member }', 'const { id: group, name, member }', UNAGREED],
    ['nobody joins a public group without it', 'await needConsent(id);\n    const [found]', 'const [found]', UNAGREED],
    ['no words are written without it', "about, from }) => {\n    await needConsent(id);", 'about, from }) => {', 'without consent an owner'],
    ['nobody is let invite without it', '    if (asked) await needConsent(id);\n', '', 'without consent an owner'],
    ['safety and handing over go on without it', 'if (asked) await needConsent(id);', 'await needConsent(id);', 'without consent an owner'],
  ]],
  ['consent', 'migrations/0016_consents.sql', [
    ['an agreement stays as it was', " OR NEW.agreed_at <> OLD.agreed_at", '', KEPT],
    ['taken back stays taken back', 'OLD.withdrawn_at IS NOT NULL OR ', '', KEPT],
    ['agreeing twice is one agreement', 'CREATE UNIQUE INDEX', 'CREATE INDEX', 'consent to older words'],
    ['no count once it is taken back', "WHEN NEW.kind = 'ADD' AND EXISTS", "WHEN NEW.kind = 'NONE' AND EXISTS", KEPT],
    ['corrections go on', "NEW.kind = 'ADD' AND EXISTS", 'EXISTS', KEPT],
    ['no joining once it is taken back', 'BEFORE INSERT ON group_members\nWHEN EXISTS', 'BEFORE INSERT ON group_members\nWHEN NOT EXISTS', KEPT],
  ]],
  ['consent', 'src/signin/handler.mjs', [
    ['to the words that are asked now', 'WHERE account_id = ? AND words_version = ? AND withdrawn_at IS NULL\', accountId, CONSENT_VERSION', 'WHERE account_id = ? AND withdrawn_at IS NULL\', accountId', 'consent to older words'],
    ['not one that was taken back', "AND words_version = ? AND withdrawn_at IS NULL'", "AND words_version = ?'", KEPT],
    ['agreeing takes a true yes', 'need(said.agreed === true && Object.keys(said).length === 1);', '', 'a count that was stored before'],
  ]],
  ['withdrawal', 'src/signin/handler.mjs', [
    ['the groups are left', "AND o.role = 'OWNER' AND o.account_id <> group_members.account_id)`, id]", 'AND 1 = 0)`, id]', 'one request stops'],
    ['but not one that only they own', "AND o.role = 'OWNER' AND o.account_id <> group_members.account_id)`, id]", ')`, id]', 'an only owner leaves'],
    ['only what was given', 'need(until); // there was nothing to take back', '', 'it can be taken back only'],
    ['nothing else in the body', 'need(Object.keys(await readBody(request)).length === 0);', '', 'it can be taken back only'],
    ['the day is told', '(last + DAYS_TO_AGREE_AGAIN * DAY)', '(last)', 'one request stops'],
  ]],
  ['withdrawal', 'src/deletion/steps.mjs', [
    ['not before the days are over', '- DAYS_TO_AGREE_AGAIN * 86_400_000', '', 'after 14 days'],
    ['not who agreed again', 'HAVING count(*) = count(withdrawn_at) AND', 'HAVING', 'after 14 days'],
    ['the account, asked again in the same piece', " AND state = 'ACTIVE' AND id IN (${TAKEN_BACK})`, month, id, before]", " AND state = 'ACTIVE'`, month, id]", 'agreeing just before'],
    ['the group, asked again in the same piece', ' AND ? IN (${TAKEN_BACK})`, month, id, id, before]', '`, month, id]', 'agreeing just before'],
  ]],
  ['withdrawal', HANDLER, [
    ['handing over is leaving', ', [LEAVES_NOW, group, id]]', ']', 'an only owner leaves'],
    ['only for who took it back', " WHERE account_id = group_members.account_id AND withdrawn_at IS NULL)", ' WHERE 1 = 0)', 'who has not taken it back'],
  ]],
  ['withdrawal', 'src/submissions/accept.mjs', [['the database’s own refusal is told', ", 'CONSENT_MISSING'].includes", '].includes', 'a count or a joining']]],
  ['joining', HANDLER, [
    ['the tick', 'const ticked = (value) => value === true;', 'const ticked = () => true;', RIGHT],
    ['nothing else in the body', 'Object.keys(body).every((name) => Object.hasOwn(all, name)) && ', '', RIGHT],
    ['a name that is one', 'name: cleanName, agreed', 'name: isText, agreed', RIGHT],
    ['the name as it is kept', 'group, cleanName(name), cleanAbout', 'group, name, cleanAbout', WHOLE],
    ['only these days', 'LINK_DAYS.includes(days)', 'days > 0', RIGHT],
    ['the key belongs to the person', 'group of ${accountId} ${key}', 'group of ${key}', AGAIN],
    ['a repeat is no fault', "if (!['GROUP_EXISTS', 'GROUP_DELETED'].includes(error.message)) throw error;", 'throw error;', AGAIN],
    ['nobody comes back by a repeat', "need(await membership(group, id), 'GROUP_NOT_FOUND');", '', AGAIN],
    ['only the hash is kept', 'const hash = await hashToken(token);\n    // The', 'const hash = token.padEnd(64);\n    // The', WHOLE],
    ['the account stays on the server', "body: { group, name: made.name,", 'body: { group, by: id, name: made.name,', WHOLE],
    ['a member learns nothing from an ended link', 'WHERE i.token_hash = ? AND i.ends_at > ? AND g.state = \'ACTIVE\'`;', "WHERE i.token_hash = ? AND ? > 0 AND g.state = 'ACTIVE'`;", ENDS],
    ['ended links are removed', 'await db.batch([removeEnded(now), [', 'await db.batch([[', ENDS],
    ['one answer for a link', "need(found, 'INVITATION_ENDED');", "need(found, token.length === 43 ? 'INVITATION_ENDED' : 'VALIDATION_FAILED');", SAME_LINK],
    ['one answer for a group', "need(member, 'GROUP_NOT_FOUND');\n    return", "need(member, (await db.all('SELECT 1 FROM groups WHERE id = ?', body.group)).length ? 'NOT_ALLOWED' : 'GROUP_NOT_FOUND');\n    return", SAME_GROUP],
    ['the right to invite', "(member.role === 'OWNER' || member.may_invite), 'NOT_ALLOWED');", "true, 'NOT_ALLOWED');", 'only an owner, or a member who may'],
    ['the right to invite, when it is stored', " AND (role = 'OWNER' OR may_invite = 1) AND", ' AND', BETWEEN],
    ['the link, when it is used', 'WHERE i.token_hash = ? AND i.ends_at > ? AND g.state = \'ACTIVE\' AND NOT', 'WHERE i.token_hash = ? AND i.ends_at > ? + 1e12 AND g.state = \'ACTIVE\' AND NOT', WHOLE],
    ['how many groups a person has', 'WHERE ${ROOM_FOR_ONE_MORE} AND ${ROOM_FOR_A_PUBLIC_ONE}`', 'WHERE (1 OR ${ROOM_FOR_ONE_MORE}) AND ${ROOM_FOR_A_PUBLIC_ONE}`', LIMITS],
    ['how many a person joins', ' AND ${ROOM_FOR_ONE_MORE}`,\n      id, newRef(), utcDay(now), WORDS_VERSION, await hashToken(token), now, id, MAX_MEMBERS, id, MAX_GROUPS]', '`,\n      id, newRef(), utcDay(now), WORDS_VERSION, await hashToken(token), now, id, MAX_MEMBERS]', LIMITS],
    ['how many are in a group', 'WHERE group_id = g.id) < ? AND', 'WHERE group_id = g.id) < 1000 + ? AND', LIMITS],
    ['how many links work', "WHERE group_id = ?) < ?`, hash", "WHERE group_id = ?) < 1000 + ?`, hash", LIMITS],
    ['joining twice at once', ' AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = g.id AND account_id = ?)\n', ' AND ? IS NOT NULL\n', BETWEEN],
    ['a name first', 'const needName = async (id) => need(', 'const needName = async (id) => Boolean(', NOTHING],
    ['a change is limited', 'signedIn(db, changer, request)', 'signedIn(db, principal, request)', NOTHING],
  ]],
  ['owners', HANDLER, [
    ['only to its members', "need(mine, 'GROUP_NOT_FOUND');", '', 'a group is shown only'],
    ['no account is told', '{ member: m.ref, units: figures.get(m.ref) ?? 0 }), name', '{ member: m.account_id, units: 0 }), name', NAMES],
    ['A to Z', '.sort((a, b) => order.compare(a.name, b.name))', '', NAMES],
    ['links end with a removal', '      [`DELETE FROM group_invitations WHERE group_id = ? AND EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND ref = ?) AND ${BY_AN_OWNER}`, group, group, ref, group, id],\n', '', REMOVES],
    ['but not by a repeat', ' AND EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND ref = ?) AND ${BY_AN_OWNER}`, group, group, ref, group, id]', ' AND ${BY_AN_OWNER}`, group, group, id]', REMOVES],
    ['leaving is not removing', 'need(found?.account_id !== id);', '', NOBODY],
    ['only an owner', "need(member.role === 'OWNER', 'NOT_ALLOWED');", '', NOBODY],
    ['an owner when it is removed', 'DELETE FROM group_members WHERE group_id = ? AND ref = ? AND ${BY_AN_OWNER}`, group, ref, group, id]', 'DELETE FROM group_members WHERE group_id = ? AND ref = ?`, group, ref]', STOPS],
    ['an owner when it is set', 'WHERE group_id = ? AND ref = ? AND ${BY_AN_OWNER}`, owner', 'WHERE group_id = ? AND ref = ? AND (1 OR ${BY_AN_OWNER})`, owner', STOPS],
    ['told that it was not done', "if (!is(now.role === 'OWNER', owner) || !is(Boolean(now.may_invite), mayInvite)) isOwner(await membership(group, id));", '', AGAINST],
    ['told that nobody was removed', 'if (await find(group, ref)) isOwner(await membership(group, id));', '', AGAINST],
    ['only of that group', "may_invite FROM group_members WHERE group_id = ? AND ref = ?'", "may_invite FROM group_members WHERE ? IS NOT NULL AND ref = ?'", NOBODY],
    ['who may invite', 'may_invite = coalesce(?, may_invite) WHERE', 'may_invite = 0 * coalesce(?, may_invite) WHERE', 'an owner lets a member'],
    ['the role that it has by now', 'role = coalesce(?, role)', "role = coalesce(?, 'MEMBER')", 'null leaves'],
    ['the right to invite that it has by now', 'may_invite = coalesce(?, may_invite) WHERE', 'may_invite = coalesce(?, 0) WHERE', 'null leaves'],
    ['an owner when links are withdrawn', 'WHERE group_id = ? AND ${BY_AN_OWNER}`, group, group, id]', 'WHERE group_id = ?`, group]', STOPS],
    ['only the links of the group', 'DELETE FROM group_invitations WHERE group_id = ? AND ${BY_AN_OWNER}`, group, group, id]', 'DELETE FROM group_invitations WHERE ${BY_AN_OWNER}`, group, id]', 'an owner withdraws'],
  ]],
  ['counting', 'src/submissions/handler.mjs', [
    ['stored is said first', 'if (winner) return winner;', "if (refused === 'LEDGER_LIVE_DUPLICATE' && winner) return winner;", NEVER],
    ['a deleted account is said first', 'await signedIn(db, async () => ({ accountId }), request); // an', '// an', 'an account that is being deleted is told'],
    ['counted once for the limit', 'async () => ({ accountId })', 'principal', 'a refused count is counted once'],
    ['the group is stored', 'op.opId, units, source, groupId, now', 'op.opId, units, source, null, now', ONCE],
    ['refused is refused', '/LEDGER_LIVE_DUPLICATE|GROUP_MEMBERSHIP_INVALID|GROUP_DAILY_LIMIT/', '/LEDGER_LIVE_DUPLICATE|GROUP_DAILY_LIMIT/', 'a count for a group that the person'],
  ]],
  ['counting', 'src/submissions/request.mjs', [['the group is part of the op', "units, source, groupId, claimedAt, null, null", 'units, source, null, claimedAt, null, null', 'the same op for another group']]],
  ['counting', 'src/submissions/read.mjs', [['nothing of a group that they left', ' AND group_members.account_id = entry.account_id) AS', ') AS', 'a person’s own entries']]],
  ['counting', HANDLER, [
    ['nothing left is not shown', ' HAVING sum(l.units) > 0', '', 'a correction takes it off'],
    ['only this group', 'WHERE l.group_id = ? AND l.attributed_month', 'WHERE ? IS NOT NULL AND l.attributed_month', ONCE],
    ['only this month', 'AND l.attributed_month = ?', 'AND ? IS NOT NULL', LINES],
    ['the newest first', 'ORDER BY l.attributed_local_date DESC', 'ORDER BY l.attributed_local_date', LINES],
    ['no day of others', '${COUNTED} AND l.account_id = ?\n', '${COUNTED} AND ? IS NOT NULL\n', 'no date of another'],
    ['the figure of others is that of yesterday', ' OR l.accepted_at < ?)', ' OR ? > 0)', DAILY],
    ['one’s own is that of now', '(l.account_id = ? OR l.accepted_at', '(? IS NULL OR l.accepted_at', DAILY],
    ['the total tells no more than the figures', 'AND l.accepted_at >= ? AND a.state', 'AND l.accepted_at >= 1e9 * ? AND a.state', DAILY],
    ['the total leaves out only what is of this group', 'WHERE l.group_id = g.id AND l.account_id', 'WHERE l.account_id', DAILY],
    ['one’s own is in the total at once', 'AND l.account_id <> m.account_id AND l.accepted_at', 'AND l.accepted_at', DAILY],
    ['not too low during a deletion', "l.accepted_at >= ? AND a.state = 'ACTIVE'", 'l.accepted_at >= ?', 'while the account of'],
    ['the day begins for all at once', 'Math.floor(ms / DAY) * DAY', 'ms - DAY', DAILY],
    ['nothing from before coming back', ' AND coalesce(o.accepted_at, l.accepted_at) >= unixepoch(m.joined_day) * 1000', '', BACK],
    ['nor its correction', 'coalesce(o.accepted_at, l.accepted_at)', 'l.accepted_at', BACK],
  ]],
  ['counting', 'migrations/0017_ledger_group_accepted.sql', [['only the rows of the day are read', 'CREATE INDEX ledger_group_accepted ON ledger (group_id, accepted_at) WHERE group_id IS NOT NULL;', '', 'the total reads only']]],
  ['joining', 'src/routes.mjs', [['only from the app', 'change(`group-${name}`, handle)', 'handle', NOTHING]]],
  ['joining', 'src/submissions/accept.mjs', [['the only owner is told why', "'GROUP_NEEDS_OWNER', 'CONSENT_MISSING'].includes(error?.message)", "'CONSENT_MISSING'].includes(error?.message)", 'the only owner can’t leave']]],
];

// Public groups (#151).
const LISTED = 'a public group is listed';
const JOINS = 'anybody signed in joins';
const HIDDEN = 'a private, unknown or deleted';
const NOINVITE = 'no link and no right';
const SEEN = 'who is not an owner is told';
const MANY = 'there are only so many public';
// The switches (#159). A kind that isn't switched on is closed.
const NONE = 'with no switch given';
const EXACT = 'only exactly true';
const NOPRIVATE = 'private closed';
const NOPUBLIC = 'public closed';
const NOCOUNT = 'nothing new is counted';
const CLOSEDWORDS = 'the words of a closed group';
GROUPS.push(['switches', HANDLER, [
  ['only exactly true opens private groups', 'kinds.private === true', 'Boolean(kinds.private)', EXACT],
  ['only exactly true opens public groups', 'kinds.public === true', 'Boolean(kinds.public)', EXACT],
  ['a closed kind is not made', "need(isOpen(visibility), 'NOT_ALLOWED');\n    await needConsent", 'await needConsent', NONE],
  ['no new link', "need(open.private && member.visibility", 'need(member.visibility', NOPRIVATE],
  ['no looking or joining by a link', "need(open.private, 'NOT_ALLOWED');\n", '', NOPRIVATE],
  ['no right to invite is told', "g.visibility === 'PUBLIC' || !open.private", "g.visibility === 'PUBLIC'", NOPRIVATE],
  ['told as closed', '...(!isOpen(g.visibility) && { closed: true })', '...{}', NOPRIVATE],
  ['no public group is joined', "need(open.public, 'GROUP_NOT_FOUND');\n", '', NOPUBLIC],
  ['no public group is listed', 'open.public ? await db.all(LISTED, id, id) : []', 'await db.all(LISTED, id, id)', NOPUBLIC],
  ['nothing is counted into a closed one', 'return Boolean(found) && !isOpen(found.visibility);', 'return false;', NOCOUNT],
  ['no new right to invite', "need(!(asked && !kinds.private), 'NOT_ALLOWED');", '', 'while private groups are closed'],
  ['the words stay', "need(isOpen((await membership(group, id))?.visibility), 'NOT_ALLOWED');", '', CLOSEDWORDS],
]]);
GROUPS.push(['switches', 'src/submissions/handler.mjs', [['a count is checked against the switch', 'if (closed && groupId !== null)', 'if (false)', NOCOUNT]]]);
// Remove and block (G-087).
const BLOCKED = 'who is removed can join again';
const GONE = 'blocking somebody who has gone';
const BLOCKS = 'only an owner of a public group blocks';
GROUPS.push(['public', HANDLER, [
  ['blocked only if asked', '...(block ? [[', '...(true ? [[', BLOCKED],
  ['a block is stored', '...(block ? [[', '...(false ? [[', BLOCKED],
  ['the blocked see no such group', "need((await db.all(listed, group)).length && !(await blocked()), 'GROUP_NOT_FOUND');", "need((await db.all(listed, group)).length, 'GROUP_NOT_FOUND');", BLOCKED],
  ['nor in the list', "g.state = 'ACTIVE' AND ${NOT_BLOCKED} ORDER BY", "g.state = 'ACTIVE' AND (1 OR ${NOT_BLOCKED}) ORDER BY", BLOCKED],
  ['nobody blocked is told', "need(false, 'NOT_FOUND'); // they had gone", '// they had gone', GONE],
  ['only in a public group', "need(!block || visibility === 'PUBLIC', 'NOT_ALLOWED');", '', BLOCKS],
]]);
// The published total (#151 scope 6).
const FIRST = 'a first total appears';
const SMALL = 'under 100 there is no total';
const MOVES = 'it moves only after 5';
const ONCE_IN = 'it changes at most once';
const RESTORE = 'after a restore the totals';
GROUPS.push(['figures', 'src/groups/figures.mjs', [
  ['rounded down', 'c.total_units / s.step * s.step AS units', 'c.total_units AS units', FIRST],
  ['enough have counted for a first total', 'AND fresh >= s.min_n', '', FIRST],
  ['at least one step', 'THEN now.units >= s.step ELSE', 'THEN 1 ELSE', SMALL],
  ['enough have counted since', 'AND fresh >= s.min_n', '', MOVES],
  ['counting starts again', 'period = period + 1, fresh = 0\n', 'period = period + 1\n', MOVES],
  ['once in an interval', 'AND (group_figures.slot IS NULL OR group_figures.slot < s.slot)', '', ONCE_IN],
  ['counting starts again after a restore', 'fresh = 0 WHERE published_units IS NOT NULL', 'fresh = fresh WHERE published_units IS NOT NULL', RESTORE],
]]);
GROUPS.push(['figures', HANDLER, [
  ['the list of one’s groups', ': shown(g)), ...(!isOpen', ': {}), ...(!isOpen', ONCE_IN],
  ['the list of public groups', '...shown(g), owners: []', 'owners: []', ONCE_IN],
]]);
GROUPS.push(['public', 'src/submissions/handler.mjs', [['the daily limit is told', '|GROUP_DAILY_LIMIT/', '/', 'a count over the daily limit']]]);
GROUPS.push(['public', HANDLER, [
  ['only public ones are listed', "WHERE g.visibility = 'PUBLIC' AND g.state", 'WHERE g.state', LISTED],
  ['only public ones are joined', "const listed = \"SELECT name FROM groups WHERE id = ? AND visibility = 'PUBLIC' AND state = 'ACTIVE'\";", "const listed = \"SELECT name FROM groups WHERE id = ? AND state = 'ACTIVE'\";", HIDDEN],
  ['the tick before joining from the list', "change('group-join-public', { group: isText, agreed: ticked }", "change('group-join-public', { group: isText, agreed: () => true }", JOINS],
  ['how many public groups there are', "ROOM_FOR_ONE_MORE} AND ${ROOM_FOR_A_PUBLIC_ONE}`", "ROOM_FOR_ONE_MORE} AND (1 OR ${ROOM_FOR_A_PUBLIC_ONE})`", MANY],
  ['how many are in a public group', 'WHERE group_id = groups.id) < ? AND', 'WHERE group_id = groups.id) < 1000 + ? AND', MANY],
  ['no link there', "member.visibility !== 'PUBLIC' && ", '', NOINVITE],
  ['no right to invite there', "need(!(open && asked), 'NOT_ALLOWED');", '', NOINVITE],
  ['no total for who is no owner', '...(seesAll(g) ? { total_units: g.total_units } : shown(g))', 'total_units: g.total_units', SEEN],
  ['only owners and oneself', "sorted.filter((m) => m.role === 'OWNER' || m.account_id === id)", 'sorted', SEEN],
  ['no reference of others', '((seesAll(mine) || m.ref === own) && { member: m.ref, units: figures.get(m.ref) ?? 0 })', '{ member: m.ref, units: figures.get(m.ref) ?? 0 }', SEEN],
  ['nobody is told they may invite', "may_invite: !noInviting && (", 'may_invite: (', NOINVITE],
  ['the words of a public group are noted', "? || iif(visibility = 'PUBLIC', '-public', '')", '?', JOINS],
  ['whose limit it is', "visibility === 'PUBLIC' && own < MAX_GROUPS ? 'PUBLIC_GROUPS_FULL' : 'GROUP_LIMIT'", "'GROUP_LIMIT'", MANY],
  ['only one’s own counts', '${COUNTED} AND l.account_id = ?\n', '${COUNTED} AND ? IS NOT NULL\n', SEEN],
]]);

// What a group is for (#145).
const WORDS = 'a group is made with or without words';
const OWNERS = 'owners change the words';
const STOPPED = 'an owner who stopped';
const LARGE = '500 characters';
const REFUSED = 'each kind that is refused';
const ALLOWED = 'words that are allowed';
GROUPS.push(['about', HANDLER, [
  ['cleaned before storing', 'cleanAbout(about).text, today', 'about, today', WORDS],
  ['checked when creating', '{ about: isAbout, public:', '{ about: isText, public:', WORDS],
  ['larger when creating', "typeof value === 'boolean' }, MAX_TEXT_BODY_BYTES);", "typeof value === 'boolean' });", LARGE],
  ['larger when changing', '  }, MAX_TEXT_BODY_BYTES);\n\n  const isFlag', '  });\n\n  const isFlag', LARGE],
  ['not over newer words', 'AND about IS ? AND', 'AND ? IS NOT 1 AND', OWNERS],
  ['starting from none', 'from || null', 'from', OWNERS],
  ['an owner still, when storing', 'AND about IS ? AND ${BY_AN_OWNER}', "AND about IS ? AND ? <> '' AND ? <> ''", STOPPED],
  ['told that they are no owner', 'isOwner(now);\n', '', STOPPED],
  ['told that somebody else changed it', "need(now.about === text, 'ABOUT_CHANGED');", '', OWNERS],
  ['shown before joining', 'body: { name, ...words({ about }),', 'body: { name,', WORDS],
  ['shown to members', '...words(mine),', '', WORDS],
]], ['about', RULES, [
  ['no hidden characters', "return { wrong: 'UNSEEN' };", '{}', REFUSED],
  ['a length', "if ([...text].length > LONGEST_ABOUT) return { wrong: 'LONG' };", '', REFUSED],
  ['empty lines', "return { wrong: 'BREAKS' };", '{}', REFUSED],
  ['marks in a heap', "return { wrong: 'MARKS' };", '{}', REFUSED],
  ['no links or addresses', "return { wrong: 'LINK' };", '{}', REFUSED],
  ['no telephone numbers', "return { wrong: 'PHONE' };", '{}', REFUSED],
  ['dates are no numbers', "plain.replace(DATE, 'x')", 'plain', ALLOWED],
  ['a date is not the start of a longer number', '(?![-./]?\\p{Nd})', '', REFUSED],
  ['a date is not the end of a longer number', '(?<!\\p{Nd}[-./]?)', '', REFUSED],
  ['www in any case', '[Ww]{3}\\.', 'www\\.', REFUSED],
  ['a number begins at its beginning', '(?<!\\p{Nd}[ ().-]{0,2})', '', ALLOWED],
  ['empty is none', 'text || null', 'text', ALLOWED],
]]);

// Reporting a problem (#165 part 5).
const REPORTS = 'a member reports the group';
const MEMBERS_ONLY = 'only a member reports';
const MEANWHILE = 'what changes between the look and the save';
const ONE_REPORT = 'a report sent again';
const SO_MANY = 'there are only so many a day';
const HIDDEN_CHARACTERS = 'the words keep what somebody wrote';
GROUPS.push(['report', HANDLER, [
  ['about somebody, or nobody', "(subject === 'MEMBER') === (ref !== null) && ", '', MEMBERS_ONLY],
  ['something else is said in words', "(text || reason !== 'OTHER')", 'true', MEMBERS_ONLY],
  ['a known reason', 'Object.hasOwn(REASONS, why)', 'why in REASONS', MEMBERS_ONLY],
  ['nobody reports themselves', "      need(found.account_id !== id);\n    };", '    };', MEMBERS_ONLY],
  ['a report belongs to the person', 'report of ${id} ${key}', 'report of ${key}', ONE_REPORT],
  ['stored is said first', 'if (!(await isStored())) {\n      await look();', 'await look();\n    if (!(await isStored())) {', ONE_REPORT],
  ['a member still, when it is stored', 'WHERE g.id = ? AND m.account_id = ? AND (?', "WHERE g.id = ? AND (1 OR m.account_id = ?) AND (?", MEANWHILE],
  ['who is reported is there still', "(? = 'MEMBER') = (r.ref IS NOT NULL)", '? IS NOT NULL', MEANWHILE],
  ['how many', 'WHERE reporter_id = ? AND day = ?) < ?', 'WHERE reporter_id = ? AND day = ?) < 1000 + ?', SO_MANY],
  ['how many for each person', 'FROM reports WHERE reporter_id = ? AND day', 'FROM reports WHERE ? IS NOT NULL AND day', SO_MANY],
  ['how many a day', 'WHERE reporter_id = ? AND day = ?) < ?', 'WHERE reporter_id = ? AND ? IS NOT NULL) < ?', SO_MANY],
  ['cleaned before storing', 'const text = cleanReport(given);', 'const text = given;', REPORTS],
]], ['report', 'src/groups/report.mjs', [
  ['a length', '[...text].length > LONGEST_REPORT ? undefined : ', '', HIDDEN_CHARACTERS],
  ['no hidden characters', "replace(/(?![\\n\\u200c\\u200d])[\\p{Cc}\\p{Cf}\\p{Cs}]/gu, '')", "replace('', '')", HIDDEN_CHARACTERS],
]]);

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'groups-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true, filter: (from) => !from.includes('.wrangler') });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', `tests/groups/${file}.test.mjs`], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of groups has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of new Set(GROUPS.map(([name]) => name))) assert.deepEqual(await failingTests(t, file, HANDLER, (source) => source), []);
});
