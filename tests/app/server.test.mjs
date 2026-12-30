// The local server (#106 scope 8, #112 scope 9). Its Google is made up, so what matters is who can reach it. Synthetic data only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { startLocal } from '../../src/local/server.mjs';

const dist = mkdtempSync(join(tmpdir(), 'app-server-'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>x</title>');
after(() => rmSync(dist, { recursive: true, force: true }));
/** Starts one, and closes it when the test ends, also if it should not have started. */
async function start(t, more = {}) {
  const server = await startLocal({ dist, sqlite: new DatabaseSync(':memory:'), journal: new DatabaseSync(':memory:'), port: 0, env: {}, ...more });
  t.after(server.close);
  return server;
}

/** A plain request with any Host header. fetch() does not allow that. */
const ask = (url, { path = '/v1/me/totals', method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const { hostname, port } = new URL(url);
  const sent = request({ hostname, port, path, method, headers, agent: false }, async (response) => {
    let text = '';
    for await (const chunk of response) text += chunk;
    resolve({ status: response.statusCode, headers: response.headers, text });
  });
  sent.on('error', reject);
  sent.end(body);
});
/** Goes the whole way as a new person: the headers of a request of theirs from the app's own page. */
async function signIn(server) {
  const jar = new Map();
  const headers = () => ({ origin: server.url, 'content-type': 'application/json', cookie: [...jar].map((c) => c.join('=')).join('; ') });
  const step = async (path, more) => {
    const answer = await ask(server.url, { path, headers: headers(), ...more });
    for (const line of answer.headers['set-cookie'] ?? []) jar.set(...line.split(';')[0].split('='));
    return answer;
  };
  const { headers: { location } } = await step('/v1/sign-in');
  assert.equal(new URL(location).origin, server.google);
  const page = await (await fetch(location)).text();
  const back = new URL(/href="([^"]+)"/.exec(page)[1].replaceAll('&amp;', '&'));
  assert.equal(back.origin, server.url);
  const [screen, name] = (await step(back.pathname + back.search)).headers.location.split('.');
  assert.equal(screen, '/#confirm');
  assert.equal((await step('/v1/sign-up', { method: 'POST', body: JSON.stringify({ for: name, adult: true, consent: true, zone: 'Europe/London', name: 'Blue Lantern' }) })).status, 201);
  const session = JSON.parse((await step('/v1/session')).text);
  assert.deepEqual([session.test, session.zone, session.settings.MAX_UNITS_PER_OP], [true, 'Europe/London', 1000]);
  return { ...headers(), 'x-account': session.account };
}
const submission = () => JSON.stringify({ op_id: crypto.randomUUID(), units: 5, source: 'TAP', claimed_occurred_at: new Date().toISOString(), sent_at: new Date().toISOString() });

test('a deletion that was stopped with the last server is finished as the next one starts, and a line says so', async (t) => {
  const [sqlite, journal, lines] = [new DatabaseSync(':memory:'), new DatabaseSync(':memory:'), []];
  const first = await start(t, { sqlite, journal });
  const person = await signIn(first);
  assert.equal((await ask(first.url, { path: '/v1/submissions', method: 'POST', headers: person, body: submission() })).status, 201);
  await first.close();
  sqlite.exec("UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-01'; DELETE FROM sessions");
  const next = await start(t, { sqlite, journal, log: (line) => lines.push(line) });
  assert.deepEqual(lines.filter((l) => l.event === 'deletion-waiting'), [{ event: 'deletion-waiting', outcome: 'DELETED' }]);
  assert.equal((await ask(next.url, { headers: { 'x-account': person['x-account'] } })).status, 410);
  assert.equal(journal.prepare('SELECT count(*) AS n FROM deletion_entries').get().n, 1);
});

test('a batch of the public total runs at the start and when asked for, and one that can’t run stops nothing', async (t) => {
  const [sqlite, lines, clock] = [new DatabaseSync(':memory:'), [], { now: Date.now() }];
  const server = await start(t, { sqlite, log: (line) => lines.push(line), clock: () => clock.now });
  assert.deepEqual(lines, [{ event: 'public-total', outcome: 'NOT_YET' }]);
  clock.now += 1000;
  assert.equal(await server.batch(), 'NOT_YET');
  sqlite.exec('ALTER TABLE publication_run RENAME TO away');
  assert.equal(await server.batch(), 'STOPPED');
  assert.deepEqual(lines.at(-1), { event: 'public-total', outcome: 'STOPPED' });
  assert.equal((await ask(server.url, { path: '/v1/total' })).text, '{"total":null}');
});

test('it starts only on 127.0.0.1, and never as production', async (t) => {
  for (const host of ['0.0.0.0', '::', '::1', 'localhost', '192.0.2.1', '']) await assert.rejects(start(t, { host }), /127\.0\.0\.1/, host);
  await assert.rejects(start(t, { env: { NODE_ENV: 'production' } }), /as production: anybody/);
  const server = await start(t);
  assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(server.address, '127.0.0.1');
});

test('it serves the app and its routes, to a person who signed in at the made-up Google, and nothing else', async (t) => {
  const server = await start(t);
  const headers = await signIn(server);
  const sent = await ask(server.url, { path: '/v1/submissions', method: 'POST', headers, body: submission() });
  assert.equal(sent.status, 201);
  const { submission_id: id, attributed_local_date: date } = JSON.parse(sent.text);
  assert.equal(JSON.parse((await ask(server.url, { headers })).text).lifetime_units, 5);
  assert.equal(JSON.parse((await ask(server.url, { path: `/v1/me/entries?date=${date}`, headers })).text).entries.length, 1);
  assert.equal((await ask(server.url, { path: '/v1/corrections', method: 'POST', headers, body: JSON.stringify({ op_id: crypto.randomUUID(), submission_id: id, units: 2 }) })).status, 201);
  assert.equal(JSON.parse((await ask(server.url, { headers })).text).lifetime_units, 3);
  assert.match((await ask(server.url, { path: '/' })).text, /<title>/);
  for (const path of ['/v1/me/totals', `/v1/me/entries?date=${date}`]) for (const other of [{}, { ...headers, 'x-account': 'another' }]) assert.equal((await ask(server.url, { path, headers: other })).status, 401, path);
  for (const [path, method] of [['/package.json', 'GET'], ['/../package.json', 'GET'], ['/%2e%2e/package.json', 'GET'], ['/v1/submissions', 'GET'], ['/v1/me/totals', 'POST'], ['/', 'POST']]) assert.equal((await ask(server.url, { path, method })).status, 404, `${method} ${path}`);
});

test('another website open in the same browser cannot use it', async (t) => {
  const server = await start(t);
  const headers = await signIn(server);
  const { host } = new URL(server.url);
  const post = { path: '/v1/submissions', method: 'POST' };
  for (const from of [
    { host, origin: 'https://example.com', 'content-type': 'text/plain' }, { host, origin: 'null' }, { host, origin: `https://${host}` }, { host, origin: 'http://127.0.0.1:1' },
    { host: 'example.com' }, { host: `localhost:${new URL(server.url).port}` }, { host: '127.0.0.1' },
  ]) {
    assert.equal((await ask(server.url, { ...post, headers: { ...headers, ...from }, body: submission() })).status, 403, JSON.stringify(from));
    assert.equal((await ask(server.url, { path: '/', headers: from })).status, 403, JSON.stringify(from));
  }
  assert.equal(JSON.parse((await ask(server.url, { headers })).text).lifetime_units, 0);
  assert.equal((await ask(server.url, { ...post, headers: { ...headers, host }, body: submission() })).status, 201);
});

test('every answer carries the page policy: only its own address, and no frame around it', async (t) => {
  const server = await start(t);
  for (const path of ['/', '/v1/me/totals', '/nothing']) {
    const { headers } = await ask(server.url, { path });
    assert.equal(headers['content-security-policy'], "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", path);
    assert.deepEqual([headers['x-content-type-options'], headers['referrer-policy'], headers['access-control-allow-origin']], ['nosniff', 'no-referrer', undefined], path);
  }
});
