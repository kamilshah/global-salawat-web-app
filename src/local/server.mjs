// Runs the app on one computer, to try it with made-up data (#106 scope 8). It has no real sign-in, so it must never be
// reachable from another computer, or usable by another website that is open in the same browser.
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { localDatabase } from '../db/local.mjs';
import { migrate, readMigrations } from '../db/migrate.mjs';
import { createCorrectionHandler } from '../submissions/correct.mjs';
import { createSubmissionHandler } from '../submissions/handler.mjs';
import { createEntriesHandler, createTotalsHandler } from '../submissions/read.mjs';
import { ACCOUNT, SERVER_SETTINGS, ZONE, principal, session } from './stand-in.mjs';

const HERE = '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg' };
const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

/** The built files, read once. Only these can be asked for, so no path can lead out of the folder. */
function readFiles(dist) {
  const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
  const served = Object.fromEntries(files.map((file) => [`GET /${relative(dist, file).split(sep).join('/')}`, { type: TYPES[extname(file)] ?? 'application/octet-stream', bytes: readFileSync(file) }]));
  return new Map(Object.entries({ ...served, 'GET /': served['GET /index.html'] }));
}

/** sqlite: an open node:sqlite database. dist: the folder of the built app. Gives { url, address, close }. */
export async function startLocal({ dist, sqlite, host = HERE, port = 0, clock = Date.now, env = process.env }) {
  if (host !== HERE) throw new Error(`it starts only on ${HERE}: it has no real sign-in`);
  if (env.NODE_ENV === 'production') throw new Error('it never runs as production: it has no real sign-in');
  migrate(sqlite, readMigrations(fileURLToPath(new URL('../../migrations/', import.meta.url))));
  sqlite.prepare('INSERT INTO accounts (id, zone, created_at) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE id = ?)').run(ACCOUNT, ZONE, clock(), ACCOUNT);

  const files = readFiles(dist);
  const services = { db: localDatabase(sqlite), clock, principal, settings: SERVER_SETTINGS, log: () => {} };
  const routes = new Map(Object.entries({
    'POST /v1/submissions': createSubmissionHandler(services),
    'POST /v1/corrections': createCorrectionHandler(services),
    'GET /v1/me/totals': createTotalsHandler(services),
    'GET /v1/me/entries': createEntriesHandler(services),
    'GET /v1/session': async () => Response.json(session, { headers: { 'cache-control': 'private, no-store' } }),
  }));

  const server = createServer(async (request, response) => {
    const own = `${HERE}:${server.address().port}`;
    const { host: asked, origin } = request.headers;
    for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
    if (asked !== own || (origin !== undefined && origin !== `http://${own}`)) return response.writeHead(403).end();

    const [path] = request.url.split('?');
    const key = `${request.method} ${path}`;
    const file = files.get(key);
    if (file) return response.setHeader('content-type', file.type).end(file.bytes);
    const route = routes.get(key);
    if (!route) return response.writeHead(404).end();
    const body = request.method === 'POST' ? { body: Readable.toWeb(request), duplex: 'half' } : {};
    const answer = await route(new Request(`http://${own}${request.url}`, { method: request.method, headers: request.headers, ...body }));
    return response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(port, HERE, resolve); });
  const { address, port: given } = server.address();
  const close = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  return { url: `http://${HERE}:${given}`, address, close };
}
