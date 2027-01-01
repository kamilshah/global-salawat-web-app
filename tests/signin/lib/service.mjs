// The sign-in routes on a local SQLite database with the made-up Google, and people with browsers that keep cookies. Not
// Cloudflare D1, and not the real Google. Synthetic data only.
import { DatabaseSync } from 'node:sqlite';
import { localDatabase } from '../../../src/db/local.mjs';
import { migrate } from '../../../src/db/migrate.mjs';
import { CLIENT, startMadeUpGoogle } from '../../../src/local/made-up-google.mjs';
import { createGoogle } from '../../../src/signin/google.mjs';
import { createSignIn } from '../../../src/signin/handler.mjs';
import { createDeletion } from '../../../src/deletion/steps.mjs';
import { JOURNAL_MIGRATIONS, MIGRATIONS } from '../../db/lib/database.mjs';

export const NOW = Date.now(); // the ID token is checked against the clock of the machine
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
export const ORIGIN = 'https://example.com';
export const GROUP_SETTINGS = { MAX_GROUPS: 3, MAX_MEMBERS: 4, MAX_LINKS: 2, MAX_PUBLIC_GROUPS: 2, MAX_REPORTS: 3, WORDS_VERSION: 'made-up-1', MAX_BODY_BYTES: 1000, MAX_TEXT_BODY_BYTES: 5000 };
export const TEST_SETTINGS = { SIGN_IN_LASTS: 10 * MINUTE, SIGN_UP_LASTS: 15 * MINUTE, TERMS_VERSION: 'made-up-1', CONSENT_VERSION: 'made-up-consent-1', MAX_BODY_BYTES: 1000 };
const TABLES = ['accounts', 'sign_in_identities', 'adult_confirmations', 'consents', 'sessions', 'started_sign_ups'];

export function openDatabase(path = ':memory:', migrations = MIGRATIONS) {
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA busy_timeout = 0');
  migrate(sqlite, migrations);
  return sqlite;
}

export async function service(t, { sqlite = openDatabase(), journal = openDatabase(':memory:', JOURNAL_MIGRATIONS), wrap = (db) => db, google, settings = {}, create = createSignIn, ...more } = {}) {
  const clock = { now: NOW };
  const logs = [];
  const madeUp = await startMadeUpGoogle({ redirectUri: `${ORIGIN}/v1/sign-in/return` });
  t.after(madeUp.close);
  const [db, log] = [wrap(localDatabase(sqlite), 'main'), (entry) => logs.push(entry)];
  const deletion = createDeletion({ db, journal: wrap(localDatabase(journal), 'journal'), clock: () => clock.now, log, rows: 2 });
  const { routes, principal, clean } = create({
    db, deletion, clock: () => clock.now, origin: ORIGIN, log, settings: { ...TEST_SETTINGS, ...settings },
    google: google === undefined ? createGoogle({ ...CLIENT, redirectUri: `${ORIGIN}/v1/sign-in/return`, madeUp: madeUp.url }) : google,
    about: { test: true }, groupSettings: GROUP_SETTINGS, ...more,
  });
  const rows = () => Object.fromEntries(TABLES.map((name) => [name, sqlite.prepare(`SELECT * FROM ${name} ORDER BY 1`).all().map((r) => ({ ...r }))]));

  /** Somebody's browser: it keeps cookies as a browser does, as long as they last. */
  function browser() {
    const jar = new Map();
    let shown = ''; // the started sign-up that the 18+ screen of this browser is about
    const cookies = () => [...jar].filter(([, c]) => c.until > clock.now).map(([name, c]) => `${name}=${c.value}`).join('; ');
    async function ask(route, { headers = {}, body, query = '' } = {}) {
      const [method, path] = route.split(' ');
      const all = new Headers({ cookie: cookies(), ...(method === 'POST' && { origin: ORIGIN, 'content-type': 'application/json' }) });
      for (const [name, value] of Object.entries(headers)) if (value === null) all.delete(name); else all.set(name, value);
      const response = await routes[route](new Request(`${ORIGIN}${path}${query}`, { method, headers: all, ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body ?? {}) }) }));
      const set = response.headers.getSetCookie();
      for (const line of set) {
        const [, name, value, seconds] = /^([^=]+)=([^;]*); Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=(\d+)$/.exec(line);
        jar.set(name, { value, until: clock.now + Number(seconds) * 1000 });
      }
      const text = await response.text();
      return { status: response.status, to: response.headers.get('location'), set, text, body: text ? JSON.parse(text) : null, headers: response.headers };
    }
    /** Presses Sign in and gives the links on the page of Google, as addresses back to the app: { 'Made-up person 1', ..., Cancel }. */
    async function atGoogle() {
      const { to } = await ask('GET /v1/sign-in');
      const page = await (await fetch(to)).text();
      return Object.fromEntries([...page.matchAll(/<a href="([^"]+)">([^<]+)</g)].map(([, href, name]) => [name, new URL(href.replaceAll('&amp;', '&')).search]));
    }
    async function comeBack(query) {
      const back = await ask('GET /v1/sign-in/return', { query });
      const [to, name] = back.to.split('/#confirm.');
      if (name) shown = name;
      return { ...back, to: name ? '/#confirm' : to };
    }
    const choose = async (n) => comeBack((await atGoogle())[`Made-up person ${n}`]);
    /** body: besides the name of the started sign-up. */
    const agree = (body = { adult: true, consent: true, zone: 'Europe/London', name: 'Blue Lantern' }) => ask('POST /v1/sign-up', { body: body?.constructor === Object ? { for: shown, ...body } : body });
    const tooYoung = () => ask('POST /v1/sign-up/under-18', { body: { for: shown } });
    /** A second tab, with the same cookies, that shows another screen. */
    const leaveOpen = () => { const name = shown; return { agree: () => ask('POST /v1/sign-up', { body: { for: name, adult: true, consent: true, zone: 'Asia/Karachi', name: 'Blue Lantern' } }), tooYoung: () => ask('POST /v1/sign-up/under-18', { body: { for: name } }) }; };
    /** All of it: a person who is new or known ends up signed in. Gives what the app is told of them. */
    async function signIn(n = 1) {
      if ((await choose(n)).to === '/#confirm') await agree();
      return (await ask('GET /v1/session')).body;
    }
    /** The account that the cookies of this browser open, whichever it is, or null. */
    async function signedInAs() {
      for (const { ref } of rows().accounts) {
        const found = await principal(new Request(ORIGIN, { headers: { cookie: cookies(), 'x-account': ref } })).catch(() => null);
        if (found) return found;
      }
      return null;
    }
    return { jar, cookies, ask, atGoogle, comeBack, choose, agree, tooYoung, leaveOpen, signIn, principal: signedInAs };
  }
  return { sqlite, journal, deletion, clock, logs, madeUp, routes, rows, browser, clean };
}
