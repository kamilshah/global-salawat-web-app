// The operator's page (#165 part 6): reading reports and dealing with them. Only accounts on a secret list get in, and only with a second
// code, asked at each visit. It tells no count, no account and nothing of a sign-in.
import { cleanReport } from '../groups/report.mjs';
import { KINDS, isOfGroup } from './measures.mjs';
import { hashToken, readCookie, setCookie } from '../signin/cookies.mjs';
import { open, seal } from '../site/seal.mjs';
import { respond, signedIn } from '../submissions/accept.mjs';
import { ERRORS, SubmissionError } from '../submissions/errors.mjs';
import { readText } from '../submissions/request.mjs';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const VISIT = HOUR / 2; // a test value
const TRIES = 5; // in an hour; a test value
const SHORTEST = 22; // as for the code of the test site (site/gate.mjs)
const KEPT_DAYS = 90; // after a report was dealt with (G-094)

const REPORTS = `SELECT p.id AS report, p.day, p.subject, p.reason, p.words, r.display_name AS reporter, p.group_id, p.group_name, p.group_about, p.reported_name, m.ref AS member, p.dealt_day, p.dealt_why
  FROM reports p LEFT JOIN accounts r ON r.id = p.reporter_id LEFT JOIN group_members m ON m.group_id = p.group_id AND m.account_id = p.reported_id
  ORDER BY p.dealt_day IS NOT NULL, p.dealt_day DESC, p.day, p.id`;
const GROUPS = "SELECT id, name, about FROM groups WHERE state = 'ACTIVE' AND id IN (SELECT group_id FROM reports)";
const MEMBERS = `SELECT m.group_id, m.ref AS member, a.display_name AS name, m.role FROM group_members m JOIN accounts a ON a.id = m.account_id
  WHERE m.group_id IN (SELECT group_id FROM reports) ORDER BY m.role DESC, a.display_name, m.ref`;

const MEASURES = `SELECT s.id AS measure, s.kind, coalesce(g.name, a.display_name) AS name, s.day, s.why, s.lifted_day, s.lifted_why
  FROM measures s LEFT JOIN groups g ON g.id = s.group_id LEFT JOIN accounts a ON a.id = s.account_id ORDER BY s.lifted_day IS NOT NULL, s.day DESC, s.id`;
/** The group of a report, and the person: of that group by their reference, or else whom the report is about. */
const TARGET = `SELECT p.group_id, CASE WHEN ? = '' THEN p.reported_id ELSE (SELECT account_id FROM group_members WHERE group_id = p.group_id AND ref = ?) END AS account_id FROM reports p WHERE p.id = ?`;

/** The groups that have no other owner than this account. */
const OWNED = `SELECT g.id AS "group", g.name FROM groups g JOIN group_members m ON m.group_id = g.id WHERE m.account_id = ? AND m.role = 'OWNER' AND g.state = 'ACTIVE'
  AND NOT EXISTS (SELECT 1 FROM group_members o WHERE o.group_id = g.id AND o.role = 'OWNER' AND o.account_id <> m.account_id) ORDER BY g.id`;
const HIDDEN = "SELECT 1 FROM measures WHERE group_id = ? AND kind = 'GROUP_HIDDEN' AND lifted_day IS NULL";

