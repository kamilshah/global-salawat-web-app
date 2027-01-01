// The routes for signing in, signing up and signing out, and who a request comes from (#112). No bot check yet, and limits only
// if they are given, so without them no route may be exposed to a network.
import { DAYS_TO_AGREE_AGAIN } from '../deletion/steps.mjs';
import { respond } from '../submissions/accept.mjs';
import { SubmissionError } from '../submissions/errors.mjs';
import { readText } from '../submissions/request.mjs';
import { cleanName } from './display-name.mjs';
import { dropCookie, hashToken, newToken, readCookie, setCookie } from './cookies.mjs';
import { isFromTheApp } from './from-the-app.mjs';
import { NotSignedIn } from './openid.mjs';
import { accountOf, nameOf } from './name.mjs';

const DAY = 86_400_000;
const SESSION_DAYS = 90; // since last used (G-091)
const SETTINGS = ['SIGN_IN_LASTS', 'SIGN_UP_LASTS', 'TERMS_VERSION', 'CONSENT_VERSION', 'MAX_BODY_BYTES'];
const ZONE = /^[A-Za-z][\w+-]*(\/[\w+-]+)*$/;

const NO_LIMITS = { account: async () => true, signIn: async () => true };

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const need = (ok, code = 'VALIDATION_FAILED') => { if (!ok) throw new SubmissionError(code); };

/** No value is approved, so each one must be given: times in milliseconds, and the version of the terms that people see. */
function check(settings) {
  for (const name of Object.keys(settings)) if (!SETTINGS.includes(name)) throw new Error(`unknown setting: ${name}`);
  for (const name of SETTINGS) {
    const value = settings[name];
    const right = name.endsWith('_VERSION') ? typeof value === 'string' && value !== '' && value !== '[TBD]' : Number.isSafeInteger(value) && value > 0;
    if (!right) throw new Error(`${name} is [TBD]`);
  }
  return settings;
}

/** The zone under the name that the server knows it by, or null. */
function knownZone(zone) {
  try {
    return typeof zone === 'string' && ZONE.test(zone) ? new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone : null;
  } catch {
    return null;
  }
}

/**
 * db, clock, log: as for createSubmissionHandler. google: from createGoogle, or null. origin: the app's own address, such as
 * https://example.com. about: what the app is told next to the account and its zone.
 * limits: { account(id), signIn(request) }, each true while within the limit. deletion: from createDeletion. Gives { routes, principal, changer, needNotSuspended, clean }.
 * changer: principal, for a request that changes something. needNotSuspended(id): refuses for an account that an operator has suspended. clean(): removes what has ended. principal(request): { accountId }; it refuses if nobody is signed in or the app names another account.
 */
