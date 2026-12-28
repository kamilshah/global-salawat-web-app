// The routes for signing in, signing up and signing out, and who a request comes from (#112). No rate limit and no bot check
// yet, so no route may be exposed to a network.
import { respond } from '../submissions/accept.mjs';
import { SubmissionError } from '../submissions/errors.mjs';
import { readText } from '../submissions/request.mjs';
import { dropCookie, hashToken, newToken, readCookie, setCookie } from './cookies.mjs';
import { isFromTheApp } from './from-the-app.mjs';
import { NotSignedIn } from './google.mjs';
import { accountOf, nameOf } from './name.mjs';

const DAY = 86_400_000;
const SESSION_DAYS = 400; // G-061
const SETTINGS = ['SIGN_IN_LASTS', 'SIGN_UP_LASTS', 'TERMS_VERSION', 'MAX_BODY_BYTES'];
const ZONE = /^[A-Za-z][\w+-]*(\/[\w+-]+)*$/;

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const need = (ok, code = 'VALIDATION_FAILED') => { if (!ok) throw new SubmissionError(code); };

/** No value is approved, so each one must be given: times in milliseconds, and the version of the terms that people see. */
function check(settings) {
  for (const name of Object.keys(settings)) if (!SETTINGS.includes(name)) throw new Error(`unknown setting: ${name}`);
  for (const name of SETTINGS) {
    const value = settings[name];
    const right = name === 'TERMS_VERSION' ? typeof value === 'string' && value !== '' && value !== '[TBD]' : Number.isSafeInteger(value) && value > 0;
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
 * Gives { routes, principal }. principal(request): { accountId }, or null if nobody is signed in or the app names another account.
 */
export function createSignIn({ db, clock, google, origin, settings, log, about = {}, newId = () => crypto.randomUUID() }) {
  const { SIGN_IN_LASTS, SIGN_UP_LASTS, TERMS_VERSION, MAX_BODY_BYTES } = check(settings);

  // The 18+ screen names the sign-up that it is about, or one left open in a tab would answer for the next new person. The name
  // is the start of the hash, which signs nobody in, and it is on the page only, never in an address that is asked for.
  async function readBody(request) {
    try {
      return JSON.parse(await readText(request, MAX_BODY_BYTES)) ?? {};
    } catch {
      return need(false);
    }
  }

  // Nothing else removes what has ended, so each sign-in does it for everybody. A clean-up by the clock comes with hosting.
  const removeEnded = (now) => [['DELETE FROM sessions WHERE ends_day <= ?', utcDay(now)], ['DELETE FROM started_sign_ups WHERE ends_at <= ?', now]];

  const sessionCookie = (token) => setCookie('session', token, SESSION_DAYS * DAY / 1000);
  const daysFrom = (now) => [utcDay(now), utcDay(now), utcDay(now + SESSION_DAYS * DAY)];

  async function findSession(request, now) {
    const token = readCookie(request, 'session');
    if (!token) return null;
    const hash = await hashToken(token);
    const [found] = await db.all(`SELECT s.renewed_day, a.id, a.zone, a.ref FROM sessions s JOIN accounts a ON a.id = s.account_id
      WHERE s.token_hash = ? AND s.ends_day > ?`, hash, utcDay(now));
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

  /** A route that a person comes to with their browser. work gives [screen or address, cookies]. The screens are fixed names of the app. */
  const visit = (event, work) => async (request) => {
    let outcome = 'DONE';
    const [to, cookies] = await work(request).catch((error) => {
      const why = error instanceof NotSignedIn ? error.why : 'failed';
      outcome = error instanceof NotSignedIn ? why.toUpperCase() : 'INTERNAL';
      return [`/#signin.${why}`, why === 'unavailable' ? [] : [dropCookie('sign-in')]];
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

  const start = visit('sign-in', async () => {
    if (!google) throw new NotSignedIn('unavailable');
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

    const [known] = await db.all('SELECT account_id FROM sign_in_identities WHERE sub = ?', sub);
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
    need(body.adult === true && zone && typeof body.for === 'string' && Object.keys(body).length === 3);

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
        [`INSERT INTO accounts (id, zone, created_at, ref) SELECT ?, ?, ?, ? ${from}`, accountId, zone, now, await accountOf(nameOf(started)), started, now],
        [`INSERT INTO sign_in_identities (sub, account_id) SELECT sub, ? ${from}`, accountId, started, now],
        [`INSERT INTO adult_confirmations (account_id, confirmed_at, terms_version) SELECT ?, ?, ? ${from}`, accountId, now, TERMS_VERSION, started, now],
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

  // The app asks this when it is opened, which renews the session.
  const whoAmI = respond('session', log, async (request) => {
    const now = clock();
    const session = await findSession(request, now);
    need(session, 'UNAUTHENTICATED');
    const [today, , ends] = daysFrom(now);
    const renew = session.renewed_day < today;
    if (renew) await db.batch([['UPDATE sessions SET renewed_day = ?, ends_day = ? WHERE token_hash = ?', today, ends, session.hash]]);
    return { status: 200, outcome: renew ? 'RENEWED' : 'SIGNED_IN', body: { ...about, account: session.ref, zone: session.zone }, cookies: renew ? [sessionCookie(session.token)] : [] };
  });

  const signOut = change('sign-out', async (request) => {
    const session = await namedSession(request);
    if (session) await db.batch([['DELETE FROM sessions WHERE token_hash = ?', session.hash]]);
    return { status: 200, outcome: 'SIGNED_OUT', body: {}, cookies: [dropCookie('session')] };
  });

  const signOutEverywhere = change('sign-out-everywhere', async (request) => {
    const session = await namedSession(request);
    need(session, 'UNAUTHENTICATED');
    await db.batch([['DELETE FROM sessions WHERE account_id = ?', session.id]]);
    return { status: 200, outcome: 'SIGNED_OUT', body: {}, cookies: [dropCookie('session')] };
  });

  return {
    routes: {
      'GET /v1/sign-in': start,
      'GET /v1/sign-in/return': comeBack,
      'POST /v1/sign-up': signUp,
      'POST /v1/sign-up/under-18': underAge,
      'GET /v1/session': whoAmI,
      'POST /v1/sign-out': signOut,
      'POST /v1/sign-out/everywhere': signOutEverywhere,
    },
    async principal(request) {
      const session = await findSession(request, clock());
      return session && names(request, session) ? { accountId: session.id } : null;
    },
  };
}
