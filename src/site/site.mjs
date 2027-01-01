// The private test site (#129): the whole app behind one code, with made-up people only. Never the public app: everybody who has the
// code can sign in as any of its people.
import { createDeletion } from '../deletion/steps.mjs';
import { createGroupFigures } from '../groups/figures.mjs';
import { ABOUT, ADDITION_BATCH_SETTINGS, ADDITION_SETTINGS, ADDITION_WORDS, BATCH_SETTINGS, COUNT_SETTINGS, DELETE_CHUNK_ROWS, GROUP_FIGURE_SETTINGS, GROUP_SETTINGS, SIGN_IN_SETTINGS, SITE_PUB_INTERVAL, TOTAL_SETTINGS } from '../local/test-values.mjs';
import { HEADERS } from '../page-policy.mjs';
import { createRoutes } from '../routes.mjs';
import { createOpenId } from '../signin/openid.mjs';
import { respond } from '../submissions/accept.mjs';
import { SubmissionError } from '../submissions/errors.mjs';
import { createPublicTotal } from '../total/batch.mjs';
import { createGate } from './gate.mjs';
import { createMadeUpGoogle } from './made-up-google.mjs';

const NO_LIMITS = { account: async () => true, signIn: async () => true };

const FORM = '<form method="post" action="/gate"><p><label for="code">Code</label></p><p><input id="code" name="code" autocomplete="off" autocapitalize="none" spellcheck="false" required></p><p><button>Open the test site</button></p></form><p>If you came by an invitation to a group, open its link again after that.</p>';
const html = (status, body, headers = {}) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>Global Salawat test site</title>${body}</html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', ...headers } });
const askForCode = (status, why = '') => html(status, `<h1>Global Salawat test site</h1><p>This is a private test with made-up people and counts. Enter the code that you were given.</p>${why && `<p role="alert">${why}</p>`}${FORM}`,
  { 'content-security-policy': HEADERS['content-security-policy'].replace("form-action 'none'", "form-action 'self'") }); // the only page with a form

/**
 * db, journal: the two databases. files(request): the built app. code: the shared code. open: false closes the site. limits: as for
 * createRoutes. withoutAccount: whether people count without an account. log(entry): fixed names only. Gives { fetch, tick }. tick(): what the timer does; it never throws.
 */
export function createSite({ db, journal, files, code, open, groupKinds, withoutAccount, limits = NO_LIMITS, log, clock = Date.now }) {
  const gate = createGate({ code, clock });
  const figures = createGroupFigures({ db, clock, log, settings: { ...GROUP_FIGURE_SETTINGS, PUB_INTERVAL: SITE_PUB_INTERVAL } });
  const deletion = createDeletion({ db, journal, clock, log, rows: DELETE_CHUNK_ROWS });
  const refuse = (name) => respond('site', log, async () => { throw new SubmissionError(name); });
  const wantsPage = (request) => request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html');
  const tell = (event, status, outcome, response) => { log({ event, status, outcome }); return response; };

  async function enter(request) {
    if (!await limits.signIn(request)) return tell('gate', 429, 'TOO_MANY', askForCode(429, 'Too many tries. Please wait a minute.'));
    const cookie = await gate.enter(request);
    if (!cookie) return tell('gate', 401, 'WRONG', askForCode(401, 'That isn’t the code. Please try again.'));
    return tell('gate', 303, 'ENTERED', new Response(null, { status: 303, headers: { location: '/', 'set-cookie': cookie, 'cache-control': 'private, no-store' } }));
  }

  async function answer(request) {
    const { origin, pathname, searchParams } = new URL(request.url);
    const key = `${request.method} ${pathname}`;
    if (key === 'POST /gate') return enter(request);
    // The app asks in the background, and is told in its own way. Anything that a person opens shows the page for the code.
    if (!await gate.letsIn(request)) return wantsPage(request) ? askForCode(401) : refuse('LOCKED')(request);

    const ofServer = pathname.startsWith('/v1/') || pathname.startsWith('/made-up-google/');
    if (!ofServer) return files(request);
    if (!open) return wantsPage(request) ? html(503, '<h1>Global Salawat test site</h1><p>The test site is closed for now. What you counted is kept on your device.</p>') : refuse('CLOSED')(request);

    const madeUp = createMadeUpGoogle({ origin, secret: code, clock });
    if (key === 'GET /made-up-google/auth') {
      const page = await madeUp.page(searchParams);
      return page ? html(200, page) : html(400, '<p>Not a request that Google would take.</p>');
    }
    const { routes } = createRoutes({ ...services, deletion, limits, origin, google: createOpenId(madeUp.openId) });
    return Object.hasOwn(routes, key) ? routes[key](request) : refuse('NOT_FOUND')(request);
  }
  const services = { db, clock, log, settings: SIGN_IN_SETTINGS, countSettings: COUNT_SETTINGS, totalSettings: TOTAL_SETTINGS, groupSettings: GROUP_SETTINGS, groupKinds, withoutAccount, additionSettings: ADDITION_SETTINGS, additionWords: ADDITION_WORDS, about: ABOUT };

  return {
    async fetch(request) {
      const given = await answer(request).catch(() => refuse('INTERNAL')(request));
      const response = new Response(given.body, given);
      for (const [name, value] of Object.entries(HEADERS)) if (!response.headers.has(name)) response.headers.set(name, value);
      response.headers.set('x-robots-tag', 'noindex, nofollow');
      // A file may stay in the browser, but is asked for again each time, so that a locked site shows nothing.
      if (!response.headers.get('cache-control')?.startsWith('private')) response.headers.set('cache-control', 'private, no-cache');
      return response;
    },

    async tick() {
      const step = (event, work) => work().catch(() => log({ event, outcome: 'STOPPED' }));
      // After a restore: the journal knows who was deleted since. Nothing else may run before that has ended.
      if (!open) return step('delete-again', async () => { await deletion.deleteAgain(); await figures.clear(); log({ event: 'delete-again', outcome: 'DONE' }); });
      await step('clean-up', createRoutes({ ...services, deletion, origin: '', google: null }).clean);
      await deletion.goOnAll();
      await step('group-totals', () => figures.run());
      return step('public-total', () => createPublicTotal({ db, clock, log, settings: withoutAccount === true ? ADDITION_BATCH_SETTINGS : { ...BATCH_SETTINGS, PUB_INTERVAL: SITE_PUB_INTERVAL } }).run());
    },
  };
}