export function createSignIn({ db, clock, google, deletion, origin, settings, log, about = {}, limits = NO_LIMITS, newId = () => crypto.randomUUID() }) {
  const { SIGN_IN_LASTS, SIGN_UP_LASTS, TERMS_VERSION, CONSENT_VERSION, MAX_BODY_BYTES } = check(settings);

  // The 18+ screen names the sign-up that it is about, or one left open in a tab would answer for the next new person. The name
  // is the start of the hash, which signs nobody in, and it is on the page only, never in an address that is asked for.
  async function readBody(request) {
    try {
      return JSON.parse(await readText(request, MAX_BODY_BYTES)) ?? {};
    } catch {
      return need(false);
    }
  }

  // A session made when they lasted longer has a later ends_day, so the day it was last used is asked too.
  const unusedSince = (now) => utcDay(now - SESSION_DAYS * DAY);

  // Each sign-in does it for everybody, and so does clean() where there is a timer.
  const removeEnded = (now) => [['DELETE FROM sessions WHERE ends_day <= ? OR renewed_day <= ?', utcDay(now), unusedSince(now)], ['DELETE FROM started_sign_ups WHERE ends_at <= ?', now]];

  const sessionCookie = (token) => setCookie('session', token, SESSION_DAYS * DAY / 1000);
  const daysFrom = (now) => [utcDay(now), utcDay(now), utcDay(now + SESSION_DAYS * DAY)];

  async function findSession(request, now) {
    const token = readCookie(request, 'session');
    if (!token) return null;
    const hash = await hashToken(token);
    const [found] = await db.all(`SELECT s.renewed_day, a.id, a.zone, a.ref, a.display_name FROM sessions s JOIN accounts a ON a.id = s.account_id
      WHERE s.token_hash = ? AND s.ends_day > ? AND s.renewed_day > ?`, hash, utcDay(now), unusedSince(now));
    return found ? { ...found, token, hash } : null;
  }

  // The app names the account that it shows, in a header, as addresses end up in logs. An old tab of one person must not act
  // for another who has signed in since.
  const names = (request, session) => request.headers.get('x-account') === session.ref;
  async function namedSession(request) {
    const session = await findSession(request, clock());
    need(session === null || names(request, session), 'UNAUTHENTICATED');
    return session;
  }

  /** For a request that opens no account. If the one that it names is being deleted or is gone, that is said: the name signs nobody in. */
  async function refuseSignedOut(request) {
    const name = request.headers.get('x-account');
    const standing = name ? await deletion.standing(name) : null;
    throw new SubmissionError(standing === 'DELETED' ? 'ACCOUNT_DELETED' : standing ? 'ACCOUNT_DELETING' : 'UNAUTHENTICATED');
  }

  /** A route that a person comes to with their browser. work gives [screen or address, cookies]. The screens are fixed names of the app. */
  const visit = (event, work) => async (request) => {
    let outcome = 'DONE';
    const [to, cookies] = await work(request).catch((fault) => {
      const error = fault.message === 'ACCOUNT_DELETING' ? new NotSignedIn('deleting') : fault; // the deletion has just started
      const why = error instanceof NotSignedIn ? error.why : 'failed';
      outcome = error instanceof NotSignedIn ? why.toUpperCase() : 'INTERNAL';
      return [`/#signin.${why}`, ['unavailable', 'busy'].includes(why) ? [] : [dropCookie('sign-in')]];
    });
    log({ event, status: 303, outcome });
    const response = new Response(null, { status: 303, headers: { location: to, 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' } });
    for (const cookie of cookies) response.headers.append('set-cookie', cookie);
    return response;
  };

  const change = (event, work) => respond(event, log, async (request) => {
    need(isFromTheApp(request, origin), 'NOT_FROM_THE_APP');
    return work(request);
  });

  const start = visit('sign-in', async (request) => {
    if (!google) throw new NotSignedIn('unavailable');
    if (!await limits.signIn(request)) throw new NotSignedIn('busy');
    await deletion.goOnAll(); // also for everybody, and it stops nobody's sign-in
    const now = clock();
    await db.batch(removeEnded(now));
    const { url, attempt } = await google.start();
    const until = now + SIGN_IN_LASTS;
    return [url, [setCookie('sign-in', [attempt.state, attempt.nonce, attempt.verifier, until].join('.'), Math.ceil(SIGN_IN_LASTS / 1000))]];
  });

  const comeBack = visit('sign-in-return', async (request) => {
    if (!google) throw new NotSignedIn('unavailable');
    const now = clock();
    await db.batch(removeEnded(now));
    const [state, nonce, verifier, until] = readCookie(request, 'sign-in').split('.');
    if (!(Number(until) > now)) throw new NotSignedIn('late');
    const sub = await google.finish(new URL(request.url).searchParams, { state, nonce, verifier });

    const [known] = await db.all('SELECT account_id, state FROM sign_in_identities JOIN accounts ON id = account_id WHERE sub = ?', sub);
    if (known?.state === 'DELETING') {
      await deletion.tryToGoOn(known.account_id);
      throw new NotSignedIn('deleting');
    }
    const token = newToken();
    const hash = await hashToken(token);
    // Whoever was signed in on this browser before is signed out, also if the next person is new.
    const endOld = ['DELETE FROM sessions WHERE token_hash = ?', await hashToken(readCookie(request, 'session'))];
    if (known) {
      await db.batch([endOld, ['INSERT INTO sessions (token_hash, account_id, created_day, renewed_day, ends_day) VALUES (?, ?, ?, ?, ?)', hash, known.account_id, ...daysFrom(now)]]);
      return ['/#home', [dropCookie('sign-in'), dropCookie('sign-up'), sessionCookie(token)]];
    }
    await db.batch([endOld, ['INSERT INTO started_sign_ups (token_hash, sub, ends_at) VALUES (?, ?, ?)', hash, sub, now + SIGN_UP_LASTS]]);
    return [`/#confirm.${nameOf(hash)}`, [dropCookie('sign-in'), dropCookie('session'), setCookie('sign-up', token, Math.ceil(SIGN_UP_LASTS / 1000))]];
  });

  const signUp = change('sign-up', async (request) => {
    const body = await readBody(request);
    const zone = knownZone(body.zone);
    const name = cleanName(body.name);
    need(body.adult === true && body.consent === true && zone && name && typeof body.for === 'string' && Object.keys(body).length === 5);

    const now = clock();
    const started = await hashToken(readCookie(request, 'sign-up'));
    need(body.for === nameOf(started), 'SIGN_UP_ENDED');
    const token = newToken();
    const hash = await hashToken(token);
    const accountId = newId();
    // Each step takes what it needs from the started sign-up, so if that has ended or is used up, none of them does anything.
    const from = 'FROM started_sign_ups WHERE token_hash = ? AND ends_at > ?';
    const endOld = [`DELETE FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 ${from})`, await hashToken(readCookie(request, 'session')), started, now];
    const endStarted = ['DELETE FROM started_sign_ups WHERE sub IN (SELECT sub FROM started_sign_ups WHERE token_hash = ? AND ends_at > ?)', started, now];
    try {
      await db.batch([
        endOld,
        [`INSERT INTO accounts (id, zone, created_at, ref, display_name) SELECT ?, ?, ?, ?, ? ${from}`, accountId, zone, now, await accountOf(nameOf(started)), name, started, now],
        [`INSERT INTO sign_in_identities (sub, account_id) SELECT sub, ? ${from}`, accountId, started, now],
        [`INSERT INTO adult_confirmations (account_id, confirmed_at, terms_version) SELECT ?, ?, ? ${from}`, accountId, now, TERMS_VERSION, started, now],
        [`INSERT INTO consents (account_id, agreed_at, words_version) SELECT ?, ?, ? ${from}`, accountId, now, CONSENT_VERSION, started, now],
        [`INSERT INTO sessions (token_hash, account_id, created_day, renewed_day, ends_day) SELECT ?, ?, ?, ?, ? ${from}`, hash, accountId, ...daysFrom(now), started, now],
        endStarted,
      ]);
    } catch (error) {
      if (!error.message.includes('sign_in_identities.sub')) throw error;
      // The same person has just made their account on another device. They are signed in to that one.
      await db.batch([
        endOld,
        [`INSERT INTO sessions (token_hash, account_id, created_day, renewed_day, ends_day) SELECT ?, i.account_id, ?, ?, ?
          FROM started_sign_ups u JOIN sign_in_identities i ON i.sub = u.sub WHERE u.token_hash = ? AND u.ends_at > ?`, hash, ...daysFrom(now), started, now],
        endStarted,
      ]);
    }
    const [made] = await db.all('SELECT 1 FROM sessions WHERE token_hash = ?', hash);
    need(made, 'SIGN_UP_ENDED');
    return { status: 201, outcome: 'SIGNED_UP', body: {}, cookies: [dropCookie('sign-up'), sessionCookie(token)] };
  });

  const underAge = change('sign-up-stopped', async (request) => {
    const { for: name } = await readBody(request);
    need(typeof name === 'string');
    // Every started sign-up of this person goes, also one of another device. The next person's stays, and so does their cookie.
    await db.batch([['DELETE FROM started_sign_ups WHERE sub IN (SELECT sub FROM started_sign_ups WHERE substr(token_hash, 1, 16) = ?)', name]]);
    const own = name === nameOf(await hashToken(readCookie(request, 'sign-up')));
    return { status: 200, outcome: 'STOPPED', body: {}, cookies: own ? [dropCookie('sign-up')] : [] };
  });

  /** Whether this account has agreed to the words that are asked now (#165). */
  const consented = async (accountId) => (await db.all('SELECT 1 FROM consents WHERE account_id = ? AND words_version = ? AND withdrawn_at IS NULL', accountId, CONSENT_VERSION)).length === 1;

  /** By an operator (#165 part 6). */
  const suspended = async (accountId) => (await db.all("SELECT 1 FROM measures WHERE account_id = ? AND kind = 'ACCOUNT_SUSPENDED' AND lifted_day IS NULL", accountId)).length > 0;
  const needNotSuspended = async (accountId) => need(!await suspended(accountId), 'ACCOUNT_SUSPENDED');

  // For who signed up before consent was asked for, or agreed to older words. What was agreed to before stays beside it.
  // Who is suspended can too: agreeing opens nothing for them, and is the only way to keep an account after taking consent back (#165).
  const agree = change('consent', async (request) => {
    const { id } = await namedSession(request) ?? await refuseSignedOut(request);
    need(await limits.account(id), 'TOO_MANY');
    const said = await readBody(request);
    need(said.agreed === true && Object.keys(said).length === 1);
    await db.batch([[`INSERT INTO consents (account_id, agreed_at, words_version) SELECT id, ?, ? FROM accounts WHERE id = ? AND state = 'ACTIVE'
      ON CONFLICT DO NOTHING`, clock(), CONSENT_VERSION, id]]);
    need(await consented(id), 'ACCOUNT_DELETING');
    return { status: 200, outcome: 'AGREED', body: {} };
  });

  /** For the app: whether there is anything to take back, and once it is taken back, when the account goes. */
  async function standing(accountId) {
    const [{ given, last }] = await db.all('SELECT count(*) - count(withdrawn_at) AS given, max(withdrawn_at) AS last FROM consents WHERE account_id = ?', accountId);
    return { can_withdraw: given > 0, ...(!given && last !== null && { deleted_after: new Date(last + DAYS_TO_AGREE_AGAIN * DAY).toISOString() }) };
  }

  // As easy as agreeing (#165 Q1, G-095). They leave every group at once, except one that would have no owner: they hand that one over or delete it.
  const takeBack = change('consent-withdraw', async (request) => {
    const { id } = await namedSession(request) ?? await refuseSignedOut(request);
    need(await limits.account(id), 'TOO_MANY');
    need(Object.keys(await readBody(request)).length === 0);
    await db.batch([
      ['UPDATE consents SET withdrawn_at = max(agreed_at, ?) WHERE account_id = ? AND withdrawn_at IS NULL', clock(), id],
      [`DELETE FROM group_members WHERE account_id = ? AND EXISTS (SELECT 1 FROM consents WHERE account_id = group_members.account_id)
        AND EXISTS (SELECT 1 FROM group_members o WHERE o.group_id = group_members.group_id AND o.role = 'OWNER' AND o.account_id <> group_members.account_id)`, id],
    ]);
    const { deleted_after: until } = await standing(id);
    need(until); // there was nothing to take back
    return { status: 200, outcome: 'WITHDRAWN', body: { deleted_after: until } };
  });

  // The app asks this when it is opened, which renews the session.
  const whoAmI = respond('session', log, async (request) => {
    const now = clock();
    const session = await findSession(request, now) ?? await refuseSignedOut(request);
    const [today, , ends] = daysFrom(now);
    const renew = session.renewed_day < today;
    if (renew) await db.batch([['UPDATE sessions SET renewed_day = ?, ends_day = ? WHERE token_hash = ?', today, ends, session.hash]]);
    return { status: 200, outcome: renew ? 'RENEWED' : 'SIGNED_IN', body: { ...about, account: session.ref, zone: session.zone, name: session.display_name, consented: await consented(session.id), ...await standing(session.id), ...(await suspended(session.id) && { suspended: true }) }, cookies: renew ? [sessionCookie(session.token)] : [] };
  });

  const rename = change('name', async (request) => {
    const { id } = await namedSession(request) ?? await refuseSignedOut(request);
    need(await limits.account(id), 'TOO_MANY');
    await needNotSuspended(id);
    const body = await readBody(request);
    const name = cleanName(body.name);
    need(name && Object.keys(body).length === 1);
    await db.batch([["UPDATE accounts SET display_name = ? WHERE id = ? AND state = 'ACTIVE'", name, id]]);
    need((await db.all("SELECT 1 FROM accounts WHERE id = ? AND state = 'ACTIVE'", id)).length, 'ACCOUNT_DELETING');
    return { status: 200, outcome: 'RENAMED', body: { name } };
  });

  // Signing out is never limited: it only takes sessions away, and somebody else may use the device next.
  const signOut = change('sign-out', async (request) => {
    const session = await namedSession(request);
    if (session) await db.batch([['DELETE FROM sessions WHERE token_hash = ?', session.hash]]);
    return { status: 200, outcome: 'SIGNED_OUT', body: {}, cookies: [dropCookie('session')] };
  });

  const signOutEverywhere = change('sign-out-everywhere', async (request) => {
    const session = await namedSession(request) ?? await refuseSignedOut(request);
    await db.batch([['DELETE FROM sessions WHERE account_id = ?', session.id]]);
    return { status: 200, outcome: 'SIGNED_OUT', body: {}, cookies: [dropCookie('session')] };
  });

  // Whoever holds an open session can do this. The first step can't be taken back; the rest is gone on with if it stops here.
  const deleteAccount = change('delete-account', async (request) => {
    const { id } = await namedSession(request) ?? await refuseSignedOut(request);
    need(await limits.account(id), 'TOO_MANY');
    await deletion.begin(id);
    need(await deletion.tryToGoOn(id) === 'DELETED', 'ACCOUNT_DELETING');
    return { status: 200, outcome: 'DELETED', body: {}, cookies: [dropCookie('session')] };
  });

  async function principal(request) {
    const session = await findSession(request, clock());
    return session && names(request, session) ? { accountId: session.id } : refuseSignedOut(request);
  }

  return {
    principal,
    consented,
    needNotSuspended,
    async changer(request) {
      const who = await principal(request);
      need(await limits.account(who.accountId), 'TOO_MANY');
      return who;
    },
    clean: () => db.batch(removeEnded(clock())),
    routes: {
      'GET /v1/sign-in': start,
      'GET /v1/sign-in/return': comeBack,
      'POST /v1/sign-up': signUp,
      'POST /v1/sign-up/under-18': underAge,
      'GET /v1/session': whoAmI,
      'POST /v1/me/name': rename,
      'POST /v1/consent': agree,
      'POST /v1/consent/withdraw': takeBack,
      'POST /v1/sign-out': signOut,
      'POST /v1/sign-out/everywhere': signOutEverywhere,
      'POST /v1/me/delete': deleteAccount,
    },
  };
}
