// Private groups: making one, inviting, joining, leaving and deleting (#134). What must never happen is refused by the database itself:
// migrations/0009_groups.sql and 0010. The group and the link are in the body, never in an address, as addresses end up in logs.
import { cleanName } from '../signin/display-name.mjs';
import { cleanAbout } from './about.mjs';
import { REASONS, SUBJECTS, cleanReport } from './report.mjs';
import { hashToken, newToken } from '../signin/cookies.mjs';
import { respond, signedIn, zoneHistory } from '../submissions/accept.mjs';
import { SubmissionError } from '../submissions/errors.mjs';
import { readText } from '../submissions/request.mjs';
import { localDate, zoneIn } from '../submissions/time.mjs';

const DAY = 86_400_000;
const LINK_DAYS = [1, 7, 30]; // GR-3
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const NUMBERS = ['MAX_GROUPS', 'MAX_MEMBERS', 'MAX_LINKS', 'MAX_PUBLIC_GROUPS', 'MAX_REPORTS', 'MAX_BODY_BYTES', 'MAX_TEXT_BODY_BYTES'];

/** Hidden by an operator (#165 part 6). */
const HIDDEN = "EXISTS (SELECT 1 FROM measures WHERE group_id = g.id AND kind = 'GROUP_HIDDEN' AND lifted_day IS NULL)";
const MEMBERSHIP = `SELECT g.id, g.name, g.about, g.visibility, m.role, m.may_invite, ${HIDDEN} AS hidden FROM group_members m JOIN groups g ON g.id = m.group_id
  WHERE m.group_id = ? AND m.account_id = ? AND g.state = 'ACTIVE'`;
const BY_LINK = `SELECT g.id, g.name, g.about, EXISTS (SELECT 1 FROM group_members WHERE group_id = g.id AND account_id = ?) AS member
  FROM group_invitations i JOIN groups g ON g.id = i.group_id WHERE i.token_hash = ? AND i.ends_at > ? AND g.state = 'ACTIVE'`;
/** The total is without what others have counted or corrected since the day began, or it would tell what their figures don't yet (#184).
 * An account that is being deleted counts whole, as its rows go one by one, a correction before its submission. */
const MINE = `SELECT g.id, g.name, g.about, g.visibility, m.role, m.may_invite, f.published_units, ${HIDDEN} AS hidden,
    c.total_units - coalesce((SELECT sum(l.units) FROM ledger l JOIN accounts a ON a.id = l.account_id
      WHERE l.group_id = g.id AND l.account_id <> m.account_id AND l.accepted_at >= ? AND a.state = 'ACTIVE'), 0) AS total_units,
    NOT EXISTS (SELECT 1 FROM group_members o WHERE o.group_id = g.id AND o.role = 'OWNER' AND o.account_id <> m.account_id) AS alone
  FROM group_members m JOIN groups g ON g.id = m.group_id JOIN group_counters c ON c.group_id = g.id LEFT JOIN group_figures f ON f.group_id = g.id
  WHERE m.account_id = ? AND g.state = 'ACTIVE' ORDER BY g.id`;
const MEMBERS = `SELECT m.account_id, m.ref, m.role, m.may_invite, a.display_name AS name FROM group_members m JOIN accounts a ON a.id = m.account_id
  WHERE m.group_id = ? ORDER BY m.ref`;
/** What members counted for a group in a month, without what somebody who came back had counted before the day they did. A correction goes with its submission. */
const COUNTED = `FROM ledger l JOIN group_members m ON m.group_id = l.group_id AND m.account_id = l.account_id LEFT JOIN ledger o ON o.id = l.corrected_submission_id
  WHERE l.group_id = ? AND l.attributed_month = ? AND coalesce(o.accepted_at, l.accepted_at) >= unixepoch(m.joined_day) * 1000`;
