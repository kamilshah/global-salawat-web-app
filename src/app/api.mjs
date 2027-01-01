// What the app asks its own server. An answer is used only if it has the right shape: a page of a public Wi-Fi or a proxy can
// answer too.
import { isEnding, isLocked } from '../client/answer.mjs';

const PATIENCE = 10_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SENDING = 15_000;
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

// Each request about a person names the account that the app shows. If somebody else has signed in since, in another tab, the
// server refuses it as signed out. In a header, never in the address, as addresses end up in logs.
const naming = (account) => ({ 'x-account': account });
let tellLocked = () => {};
/** listen(locked): told with each answer whether the whole site, a test site behind a code, has locked this browser out. */
export const onLocked = (listen) => { tellLocked = listen; };
let tellRefused = () => {};
/** listen(code): told when the server refuses something because this person has not agreed to the words asked now (CONSENT_MISSING) or is suspended (ACCOUNT_SUSPENDED) (#165). */
export const onRefused = (listen) => { tellRefused = listen; };
async function ask(path, options) {
  const response = await fetch(path, options);
  tellLocked(isLocked(response.status, response.status === 401 && await response.clone().json().catch(() => null)));
  const code = response.status === 403 && (await response.clone().json().catch(() => null))?.code;
  if (['CONSENT_MISSING', 'ACCOUNT_SUSPENDED'].includes(code)) tellRefused(code);
  return response;
}
const get = (path, headers = {}) => ask(path, { cache: 'no-store', headers, signal: AbortSignal.timeout(PATIENCE) });

const post = (path, body, headers = {}) => ask(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers }, signal: AbortSignal.timeout(SENDING) });

/** For the counter and the corrections: one attempt to send a body of an account to a path. */
export const sendTo = (path, account) => (body) => post(path, body, naming(account));

/** The account is being deleted, or deleted: it is gone and can't come back. */
export class EndedError extends Error {
  constructor(deleted) { super('the account has ended'); this.deleted = deleted; }
}
const checkEnded = ({ status }, body) => { if (isEnding(status, body)) throw new EndedError(status === 410); };

/**
 * Who is signed in: { account, zone, name, settings, test }, name null if they have none yet, or null for nobody. Throws if it can't be known. named: an account that the
 * device knows. If nobody is signed in, and that one is being deleted or is gone, it throws an EndedError.
 */
export async function readSession(named) {
  const response = await get('/v1/session', named ? naming(named) : {});
  const session = await response.json();
  if (response.status === 401 && session.code === 'UNAUTHENTICATED') return null;
  checkEnded(response, session);
  if (!response.ok || typeof session.account !== 'string' || typeof session.zone !== 'string') throw new Error('not a session');
  return session;
}

/** Status and code of a request to change who is signed in. Anything that does not surely come from the server throws. */
async function sent(response) {
  const { code } = await response.json(); // the server always answers with an object
  if (![200, 201, 400, 401].includes(response.status) || (response.status >= 400 && !code)) throw new Error('not an answer');
  return code ?? 'DONE';
}
/** started: which started sign-up the screen is about, from its address. Makes the account: 'DONE', 'VALIDATION_FAILED' (the zone) or 'SIGN_UP_ENDED'. */
export const signUp = (started, zone, name) => post('/v1/sign-up', { for: started, adult: true, consent: true, zone, name }).then(sent);
/** For who has not agreed to the words asked now. Throws unless the server surely has it. */
export async function agreeConsent(account) {
  if ((await post('/v1/consent', { agreed: true }, naming(account))).status !== 200) throw new Error('not saved');
}
/** Gives when the account goes, unless the person agrees again. Throws unless the server surely has it. */
export async function withdrawConsent(account) {
  const response = await post('/v1/consent/withdraw', {}, naming(account));
  const { deleted_after: until } = await response.json();
  if (response.status !== 200 || Number.isNaN(Date.parse(until))) throw new Error('not taken back');
  return until;
}
export const stopSignUp = (name) => post('/v1/sign-up/under-18', { for: name }).then(sent);
/** 'DONE', or 'UNAUTHENTICATED' if this account is not signed in here any more. */
export const signOut = (account, everywhere) => post(everywhere ? '/v1/sign-out/everywhere' : '/v1/sign-out', {}, naming(account)).then(sent);

/** An operator has replaced the name, and holds it (#165 part 6). */
export class HeldError extends Error {}

