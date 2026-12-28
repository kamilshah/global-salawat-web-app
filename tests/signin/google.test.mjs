// Where sign-in goes, and what the made-up Google is allowed to be (#112).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { CLIENT, startMadeUpGoogle } from '../../src/local/made-up-google.mjs';
import { createGoogle } from '../../src/signin/google.mjs';

const redirectUri = 'https://example.com/v1/sign-in/return';

test('Google’s addresses are fixed and HTTPS, for the page and for the token', async (t) => {
  const google = createGoogle({ ...CLIENT, redirectUri });
  const { url, attempt } = await google.start();
  assert.equal(url.split('?')[0], 'https://accounts.google.com/o/oauth2/v2/auth');
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (address, init) => { asked.push([String(address), init.method, init.redirect]); return new Response(null, { status: 503 }); });
  await assert.rejects(google.finish(new URLSearchParams({ state: attempt.state, code: 'x' }), attempt), { why: 'unreachable' });
  assert.deepEqual(asked, [['https://oauth2.googleapis.com/token', 'POST', 'manual']]);
});

test('no other address is taken, except this computer’s own for the made-up Google', () => {
  for (const madeUp of ['http://accounts.google.com', 'https://example.com', 'http://example.com:80', 'http://127.0.0.1.example.com:80', 'http://localhost:80', 'http://127.0.0.1:80/x', '', undefined]) {
    if (madeUp !== undefined) assert.throws(() => createGoogle({ ...CLIENT, redirectUri, madeUp }), /only on this computer/, madeUp);
  }
  assert.ok(createGoogle({ ...CLIENT, redirectUri, madeUp: 'http://127.0.0.1:80' }));
});

test('without an id and a secret there is no Google', () => {
  for (const missing of [{ clientId: '' }, { clientId: undefined }, { clientSecret: '' }, { clientSecret: undefined }]) assert.equal(createGoogle({ ...CLIENT, redirectUri, ...missing }), null);
});

test('an answer that never comes counts as unreachable after a while', async (t) => {
  t.mock.method(globalThis, 'fetch', (address, { signal }) => new Promise((resolve, reject) => { signal?.addEventListener('abort', () => reject(signal.reason)); }));
  const google = createGoogle({ ...CLIENT, redirectUri, patience: 20 });
  const { attempt } = await google.start();
  let timer;
  const tooLong = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('still waiting')), 1000); });
  t.after(() => clearTimeout(timer));
  await assert.rejects(Promise.race([google.finish(new URLSearchParams({ state: attempt.state, code: 'x' }), attempt), tooLong]), { why: 'unreachable' });
});

test('each start has its own state, nonce and secret', async () => {
  const google = createGoogle({ ...CLIENT, redirectUri });
  const all = (await Promise.all([google.start(), google.start(), google.start()])).flatMap(({ attempt }) => Object.values(attempt));
  assert.equal(new Set(all).size, 9);
  assert.ok(all.every((v) => /^[\w-]{43}$/.test(v)));
});

test('the made-up Google never runs as production, and only the local start and the tests know it', async (t) => {
  const started = startMadeUpGoogle({ redirectUri, env: { NODE_ENV: 'production' } });
  t.after(() => started.then((it) => it.close(), () => {}));
  await assert.rejects(started, /never runs as production/);
  for (const folder of ['app', 'client', 'db', 'signin', 'submissions']) {
    for (const file of readdirSync(`src/${folder}`)) if (/\.(mjs|jsx)$/.test(file)) assert.doesNotMatch(readFileSync(`src/${folder}/${file}`, 'utf8'), /made-up-google|\/local\/(?!.*local\.mjs)/, file);
  }
});
