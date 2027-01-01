// A real page for the app tests: the built app and the local server, opened in the Chromium or Chrome already on the machine
// and driven from outside through the browser's own control port (DevTools protocol). The app has no switches for tests.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { SIGN_IN_SETTINGS } from '../../../src/local/test-values.mjs';
import { startLocal } from '../../../src/local/server.mjs';
import { ALONE } from '../../client/lib/chromium.mjs';

export const NOW = Date.parse('2027-01-31T10:00:00.000Z');
const PATIENCE = Number(process.env.APP_TEST_PATIENCE ?? 10_000);

/** One part of a file. The removal tests name the one that must notice, so that they need not wait for the others. */
export const only = (t, name, run) => (name.startsWith(process.env.APP_TEST_ONLY ?? '') ? t.test(name, run) : null);

/**
 * For open({ before }): the clock of the device, starting at an instant. page.moveClock(ms) moves it later. Timers are not touched.
 */
export const deviceClock = (start) => `{ const Real = Date; let off = ${start} - Real.now();
  globalThis.moveDeviceClock = (ms) => { off += ms; };
  globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } }; }`;

/** Gives the first true answer of look(), or fails with what it last gave. */
export async function until(look, what, ms = PATIENCE) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await look();
    if (last) return last;
    await sleep(20);
  }
  throw new Error(`waited too long for: ${what}`);
}