/** Gives the name as the server keeps it. Anything else throws: a SignedOutError if this account is not signed in here any more, a HeldError if it can't be changed now. */
export async function changeName(account, name) {
  const response = await post('/v1/me/name', { name }, naming(account));
  const body = await response.json();
  if (response.status === 401 && body.code === 'UNAUTHENTICATED') throw new SignedOutError();
  if (response.status === 403 && body.code === 'MEASURE_IN_FORCE') throw new HeldError();
  if (response.status !== 200 || typeof body.name !== 'string') throw new Error('not saved');
  return body.name;
}

/** In a public group only an owner is told the total, and of a hidden one nobody is. */
const hasTotal = (g) => g.hidden === true || isCount(g.total_units) || (g.public === true && g.owner !== true && g.total_units === undefined);

/** open: which kinds are switched on (#159). closed: this one's kind is not. The groups that the person is in, A to Z: [{ id, name, public, owner, onlyOwner, mayInvite, total, hidden }]. total: none if they may not be told it. notices: what an operator has done that concerns them: [{ kind, group, day, why, liftedDay, liftedWhy }]. */
export async function readGroups(account) {
  const response = await get('/v1/groups', naming(account));
  const { groups, notices = [], open = { private: true, public: true } } = await response.json();
  const right = response.ok && groups.every((g) => typeof g.group === 'string' && typeof g.name === 'string' && hasTotal(g)) && notices.every((n) => DATE.test(n.day));
  if (!right) throw new Error('not groups');
  const order = new Intl.Collator('en', { sensitivity: 'base' });
  const list = groups.map((g) => ({ id: g.group, name: g.name, public: g.public === true, owner: g.owner === true, onlyOwner: g.only_owner === true, mayInvite: g.may_invite === true, total: g.total_units, shown: g.shown_units, closed: g.closed === true, hidden: g.hidden === true })).sort((a, b) => order.compare(a.name, b.name));
  return Object.assign(list, { open, notices: notices.map((n) => ({ kind: n.kind, group: n.group, day: n.day, why: n.why, liftedDay: n.lifted_day, liftedWhy: n.lifted_why })) });
}

/**
 * One group, as its members see it, null if the person is not in it or it has gone, or { hidden: true } if an operator has hidden it: { name, owner, onlyOwner, mayInvite, total, members,
 * month, lines }. In a public group, who is not an owner gets no total, and only the owners and themselves as members.
 * members, A to Z: [{ ref, name, you, owner, mayInvite, units }], units for the month, if the person may be told; lines, newest first: [{ date, units }], only one's own.
 */
export async function readGroup(account, id) {
  const response = await get('/v1/group', { ...naming(account), 'x-group': id });
  const g = await response.json();
  if (response.status === 404 && g.code === 'GROUP_NOT_FOUND') return null;
  if (response.status === 403 && g.code === 'GROUP_HIDDEN') return { hidden: true };
  const right = response.ok && typeof g.name === 'string' && hasTotal(g) && DATE.test(`${g.month}-01`)
    && g.members.every((m) => ((typeof m.member === 'string' && isCount(m.units)) || (g.public === true && m.you !== true)) && typeof m.name === 'string') && g.contributions.every((l) => DATE.test(l.date) && isCount(l.units));
  if (!right) throw new Error('not a group');
  return {
    name: g.name, public: g.public === true, closed: g.closed === true, about: typeof g.about === 'string' ? g.about : '', owner: g.owner === true, onlyOwner: g.only_owner === true, mayInvite: g.may_invite === true, total: g.total_units, shown: g.shown_units, month: g.month,
    members: g.members.map((m) => ({ ref: m.member, name: m.name, you: m.you === true, owner: m.owner === true, mayInvite: m.may_invite === true, units: m.units })),
    lines: g.contributions.map((l) => ({ date: l.date, units: l.units })),
  };
}

/** closed: public groups are switched off, so none is listed. Every public group, A to Z: [{ id, name, about, owners: [names], member }]. */
export async function readPublicGroups(account) {
  const response = await get('/v1/groups/public', naming(account));
  const { groups, closed = false } = await response.json();
  const right = response.ok && groups.every((g) => typeof g.group === 'string' && typeof g.name === 'string' && g.owners.every((name) => typeof name === 'string'));
  if (!right) throw new Error('not groups');
  return Object.assign(groups.map((g) => ({ id: g.group, name: g.name, about: g.about ?? '', owners: g.owners, member: g.member === true, shown: g.shown_units })), { closed });
}