/** One figure for each member, and no date of anybody: one's own as it is now, those of others as they were when the day began (#184). */
const FIGURES = `SELECT m.ref AS member, sum(l.units) AS units ${COUNTED} AND (l.account_id = ? OR l.accepted_at < ?) GROUP BY m.ref`;
/** Only for the person themselves: what is left of each day. */
const OWN_DAYS = `SELECT l.attributed_local_date AS date, sum(l.units) AS units ${COUNTED} AND l.account_id = ?
  GROUP BY l.attributed_local_date HAVING sum(l.units) > 0 ORDER BY l.attributed_local_date DESC`;
/** Removed and blocked by an owner: for them the group is as if it weren't there. */
const NOT_BLOCKED = 'NOT EXISTS (SELECT 1 FROM group_blocks WHERE group_id = g.id AND account_id = ?)';
/** Every public group, with a row for each of its owners. */
const LISTED = `SELECT g.id, g.name, g.about, f.published_units, a.display_name AS owner, EXISTS (SELECT 1 FROM group_members WHERE group_id = g.id AND account_id = ?) AS member
  FROM groups g JOIN group_members m ON m.group_id = g.id AND m.role = 'OWNER' JOIN accounts a ON a.id = m.account_id LEFT JOIN group_figures f ON f.group_id = g.id
  WHERE g.visibility = 'PUBLIC' AND g.state = 'ACTIVE' AND NOT ${HIDDEN} AND ${NOT_BLOCKED} ORDER BY g.id, m.ref`;
const ROOM_FOR_A_PUBLIC_ONE = "(? = 'PRIVATE' OR (SELECT count(*) FROM groups WHERE visibility = 'PUBLIC' AND state <> 'DELETING') < ?)";
/** Asked for once more in each statement of an owner, as it can have been taken away since the look. */
const BY_AN_OWNER = "EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND account_id = ? AND role = 'OWNER')";
/** Took their consent back, and stayed only because the group had no other owner (G-095). */
const LEAVES_NOW = `DELETE FROM group_members WHERE group_id = ? AND account_id = ? AND EXISTS (SELECT 1 FROM consents WHERE account_id = group_members.account_id)
  AND NOT EXISTS (SELECT 1 FROM consents WHERE account_id = group_members.account_id AND withdrawn_at IS NULL)
  AND EXISTS (SELECT 1 FROM group_members o WHERE o.group_id = group_members.group_id AND o.role = 'OWNER' AND o.account_id <> group_members.account_id)`;
const ROOM_FOR_ONE_MORE = '(SELECT count(*) FROM group_members WHERE account_id = ?) < ?';

/** What an operator has done to the person, or to a group that they own; that it is hidden is told to everybody in it (#165 part 6). */
const NOTICES = `SELECT kind, group_id AS "group", day, why, lifted_day, lifted_why FROM measures
  WHERE account_id = ? OR group_id IN (SELECT group_id FROM group_members WHERE account_id = ? AND (role = 'OWNER' OR kind = 'GROUP_HIDDEN')) ORDER BY day DESC, id`;

const need = (ok, code = 'VALIDATION_FAILED') => { if (!ok) throw new SubmissionError(code); };
/** When the day began, UTC: the same moment for everybody, so that it tells nothing of anybody's zone. */
const dayStart = (ms) => Math.floor(ms / DAY) * DAY;
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Another one for each group, so that nobody can be followed between groups. */
const newRef = () => crypto.randomUUID().replaceAll('-', '');
/** No key is stored. The same key of another person is another group, and tells them nothing. */
const idOf = async (accountId, key) => (await hashToken(`group of ${accountId} ${key}`)).slice(0, 32);