/** The same promise, but it fails if it takes too long, and says which one it was: a test must never hang without a word. */
function within(promise, what, ms = 3 * PATIENCE) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms: ${what}`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** more: for the build, such as define. */
export async function buildApp(more = {}) {
  const dist = mkdtempSync(join(tmpdir(), 'app-dist-'));
  await build({ configFile: fileURLToPath(new URL('../../../vite.config.mjs', import.meta.url)), logLevel: 'error', ...more, build: { outDir: dist } });
  return { dist, remove: () => rmSync(dist, { recursive: true, force: true }) };
}

/** The made-up person that most tests are about. account: what the app is told, not the id in the database. */
export const PERSON = { id: 'made-up-account-1', account: 'made-up-person', zone: 'Europe/London', name: 'Blue Lantern' };
const TOKEN = 'made-up-session-of-person-1';
const cookiesOf = new Map(); // the address of a server: the cookie that a browser starts with there

/**
 * A local server with its own empty database and a clock that the test moves. PERSON is signed in: headers are theirs, for what
 * another device of theirs does, and a browser opened there has their cookie. signedIn: false leaves the database empty.
 */
export async function serve(dist, { signedIn = true, ...more } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  const clock = { now: NOW };
  const server = await startLocal({ dist, sqlite, journal: new DatabaseSync(':memory:'), port: 0, clock: () => clock.now, env: {}, ...more });
  const cookie = { name: '__Host-session', value: TOKEN, url: server.url, path: '/', secure: true, httpOnly: true, sameSite: 'Lax' };
  /** Makes the session of PERSON. After it has ended, a browser that is given the cookie is signed in again. */
  const startSession = () => {
    const day = new Date(NOW).toISOString().slice(0, 10);
    sqlite.prepare('INSERT INTO sessions (token_hash, account_id, created_day, renewed_day, ends_day) VALUES (?, ?, ?, ?, ?)').run(createHash('sha256').update(TOKEN).digest('hex'), PERSON.id, day, day, '2028-03-06');
  };
  if (signedIn) {
    sqlite.prepare('INSERT INTO accounts (id, zone, created_at, ref, display_name) VALUES (?, ?, ?, ?, ?)').run(PERSON.id, PERSON.zone, NOW, PERSON.account, PERSON.name);
    sqlite.prepare('INSERT INTO consents (account_id, agreed_at, words_version) VALUES (?, ?, ?)').run(PERSON.id, NOW, SIGN_IN_SETTINGS.CONSENT_VERSION);
    startSession();
    cookiesOf.set(server.url, cookie);
  }
  const headers = { origin: server.url, 'content-type': 'application/json', cookie: `__Host-session=${TOKEN}`, 'x-account': PERSON.account };
  return { ...server, sqlite, clock, headers, cookie, startSession };
}

// Whether a click there reaches this control, and not the menu that lies over it. If not, it is moved to the middle first.
const HIT = "function (x, y) { const at = document.elementFromPoint(x, y); if (this.contains(at)) return true; this.scrollIntoView({ block: 'center' }); return false; }";

/** One browser. Each open() is a new person's browser: nothing is shared with the others. */
export async function chrome(binary, patience = 3 * PATIENCE) {
  let end = () => {};
  // A browser that does not start in time is ended too: left alone, it would keep the test run open for ever.
  try { return await start(binary, patience, (ending) => { end = ending; }); } catch (error) { await end(); throw error; }
}

async function start(binary, patience, onEnd) {
  const profile = mkdtempSync(join(tmpdir(), 'app-browser-'));
  const child = spawn(binary, ['--headless', '--no-sandbox', '--disable-gpu', '--no-first-run', ...ALONE, '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  const closed = new Promise((resolve) => { child.on('close', resolve); });
  let socket;
  async function close() {
    socket?.close();
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it has already ended */ }
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  onEnd(close);
  const file = join(profile, 'DevToolsActivePort');
  const [port, path] = await until(() => existsSync(file) && /^\d+\n\S+/.test(readFileSync(file, 'utf8')) && readFileSync(file, 'utf8').split('\n'), 'the browser to start', patience);
  socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await within(new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; }), 'the control port');

  let id = 0;
  const waiting = new Map();
  const listeners = new Set();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach((listen) => listen(message));
    const { resolve, reject, method } = waiting.get(message.id);
    waiting.delete(message.id);
    return message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result);
  };
  const call = (method, params = {}, sessionId = undefined) => within(new Promise((resolve, reject) => {
    waiting.set(id += 1, { resolve, reject, method });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  }), `${method} ${JSON.stringify(params).slice(0, 200)}`);

  async function open(url, { width = 390, height = 844, dark = false, before = '' } = {}) {
    const { browserContextId } = await call('Target.createBrowserContext');
    const cookie = cookiesOf.get(new URL(url).origin);
    if (cookie) await call('Storage.setCookies', { browserContextId, cookies: [cookie] });
    const tab = () => openTab(url, { width, height, dark, before, browserContextId });
    const page = await tab();
    return { ...page, tab };
  }

  async function openTab(url, { width, height, dark, before, browserContextId }) {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => call(method, params, sessionId);
    const asked = []; // every address the page asked for
    let rule = null; // what happens to a request of the page: see page.meet
    const said = []; // everything the page logged, and every error nobody caught
    listeners.add(({ sessionId: from, method, params }) => {
      if (from !== sessionId) return;
      if (method === 'Fetch.requestPaused') {
        const { requestId, responseStatusCode } = params;
        const back = responseStatusCode !== undefined;
        const [act, more] = back && rule === 'lose the answer' ? ['Fetch.failRequest', { errorReason: 'ConnectionReset' }]
          : back && rule ? ['Fetch.fulfillRequest', { responseCode: rule.status, body: Buffer.from(JSON.stringify(rule.body)).toString('base64') }] : ['Fetch.continueRequest', {}];
        send(act, { requestId, ...more }).catch(() => {}); // the rule may have ended meanwhile, which lets the request go on
      }
      if (method === 'Network.requestWillBeSent') asked.push(params.request.url);
      if (method === 'Runtime.consoleAPICalled') said.push(params.args.map((a) => a.value ?? a.description).join(' '));
      if (method === 'Log.entryAdded') said.push(params.entry.text); // also a breach of the page policy
      if (method === 'Runtime.exceptionThrown') said.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    });
    for (const domain of ['Page', 'Runtime', 'Network', 'DOM', 'Accessibility', 'Log']) await send(`${domain}.enable`);
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }); // each page is as if in front, also with others open
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });

    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const text = () => evaluate('document.body?.innerText ?? ""');
    /** The controls and headings as assistive technology is told of them: [{ role, name, ... }]. */
    const tree = async () => (await send('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored)
      .map((n) => ({ role: n.role?.value, name: n.name?.value ?? '', node: n.backendDOMNodeId, ...Object.fromEntries((n.properties ?? []).map((p) => [p.name, p.value.value])) }));
    /** A failure says what was on the page: a rare one can't be asked again. */
    const telling = async (error) => { throw new Error(`${error.message}; the page at ${await evaluate('location.hash')} says: ${await text()}`); };
    const find = (role, name) => until(async () => (await tree()).find((n) => n.role === role && (name instanceof RegExp ? name.test(n.name) : n.name === name)), `${role} "${name}"`).catch(telling);
    const page = {
      asked, said, send, evaluate, text, tree, find,
      shows: (words) => until(async () => (words instanceof RegExp ? words.test(await text()) : (await text()).includes(words)), `the words "${words}"`).catch(telling),
      /** A real click in the middle of a control, found by its role and name. second: as the second click of a double press. */
      async click(role, name, { times = 1, double = false, second = false } = {}) {
        // Where it is once it stands still. If the screen draws it anew meanwhile, it is looked for again.
        let q;
        await until(async () => {
          const { node } = await find(role, name);
          const where = async () => (await send('DOM.getBoxModel', { backendNodeId: node })).model.content;
          try {
            await send('DOM.scrollIntoViewIfNeeded', { backendNodeId: node });
            const before = await where();
            await sleep(40); // not a frame of the page: a tab behind another one gets none
            q = await where();
            const { object } = await send('DOM.resolveNode', { backendNodeId: node });
            const { result } = await send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: HIT, arguments: [{ value: (q[0] + q[4]) / 2 }, { value: (q[1] + q[5]) / 2 }], returnByValue: true });
            return String(q) === String(before) && result.value;
          } catch {
            return false;
          }
        }, `${name} to stand still`);
        const at = { x: (q[0] + q[4]) / 2, y: (q[1] + q[5]) / 2, button: 'left' };
        // Sent without waiting in between, as fast as the browser takes them.
        const all = [];
        for (let n = 1; n <= times; n += 1) for (const type of ['mousePressed', 'mouseReleased']) all.push(send('Input.dispatchMouseEvent', { type, ...at, clickCount: second ? 2 : double ? n : 1 }));
        await Promise.all(all);
      },
      async key(key, more = {}) {
        const code = { Tab: 9, Enter: 13, Escape: 27, ' ': 32 }[key];
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, text: { Enter: '\r', ' ': ' ' }[key], ...more });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code });
      },
      offline: (offline) => send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
      /**
       * What the page meets when it sends to a path: 'lose the answer' (the server has it, the page never hears), { status, body }
       * in place of the server's answer, or null for nothing special.
       */
      async meet(path, next) {
        rule = next;
        await send(next ? 'Fetch.enable' : 'Fetch.disable', next ? { patterns: [{ urlPattern: `*${path}`, requestStage: 'Response' }] } : {});
      },
      moveClock: (ms) => evaluate(`moveDeviceClock(${ms})`),
      type: (text) => send('Input.insertText', { text }),
      block: (...urls) => send('Network.setBlockedURLs', { urls }),
      /** The person goes to another app and comes back. */
      async lookAway() { await evaluate(`Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))`); },
      async lookBack() { await evaluate(`delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange'))`); },
      reload: () => send('Page.reload'),
      close: () => call('Target.closeTarget', { targetId }),
      picture: async () => Buffer.from((await send('Page.captureScreenshot', { captureBeyondViewport: true })).data, 'base64'),
    };
    await send('Page.navigate', { url });
    return page;
  }

  return { open, close };
}