/** One change of a group (src/groups/handler.mjs): the answer with done: true, or { code } if the server refused for good. Anything else throws. */
export async function changeGroup(account, what, body) {
  const response = await post(`/v1/groups/${what}`, body, naming(account));
  const answer = await response.json();
  if (response.ok && answer && typeof answer === 'object') return { ...answer, done: true };
  // Without consent the server stores nothing and will not until the person agrees, so that is an answer too.
  if (typeof answer?.code !== 'string' || (answer.retryable !== false && answer.code !== 'CONSENT_MISSING')) throw new Error('not an answer');
  return { code: answer.code };
}

/**
 * For operators only (src/operator/handler.mjs): every report, those that wait first, and what was done about any (measures), or { code } if the server refused: 'NOT_FOUND' for whoever is
 * not listed, 'OPERATOR_CODE' when the code is to be entered. Anything else throws.
 */
export async function readReports(account) {
  const response = await get('/v1/operator/reports', naming(account));
  const { reports, measures, code } = await response.json();
  if (['NOT_FOUND', 'OPERATOR_CODE'].includes(code)) return { code };
  const right = response.ok && reports.every((r) => typeof r.report === 'string' && DATE.test(r.day) && typeof r.reason === 'string' && (r.now === null || Array.isArray(r.now.members))) && measures.every((m) => typeof m.measure === 'string' && DATE.test(m.day));
  if (!right) throw new Error('not reports');
  return { reports, measures };
}
/** what: a change of that handler. Gives { done: true }, or { code, groups } if the server refused for good. Anything else throws. */
export async function operate(account, what, body) {
  const response = await post(`/v1/operator/${what}`, body, naming(account));
  const answer = await response.json();
  if (response.ok) return { done: true };
  if (typeof answer?.code !== 'string' || answer.retryable !== false) throw new Error('not an answer');
  return { code: answer.code, groups: answer.groups };
}

/** Whether a group would be left without an owner. Nothing else in the answer is used: what the server says of the account afterwards is. */
export const deleteAccount = async (account) => (await (await post('/v1/me/delete', {}, naming(account))).json()).code === 'GROUP_NEEDS_OWNER';

/** This account is not signed in here any more. */
export class SignedOutError extends Error {}

/** { today, now, lifetime, days: [{ date, units }] }. Which day is today comes from the server, never from the device. */
export async function readTotals(account) {
  const response = await get('/v1/me/totals', naming(account));
  const body = await response.json();
  checkEnded(response, body);
  const { code, today, now, lifetime_units: lifetime, days } = body;
  if (response.status === 401 && code === 'UNAUTHENTICATED') throw new SignedOutError();
  const right = response.ok && DATE.test(today) && !Number.isNaN(Date.parse(now)) && isCount(lifetime) && days.every((d) => DATE.test(d.local_date) && isCount(d.units));
  if (!right) throw new Error('not totals');
  return { today, now: Date.parse(now), lifetime, days: days.map((d) => ({ date: d.local_date, units: d.units })) };
}

/** All that the person ever counted: { lifetime, days: [{ date, units }] }. */
export async function readHistory(account) {
  const response = await get('/v1/me/history', naming(account));
  const { lifetime_units: lifetime, days } = await response.json();
  if (!response.ok || !isCount(lifetime) || !days.every((d) => DATE.test(d.local_date) && isCount(d.units))) throw new Error('not a history');
  return { lifetime, days: days.map((d) => ({ date: d.local_date, units: d.units })) };
}

/** The number that everybody sees, or null if there is none yet. It names nobody, and the server looks at no cookie for it. */
export async function readPublicTotal() {
  const response = await get('/v1/total');
  const { total } = await response.json();
  if (!response.ok || !(total === null || isCount(total))) throw new Error('not a total');
  return total;
}

/** The entries of one day of this month, newest first: [{ id, units, acceptedAt, late, group }]. units: what is left of it. group: null, or { name }, null if they have left it. */
export async function readEntries(account, date) {
  const response = await get(`/v1/me/entries?date=${date}`, naming(account));
  const { entries } = await response.json();
  const right = response.ok && entries.every((e) => typeof e.submission_id === 'string' && isCount(e.units) && !Number.isNaN(Date.parse(e.accepted_at)));
  if (!right) throw new Error('not entries');
  return entries.map((e) => ({ id: e.submission_id, units: e.units, acceptedAt: Date.parse(e.accepted_at), late: e.late_attribution === true, group: e.group ? { name: e.group.name ?? null } : null }));
}