/** noInviting: in a public group nobody invites, and nobody does while private groups are closed. */
const rights = ({ role, may_invite: mayInvite }, noInviting) => ({ owner: role === 'OWNER', may_invite: !noInviting && (role === 'OWNER' || Boolean(mayInvite)) });
/** What the group is for, if anybody has said. */
const words = ({ about }) => (about ? { about } : {});
const kind = ({ visibility }) => (visibility === 'PUBLIC' ? { public: true } : {});
/** Whether this member may be told of everybody in the group, and of its total as it is now: in a public group only an owner may. */
const seesAll = (g) => g.visibility !== 'PUBLIC' || g.role === 'OWNER';
/** A public group's published total, if there is one to show. */
const shown = ({ published_units: units }) => (units > 0 ? { shown_units: units } : {});

/** No limit is approved, so each must be given, and the version of the words about what members see. */
function check(settings = {}) {
  const right = NUMBERS.every((name) => Number.isSafeInteger(settings[name]) && settings[name] > 0) && typeof settings.WORDS_VERSION === 'string' && settings.WORDS_VERSION !== '' && settings.WORDS_VERSION !== '[TBD]';
  if (!right || Object.keys(settings).length !== NUMBERS.length + 1) throw new Error('a setting for groups is [TBD]');
  return settings;
}

