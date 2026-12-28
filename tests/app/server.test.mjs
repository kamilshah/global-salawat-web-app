// The local server (#106 scope 8). It has no real sign-in, so what matters is who can reach it. Synthetic data only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { startLocal } from '../../src/local/server.mjs';
import { session } from '../../src/local/stand-in.mjs';

const dist = mkdtempSync(join(tmpdir(), 'app-server-'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>x</title>');
after(() => rmSync(dist, { recursive: true, force: true }));
/** Starts one, and closes it when the test ends, also if it should not have started. */
async function start(t, more = {}) {
  const server = await startLocal({ dist, sqlite: new DatabaseSync(':memory:'), port: 0, env: {}, ...more });
  t.after(server.close);
  return server;
}

/** A plain request that names the account, with any Host header. fetch() does not allow that. */
const ask = (url, { path = '/v1/me/totals', method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const { hostname, port } = new URL(url);
  const sent = request({ hostname, port, path, method, headers: { 'x-account': session.account, ...headers }, agent: false }, async (response) => {
    let text = '';
    for await (const chunk of response) text += chunk;
    resolve({ status: response.statusCode, headers: response.headers, text });
  });
  sent.on('error', reject);
  sent.end(body);
});
const submission = () => JSON.stringify({ op_id: crypto.randomUUID(), units: 5, source: 'TAP', claimed_occurred_at: new Date().toISOString(), sent_at: new Date().toISOString() });

test('it starts only on 127.0.0.1, and never as production', async (t) => {
  for (const host of ['0.0.0.0', '::', '::1', 'localhost', '192.0.2.1', '']) await assert.rejects(start(t, { host }), /127\.0\.0\.1/, host);
  await assert.rejects(start(t, { env: { NODE_ENV: 'production' } }), /production/);
  const server = await start(t);
  assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(server.address, '127.0.0.1');
});

test('it serves the app, the four routes and nothing else', async (t) => {
  const server = await start(t);
  const sent = await ask(server.url, { path: '/v1/submissions', method: 'POST', body: submission() });
  assert.equal(sent.status, 201);
  const { submission_id: id, attributed_local_date: date } = JSON.parse(sent.text);
  assert.equal(JSON.parse((await ask(server.url)).text).lifetime_units, 5);
  assert.equal(JSON.parse((await ask(server.url, { path: `/v1/me/entries?date=${date}` })).text).entries.length, 1);
  assert.equal((await ask(server.url, { path: '/v1/corrections', method: 'POST', body: JSON.stringify({ op_id: crypto.randomUUID(), submission_id: id, units: 2 }) })).status, 201);
  assert.equal(JSON.parse((await ask(server.url)).text).lifetime_units, 3);
  assert.match((await ask(server.url, { path: '/' })).text, /<title>/);
  for (const path of ['/v1/me/totals', `/v1/me/entries?date=${date}`]) assert.equal((await ask(server.url, { path, headers: { 'x-account': 'another' } })).status, 401, path);
  for (const [path, method] of [['/package.json', 'GET'], ['/../package.json', 'GET'], ['/%2e%2e/package.json', 'GET'], ['/v1/submissions', 'GET'], ['/v1/me/totals', 'POST'], ['/', 'POST']]) assert.equal((await ask(server.url, { path, method })).status, 404, `${method} ${path}`);
});

test('another website open in the same browser cannot use it', async (t) => {
  const server = await start(t);
  const { host } = new URL(server.url);
  const post = { path: '/v1/submissions', method: 'POST' };
  for (const headers of [
    { host, origin: 'https://example.com', 'content-type': 'text/plain' }, { host, origin: 'null' }, { host, origin: `https://${host}` }, { host, origin: 'http://127.0.0.1:1' },
    { host: 'example.com' }, { host: `localhost:${new URL(server.url).port}` }, { host: '127.0.0.1' },
  ]) {
    assert.equal((await ask(server.url, { ...post, headers, body: submission() })).status, 403, JSON.stringify(headers));
    assert.equal((await ask(server.url, { path: '/', headers })).status, 403, JSON.stringify(headers));
  }
  assert.equal(JSON.parse((await ask(server.url)).text).lifetime_units, 0);
  assert.equal((await ask(server.url, { ...post, headers: { host, origin: server.url }, body: submission() })).status, 201);
});

test('every answer carries the page policy: only its own address, and no frame around it', async (t) => {
  const server = await start(t);
  for (const path of ['/', '/v1/me/totals', '/nothing']) {
    const { headers } = await ask(server.url, { path });
    assert.equal(headers['content-security-policy'], "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", path);
    assert.deepEqual([headers['x-content-type-options'], headers['referrer-policy'], headers['access-control-allow-origin']], ['nosniff', 'no-referrer', undefined], path);
  }
});