const need = (ok, code = 'VALIDATION_FAILED') => { if (!ok) throw new SubmissionError(code); };
const withReason = (why) => { const reason = cleanReport(why); need(reason); return reason; };
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** deletion: from createDeletion. db, clock, log, principal, changer: as for createGroups. operator: { accounts: the references that the app is told of them, code }, both secret. Gives { reads, changes, clean }. */
export function createOperator({ db, deletion, clock, log, principal, changer, operator = {} }) {
  const { measures } = deletion ?? {};
  /** Whoever isn't listed is told that there is nothing here. */
  async function listed(who, request) {
    const { id } = await signedIn(db, who, request);
    const [{ ref, suspended }] = await db.all("SELECT ref, EXISTS (SELECT 1 FROM measures WHERE account_id = accounts.id AND kind = 'ACCOUNT_SUSPENDED' AND lifted_day IS NULL) AS suspended FROM accounts WHERE id = ?", id);
    const works = typeof operator.code === 'string' && operator.code.length >= SHORTEST;
    need(works && operator.accounts?.includes(ref) && !suspended, 'NOT_FOUND');
    return id;
  }
  /** A visit belongs to one sign-in, so that it ends with it. */
  const purpose = async (request) => `operator.${await hashToken(readCookie(request, 'session'))}`;
  async function inside(who, request) {
    const id = await listed(who, request);
    const until = await open(operator.code, await purpose(request), readCookie(request, 'operator'));
    need(until !== null && clock() < Number(until), 'OPERATOR_CODE');
    return id;
  }
  /** The body has exactly these fields, all of them text. */
  async function readBody(request, names) {
    const text = await readText(request, 5000);
    let body = null;
    try { body = JSON.parse(text); } catch { /* it is not right, below */ }
    need(body && Object.keys(body).length === names.length && names.every((name) => typeof body[name] === 'string'));
    return body;
  }

  // The try is counted before the code is looked at, so that many at once are not more than one after the other.
  const enter = respond('operator-enter', log, async (request) => {
    const id = await listed(changer, request);
    const { code } = await readBody(request, ['code']);
    const now = clock();
    await db.batch([[`INSERT INTO operator_tries (account_id, hour, tries) VALUES (?, ?, 1)
      ON CONFLICT (account_id) DO UPDATE SET tries = iif(hour = excluded.hour, tries + 1, 1), hour = excluded.hour`, id, Math.floor(now / HOUR)]]);
    const [{ tries }] = await db.all('SELECT tries FROM operator_tries WHERE account_id = ?', id);
    need(tries <= TRIES, 'OPERATOR_LOCKED');
    // Compared as hashes, so that the time it takes says nothing of the code.
    need(await hashToken(code.trim()) === await hashToken(operator.code), 'OPERATOR_CODE');
    await db.batch([['DELETE FROM operator_tries WHERE account_id = ?', id]]);
    return { status: 200, outcome: 'ENTERED', body: {}, cookies: [setCookie('operator', await seal(operator.code, await purpose(request), String(now + VISIT)), VISIT / 1000)] };
  });

  const read = respond('operator-reports', log, async (request) => {
    await inside(principal, request);
    const [groups, members, reports] = [await db.all(GROUPS), await db.all(MEMBERS), await db.all(REPORTS)];
    const now = new Map(groups.map(({ id, name, about }) => [id, { name, about, members: members.filter((m) => m.group_id === id).map(({ member, name: called, role }) => ({ member, name: called, owner: role === 'OWNER' })) }]));
    const told = reports.map(({ group_id: group, group_name: name, group_about: about, reported_name: reported, ...report }) => ({ ...report, then: { group: name, about, name: reported }, now: now.get(group) ?? null }));
    return { status: 200, outcome: 'READ', body: { reports: told, measures: await db.all(MEASURES) } };
  });

  const deal = respond('operator-deal', log, async (request) => {
    await inside(changer, request);
    const { report, why } = await readBody(request, ['report', 'why']);
    const reason = withReason(why);
    await db.batch([['UPDATE reports SET dealt_day = ?, dealt_why = ? WHERE id = ? AND dealt_day IS NULL', utcDay(clock()), reason, report]]);
    const [now] = await db.all('SELECT dealt_why FROM reports WHERE id = ?', report);
    need(now, 'NOT_FOUND');
    need(now.dealt_why === reason, 'REPORT_DEALT'); // the same reason is also right for a try that is sent again
    return { status: 200, outcome: 'DEALT', body: {} };
  });

  /** The person that a report and a reference stand for: who was reported, or who is in the reported group. */
  const personOf = async (report, member) => (await db.all(TARGET, member, member, report))[0];
  /** The reported group, or another one of which that person is the only owner, as it has to go before they can be suspended. */
  async function groupOf({ report, member, group }) {
    need(group || !member);
    const found = await personOf(report, member);
    const right = group ? found?.account_id && (await db.all(OWNED, found.account_id)).some((g) => g.group === group) : found?.group_id;
    need(right, 'NOT_FOUND');
    return group || found.group_id;
  }

  const act = respond('operator-act', log, async (request) => {
    const own = await inside(changer, request);
    const { kind, why, ...about } = await readBody(request, ['report', 'kind', 'member', 'group', 'why']);
    const reason = withReason(why);
    need(Object.hasOwn(KINDS, kind) && (isOfGroup(kind) || !about.group));
    const target = isOfGroup(kind) ? await groupOf(about) : (await personOf(about.report, about.member))?.account_id;
    need(target, 'NOT_FOUND');
    if (kind === 'ACCOUNT_SUSPENDED') {
      need(target !== own);
      const groups = await db.all(OWNED, target);
      const { status, retryable, message } = ERRORS.GROUP_NEEDS_OWNER;
      if (groups.length) return { status, outcome: 'GROUP_NEEDS_OWNER', body: { code: 'GROUP_NEEDS_OWNER', retryable, message, groups } };
    }
    await measures.take({ kind, target, why: reason });
    return { status: 200, outcome: 'DONE', body: {} };
  });

  // The same steps as when an owner does it. Hidden first, so that nothing is deleted with one press.
  const deleteGroup = respond('operator-delete-group', log, async (request) => {
    await inside(changer, request);
    const { why, ...about } = await readBody(request, ['report', 'member', 'group', 'why']);
    const reason = withReason(why);
    const group = await groupOf(about);
    need((await db.all(HIDDEN, group)).length, 'GROUP_NOT_HIDDEN');
    await deletion.beginGroup(group, null, undefined, [measures.ofDeleted(group, reason)]);
    const outcome = await deletion.tryToGoOnGroup(group);
    await measures.tryToNoteAll();
    return { status: 200, outcome, body: {} };
  });

  const lift = respond('operator-lift', log, async (request) => {
    await inside(changer, request);
    const { measure, why } = await readBody(request, ['measure', 'why']);
    await measures.lift({ id: measure, why: withReason(why) });
    return { status: 200, outcome: 'LIFTED', body: {} };
  });

  return {
    reads: { 'GET /v1/operator/reports': read },
    changes: { enter, deal, act, 'delete-group': deleteGroup, lift },
    clean: async () => {
      await db.batch([['DELETE FROM reports WHERE dealt_day <= ?', utcDay(clock() - KEPT_DAYS * DAY)]]);
      await measures?.clean();
    },
  };
}