/** db, clock, log: as for createSubmissionHandler. deletion: from createDeletion. principal: for reading; finder: for looking for a group; changer: for a change, within the limit. Gives { reads, changes, clean }. */
export function createGroups({ db, deletion, clock, log, principal, finder = principal, changer, consented = async () => true, settings, kinds = {} }) {
  // Which kinds are switched on (#159). Closed: none is made, invited to, joined, found or newly counted into. Those who are in one
  // already still see it, can leave it, and as owners can manage and delete it, so that nobody is stuck.
  const open = { get private() { return kinds.private === true; }, get public() { return kinds.public === true; } };
  const isOpen = (visibility) => (visibility === 'PUBLIC' ? open.public : open.private);
  /** What a member is told of the group itself. */
  const told = (g) => (g.hidden ? { group: g.id, name: 'Hidden group', ...kind(g), ...rights(g, true), only_owner: g.role === 'OWNER' && Boolean(g.alone), closed: true, hidden: true } : { group: g.id, name: g.name, ...kind(g), ...rights(g, g.visibility === 'PUBLIC' || !open.private), only_owner: g.role === 'OWNER' && Boolean(g.alone), ...(seesAll(g) ? { total_units: g.total_units } : shown(g)), ...(!isOpen(g.visibility) && { closed: true }) });
  const { MAX_GROUPS, MAX_MEMBERS, MAX_LINKS, MAX_PUBLIC_GROUPS, MAX_REPORTS, WORDS_VERSION, MAX_BODY_BYTES, MAX_TEXT_BODY_BYTES } = check(settings);
  const removeEnded = (now) => ['DELETE FROM group_invitations WHERE ends_at <= ?', now];
  const membership = async (group, accountId) => (await db.all(MEMBERSHIP, group, accountId))[0];

  /** The body has exactly these fields: { name: whether a value is right }, and may have those of optional. */
  async function readBody(request, fields, optional = {}, size = MAX_BODY_BYTES) {
    const text = await readText(request, size);
    let body = null;
    try { body = JSON.parse(text); } catch { /* it is not right, below */ }
    const all = { ...fields, ...optional };
    need(body && Object.keys(body).every((name) => Object.hasOwn(all, name)) && Object.entries(fields).every(([name, right]) => right(body[name]))
      && Object.entries(optional).every(([name, right]) => !Object.hasOwn(body, name) || right(body[name])));
    return body;
  }
  const isText = (value) => typeof value === 'string';
  const ticked = (value) => value === true;

  const change = (event, fields, work, ...rest) => respond(event, log, async (request) => {
    const { id } = await signedIn(db, changer, request);
    return work(id, await readBody(request, fields, ...rest));
  });
  const LEFT_TO_MEMBERS = ['group-leave', 'group-delete']; // in a hidden group, so that nobody is stuck in it
  /** For what a member asks about their group. Whoever is not in it can't tell whether there is such a group. */
  const inGroup = (event, fields, work, ...rest) => change(event, { group: isText, ...fields }, async (id, body) => {
    const member = await membership(body.group, id);
    need(member, 'GROUP_NOT_FOUND');
    need(!member.hidden || LEFT_TO_MEMBERS.includes(event), 'GROUP_HIDDEN');
    return work(id, body, member);
  }, ...rest);
  const isAbout = (value) => cleanAbout(value).text !== undefined;
  /** Nobody is in a group without a name, which the database also refuses. */
  const needName = async (id) => need((await db.all('SELECT 1 FROM accounts WHERE id = ? AND display_name IS NOT NULL', id)).length);

  /** Nothing is made, joined, invited to or described, and nobody is let invite, without it. Keeping people safe, handing over, leaving and deleting go on (#165). */
  const needConsent = async (id) => need(await consented(id), 'CONSENT_MISSING');

  // A group that is there from an earlier try keeps what it has: the answer says what that is.
  const create = change('group-create', { key: (key) => isText(key) && KEY.test(key), name: cleanName, agreed: ticked }, async (id, { key, name, about = '', public: isPublic = false }) => {
    const visibility = isPublic ? 'PUBLIC' : 'PRIVATE';
    need(isOpen(visibility), 'NOT_ALLOWED');
    await needConsent(id);
    await needName(id);
    const group = await idOf(id, key);
    const today = utcDay(clock());
    try {
      await db.batch([
        [`INSERT INTO groups (id, name, about, created_day, visibility) SELECT ?, ?, ?, ?, ? WHERE ${ROOM_FOR_ONE_MORE} AND ${ROOM_FOR_A_PUBLIC_ONE}`,
          group, cleanName(name), cleanAbout(about).text, today, visibility, id, MAX_GROUPS, visibility, MAX_PUBLIC_GROUPS],
        [`INSERT INTO group_members (group_id, account_id, ref, role, may_invite, joined_day, words_version)
          SELECT id, ?, ?, 'OWNER', 1, ?, ? || iif(visibility = 'PUBLIC', '-public', '') FROM groups WHERE id = ? AND state = 'NEW'`, id, newRef(), today, WORDS_VERSION, group],
        ["UPDATE groups SET state = 'ACTIVE' WHERE id = ? AND state = 'NEW'", group],
      ]);
    } catch (error) {
      if (!['GROUP_EXISTS', 'GROUP_DELETED'].includes(error.message)) throw error; // it was made by an earlier try, and since then the person may have left or it may be deleted
      need(await membership(group, id), 'GROUP_NOT_FOUND');
    }
    const made = await membership(group, id);
    if (!made) {
      const [{ own }] = await db.all('SELECT count(*) AS own FROM group_members WHERE account_id = ?', id);
      need(false, visibility === 'PUBLIC' && own < MAX_GROUPS ? 'PUBLIC_GROUPS_FULL' : 'GROUP_LIMIT');
    }
    return { status: 201, outcome: 'CREATED', body: { group, name: made.name, ...kind(made), ...words(made) } };
  }, { about: isAbout, public: (value) => typeof value === 'boolean' }, MAX_TEXT_BODY_BYTES);

  const needRight = (member) => {
    need(member, 'GROUP_NOT_FOUND');
    need(open.private && member.visibility !== 'PUBLIC' && (member.role === 'OWNER' || member.may_invite), 'NOT_ALLOWED');
  };
  const invite = inGroup('group-invite', { days: (days) => LINK_DAYS.includes(days) }, async (id, { group, days }, member) => {
    await needConsent(id);
    needRight(member);
    const now = clock();
    const [token, ends] = [newToken(), now + days * DAY];
    const hash = await hashToken(token);
    // The right to invite is asked for once more in the statement that stores.
    await db.batch([removeEnded(now), [`INSERT INTO group_invitations (token_hash, group_id, ends_at) SELECT ?, group_id, ? FROM group_members
      WHERE group_id = ? AND account_id = ? AND (role = 'OWNER' OR may_invite = 1) AND (SELECT count(*) FROM group_invitations WHERE group_id = ?) < ?`, hash, ends, group, id, group, MAX_LINKS]]);
    if (!(await db.all('SELECT 1 FROM group_invitations WHERE token_hash = ?', hash)).length) {
      needRight(await membership(group, id)); // it can have been taken away meanwhile
      need(false, 'GROUP_LIMIT');
    }
    return { status: 201, outcome: 'INVITED', body: { token, ends_at: new Date(ends).toISOString() } };
  });

  const byLink = async (id, token) => {
    need(open.private, 'NOT_ALLOWED');
    const [found] = await db.all(BY_LINK, id, await hashToken(token), clock());
    need(found, 'INVITATION_ENDED');
    return found;
  };

  const look = change('group-look', { token: isText }, async (id, { token }) => {
    const { id: group, name, about, member } = await byLink(id, token);
    return { status: 200, outcome: 'SEEN', body: { name, ...words({ about }), ...(member && { group }) } };
  });

  const join = change('group-join', { token: isText, agreed: ticked }, async (id, { token }) => {
    await needConsent(id);
    const { id: group, name, member } = await byLink(id, token);
    if (!member) {
      await needName(id);
      const now = clock();
      await db.batch([[`INSERT INTO group_members (group_id, account_id, ref, role, may_invite, joined_day, words_version)
        SELECT g.id, ?, ?, 'MEMBER', 0, ?, ? FROM group_invitations i JOIN groups g ON g.id = i.group_id
        WHERE i.token_hash = ? AND i.ends_at > ? AND g.state = 'ACTIVE' AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = g.id AND account_id = ?)
          AND (SELECT count(*) FROM group_members WHERE group_id = g.id) < ? AND ${ROOM_FOR_ONE_MORE}`,
      id, newRef(), utcDay(now), WORDS_VERSION, await hashToken(token), now, id, MAX_MEMBERS, id, MAX_GROUPS]]);
      need((await byLink(id, token)).member, 'GROUP_LIMIT');
    }
    return { status: 200, outcome: 'JOINED', body: { group, name } };
  });

  // Without a link: any public group, by its id. A private one is answered like none.
  const joinPublic = change('group-join-public', { group: isText, agreed: ticked }, async (id, { group }) => {
    const listed = `SELECT name FROM groups g WHERE id = ? AND visibility = 'PUBLIC' AND state = 'ACTIVE' AND NOT ${HIDDEN}`;
    need(open.public, 'GROUP_NOT_FOUND');
    await needConsent(id);
    const [found] = await db.all(listed, group);
    const blocked = async () => (await db.all('SELECT 1 FROM group_blocks WHERE group_id = ? AND account_id = ?', group, id)).length > 0;
    need(found, 'GROUP_NOT_FOUND');
    if (!(await membership(group, id))) {
      await needName(id);
      await db.batch([[`INSERT INTO group_members (group_id, account_id, ref, role, may_invite, joined_day, words_version)
        SELECT id, ?, ?, 'MEMBER', 0, ?, ? FROM groups WHERE id = ? AND visibility = 'PUBLIC' AND state = 'ACTIVE'
          AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = groups.id AND account_id = ?)
          AND NOT EXISTS (SELECT 1 FROM group_blocks WHERE group_id = groups.id AND account_id = ?)
          AND (SELECT count(*) FROM group_members WHERE group_id = groups.id) < ? AND ${ROOM_FOR_ONE_MORE}`,
      id, newRef(), utcDay(clock()), `${WORDS_VERSION}-public`, group, id, id, MAX_MEMBERS, id, MAX_GROUPS]]);
      if (!(await membership(group, id))) {
        need((await db.all(listed, group)).length && !(await blocked()), 'GROUP_NOT_FOUND');
        need(false, 'GROUP_LIMIT');
      }
    }
    return { status: 200, outcome: 'JOINED', body: { group, name: found.name } };
  });

  const leave = inGroup('group-leave', {}, async (id, { group }) => {
    await db.batch([['DELETE FROM group_members WHERE group_id = ? AND account_id = ?', group, id]]);
    return { status: 200, outcome: 'LEFT', body: {} };
  });

  // ---- Only for owners. Doing it again after a lost answer does nothing more.
  const isOwner = (member) => {
    need(member, 'GROUP_NOT_FOUND');
    need(member.role === 'OWNER', 'NOT_ALLOWED');
  };
  const byOwner = (event, fields, work, size, optional = {}) => inGroup(event, fields, async (id, body, member) => {
    isOwner(member);
    return work(id, body, member);
  }, optional, size);
  const find = async (group, ref) => (await db.all('SELECT account_id, role, may_invite FROM group_members WHERE group_id = ? AND ref = ?', group, ref))[0];

  // All links of the group end with it, or whoever is removed could come straight back. In a public group they are blocked instead, if asked.
  const remove = byOwner('group-remove', { member: isText }, async (id, { group, member: ref, block = false }, { visibility }) => {
    need(!block || visibility === 'PUBLIC', 'NOT_ALLOWED');
    const found = await find(group, ref);
    need(found?.account_id !== id); // that is leaving
    await db.batch([
      [`DELETE FROM group_invitations WHERE group_id = ? AND EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND ref = ?) AND ${BY_AN_OWNER}`, group, group, ref, group, id],
      ...(block ? [[`INSERT OR IGNORE INTO group_blocks (group_id, account_id, ref) SELECT group_id, account_id, ref FROM group_members WHERE group_id = ? AND ref = ? AND ${BY_AN_OWNER}`, group, ref, group, id]] : []),
      [`DELETE FROM group_members WHERE group_id = ? AND ref = ? AND ${BY_AN_OWNER}`, group, ref, group, id],
    ]);
    if (await find(group, ref)) isOwner(await membership(group, id));
    if (block && !(await db.all('SELECT 1 FROM group_blocks WHERE group_id = ? AND ref = ?', group, ref)).length) {
      isOwner(await membership(group, id));
      need(false, 'NOT_FOUND'); // they had gone already, so nobody is blocked
    }
    return { status: 200, outcome: 'REMOVED', body: {} };
  }, undefined, { block: (value) => typeof value === 'boolean' });

  // from: the words that the owner started from, so that what another owner has written since is not overwritten unseen.
  const setAbout = byOwner('group-about', { about: isAbout, from: isText }, async (id, { group, about, from }) => {
    await needConsent(id);
    need(isOpen((await membership(group, id))?.visibility), 'NOT_ALLOWED');
    const { text } = cleanAbout(about);
    await db.batch([[`UPDATE groups SET about = ? WHERE id = ? AND state = 'ACTIVE' AND about IS ? AND ${BY_AN_OWNER}`, text, group, from || null, group, id]]);
    const now = await membership(group, id);
    isOwner(now);
    need(now.about === text, 'ABOUT_CHANGED'); // the same words are also right for a try that is sent again
    return { status: 200, outcome: 'SET', body: {} };
  }, MAX_TEXT_BODY_BYTES);

  const isFlag = (value) => value === null || typeof value === 'boolean';
  const asNumber = (flag) => (flag === null ? null : Number(flag));
  // null leaves it as it is by now: another owner may have changed it since the person looked.
  const setMember = byOwner('group-member', { member: isText, owner: isFlag, may_invite: isFlag }, async (id, { group, member: ref, owner, may_invite: asked }) => {
    if (asked) await needConsent(id);
    const open = (await membership(group, id))?.visibility === 'PUBLIC';
    need(!(open && asked), 'NOT_ALLOWED'); // there is no inviting in a public group
    need(!(asked && !kinds.private), 'NOT_ALLOWED'); // nor a new right to invite while private groups are closed (#159)
    const mayInvite = open && owner === false ? false : asked; // who stops being an owner there keeps no right to invite
    await db.batch([[`UPDATE group_members SET role = coalesce(?, role), may_invite = coalesce(?, may_invite) WHERE group_id = ? AND ref = ? AND ${BY_AN_OWNER}`, owner === null ? null : owner ? 'OWNER' : 'MEMBER', asNumber(mayInvite), group, ref, group, id], [LEAVES_NOW, group, id]]);
    const now = await find(group, ref);
    need(now, 'NOT_FOUND');
    const is = (flag, wanted) => wanted === null || flag === wanted;
    if (!is(now.role === 'OWNER', owner) || !is(Boolean(now.may_invite), mayInvite)) isOwner(await membership(group, id));
    return { status: 200, outcome: 'SET', body: {} };
  });

  const withdraw = byOwner('group-withdraw', {}, async (id, { group }) => {
    await db.batch([[`DELETE FROM group_invitations WHERE group_id = ? AND ${BY_AN_OWNER}`, group, group, id]]);
    isOwner(await membership(group, id));
    return { status: 200, outcome: 'WITHDRAWN', body: {} };
  });

  // What the group and the reported person are called is copied in the same statement, as it is then (#165 part 5). Neither the switches nor
  // consent are asked for, so that a concern can always be told. Sent again after a lost answer it is one report, also if the person was removed since.
  const report = change('group-report', { group: isText, key: (key) => isText(key) && KEY.test(key), subject: (of) => SUBJECTS.includes(of), reason: (why) => isText(why) && Object.hasOwn(REASONS, why), words: (given) => cleanReport(given) !== undefined }, async (id, { group, key, subject, reason, words: given, member: ref = null }) => {
    const text = cleanReport(given);
    need((subject === 'MEMBER') === (ref !== null) && (text || reason !== 'OTHER'));
    const reportId = (await hashToken(`report of ${id} ${key}`)).slice(0, 32);
    const isStored = async () => (await db.all('SELECT 1 FROM reports WHERE id = ?', reportId)).length > 0;
    const look = async () => {
      const member = await membership(group, id);
      need(member, 'GROUP_NOT_FOUND');
      if (ref === null) return;
      const found = await find(group, ref);
      need(found, 'NOT_FOUND');
      need(found.account_id !== id);
    };
    if (!(await isStored())) {
      await look();
      const today = utcDay(clock());
      await db.batch([[`INSERT INTO reports (id, day, subject, reason, reporter_id, group_id, reported_id, words, group_name, group_about, reported_name)
        SELECT ?, ?, ?, ?, m.account_id, g.id, r.account_id, ?, g.name, g.about, a.display_name
        FROM group_members m JOIN groups g ON g.id = m.group_id LEFT JOIN group_members r ON r.group_id = g.id AND r.ref = ? LEFT JOIN accounts a ON a.id = r.account_id
        WHERE g.id = ? AND m.account_id = ? AND (? = 'MEMBER') = (r.ref IS NOT NULL) AND (SELECT count(*) FROM reports WHERE reporter_id = ? AND day = ?) < ?
        ON CONFLICT DO NOTHING`, reportId, today, subject, reason, text, ref, group, id, subject, id, today, MAX_REPORTS]]);
      if (!(await isStored())) {
        await look(); // somebody can have left meanwhile
        need(false, 'REPORT_LIMIT');
      }
    }
    return { status: 201, outcome: 'SENT', body: {} };
  }, { member: isText }, MAX_TEXT_BODY_BYTES);

  // From the first step on it is gone for everybody. If the rest can't be done now, it is gone on with later.
  const deleteGroup = byOwner('group-delete', { agreed: ticked }, async (id, { group }) => {
    await deletion.beginGroup(group, id);
    if ((await db.all("SELECT 1 FROM groups WHERE id = ? AND state = 'ACTIVE'", group)).length) {
      isOwner(await membership(group, id)); // it can have been taken away meanwhile
      need(false, 'STORAGE_TRANSIENT');
    }
    return { status: 200, outcome: await deletion.tryToGoOnGroup(group), body: {} };
  });

  // The group is named in a header, so that it is in no address.
  const show = respond('group', log, async (request) => {
    const { id, zone } = await signedIn(db, principal, request);
    const group = request.headers.get('x-group') ?? '';
    const now = clock();
    const month = localDate(now, zoneIn(zone, await zoneHistory(db, id))(now)).slice(0, 7); // of the person who looks
    const figures = new Map((await db.all(FIGURES, group, month, id, dayStart(now))).map((f) => [f.member, f.units]));
    const days = await db.all(OWN_DAYS, group, month, id);
    // Whether they are in it is asked last, so that nobody is shown what came after they left.
    const [members, mine] = [await db.all(MEMBERS, group), (await db.all(MINE, dayStart(now), id)).find((g) => g.id === group)];
    need(mine, 'GROUP_NOT_FOUND');
    need(!mine.hidden, 'GROUP_HIDDEN');
    const order = new Intl.Collator('en', { sensitivity: 'base' });
    const sorted = members.sort((a, b) => order.compare(a.name, b.name));
    // In a public group, who is not an owner is told of the owners and of themselves, and of their own counts.
    const own = sorted.find((m) => m.account_id === id)?.ref;
    const shown = seesAll(mine) ? sorted : sorted.filter((m) => m.role === 'OWNER' || m.account_id === id);
    return {
      status: 200,
      outcome: 'READ',
      body: {
        ...told(mine),
        ...words(mine),
        members: shown.map((m) => ({ ...((seesAll(mine) || m.ref === own) && { member: m.ref, units: figures.get(m.ref) ?? 0 }), name: m.name, you: m.account_id === id, ...rights(m, mine.visibility === 'PUBLIC') })),
        month,
        contributions: days,
      },
    };
  });

  const list = respond('groups', log, async (request) => {
    const { id } = await signedIn(db, principal, request);
    const notices = await db.all(NOTICES, id, id);
    return { status: 200, outcome: 'READ', body: { groups: (await db.all(MINE, dayStart(clock()), id)).map(told), ...(notices.length && { notices }), ...(!(open.private && open.public) && { open: { private: open.private, public: open.public } }) } };
  });

  // For anybody signed in: names and words are all that is told of a group before joining, and who runs it.
  const listPublic = respond('groups-public', log, async (request) => {
    const { id } = await signedIn(db, finder, request);
    const found = new Map();
    for (const g of open.public ? await db.all(LISTED, id, id) : []) {
      if (!found.has(g.id)) found.set(g.id, { group: g.id, name: g.name, ...words(g), ...shown(g), owners: [], member: Boolean(g.member) });
      found.get(g.id).owners.push(g.owner);
    }
    const order = new Intl.Collator('en', { sensitivity: 'base' });
    const groups = [...found.values()].sort((x, y) => order.compare(x.name, y.name));
    for (const g of groups) g.owners.sort(order.compare);
    return { status: 200, outcome: 'READ', body: { groups, ...(!open.public && { closed: true }) } };
  });

  /** Whether a group is hidden or of a kind that is closed, so that nothing new is counted into it. */
  const isClosed = async (group) => {
    const [found] = await db.all(`SELECT visibility, ${HIDDEN} AS hidden FROM groups g WHERE id = ?`, group);
    return Boolean(found) && (Boolean(found.hidden) || !isOpen(found.visibility));
  };

  return {
    isClosed,
    reads: { 'GET /v1/groups': list, 'GET /v1/groups/public': listPublic, 'GET /v1/group': show },
    changes: { create, invite, look, join, 'join-public': joinPublic, leave, remove, member: setMember, about: setAbout, withdraw, report, delete: deleteGroup },
    clean: () => db.batch([removeEnded(clock())]),
  };
}
