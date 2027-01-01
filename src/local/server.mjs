// Runs the app on one computer, to try it with made-up data (#106 scope 8, #112 scope 9). Everybody can sign in as the people
// of its made-up Google, so it must never be reachable from another computer, or usable by another website in the same browser.
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { localDatabase } from '../db/local.mjs';
import { migrate, readMigrations } from '../db/migrate.mjs';
import { createDeletion } from '../deletion/steps.mjs';
import { createRoutes } from '../routes.mjs';
import { HEADERS } from '../page-policy.mjs';
import { createGoogle } from '../signin/google.mjs';
import { CLIENT, startMadeUpGoogle } from './made-up-google.mjs';
import { createPublicTotal } from '../total/batch.mjs';
import { createGroupFigures } from '../groups/figures.mjs';
import { ABOUT, ADDITION_BATCH_SETTINGS, ADDITION_SETTINGS, ADDITION_WORDS, BATCH_SETTINGS, COUNT_SETTINGS, DELETE_CHUNK_ROWS, GROUP_FIGURE_SETTINGS, GROUP_SETTINGS, SIGN_IN_SETTINGS, TOTAL_SETTINGS } from './test-values.mjs';

const HERE = '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg' };

/** The built files, read once. Only these can be asked for, so no path can lead out of the folder. */
function readFiles(dist) {
  const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
  const served = Object.fromEntries(files.map((file) => [`GET /${relative(dist, file).split(sep).join('/')}`, { type: TYPES[extname(file)] ?? 'application/octet-stream', bytes: readFileSync(file) }]));
  return new Map(Object.entries({ ...served, 'GET /': served['GET /index.html'] }));
}

/** sqlite, journal: open node:sqlite databases, the second for the deletion journal only. log(entry): outcomes only. dist: the folder of the built app.
 * groupKinds: which kinds of group are open; here both, as everything is made up. withoutAccount: whether people count without an account (#202).
 * Gives { url, address, close, batch }. batch(): one batch of the public total, which also runs once at the start. It never throws. */
export async function startLocal({ dist, sqlite, journal, log = () => {}, host = HERE, port = 0, clock = Date.now, env = process.env, groupKinds = { private: true, public: true }, withoutAccount = false }) {
  if (host !== HERE) throw new Error(`it starts only on ${HERE}: anybody can sign in as its made-up people`);
  if (env.NODE_ENV === 'production') throw new Error('it never runs as production: anybody can sign in as its made-up people');
  for (const [database, folder] of [[sqlite, '../../migrations/'], [journal, '../../migrations/journal/']]) migrate(database, readMigrations(fileURLToPath(new URL(folder, import.meta.url))));
  const files = readFiles(dist);
  // Both need the address of the app, which is known only once it listens. Until then a request waits.
  let set;
  const ready = new Promise((resolve) => { set = resolve; });

  const server = createServer(async (request, response) => {
    const own = `${HERE}:${server.address().port}`;
    const { host: asked, origin } = request.headers;
    for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
    if (asked !== own || (origin !== undefined && origin !== `http://${own}`)) return response.writeHead(403).end();

    const [path] = request.url.split('?');
    const key = `${request.method} ${path}`;
    const file = files.get(key);
    if (file) return response.setHeader('content-type', file.type).end(file.bytes);
    const route = (await ready)[key];
    if (!route) return response.writeHead(404).end();
    const body = request.method === 'POST' ? { body: Readable.toWeb(request), duplex: 'half' } : {};
    const answer = await route(new Request(`http://${own}${request.url}`, { method: request.method, headers: request.headers, ...body }));
    for (const [name, value] of answer.headers) if (name !== 'set-cookie') response.setHeader(name, value);
    for (const cookie of answer.headers.getSetCookie()) response.appendHeader('set-cookie', cookie);
    return response.writeHead(answer.status).end(await answer.text());
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(port, HERE, resolve); });
  const { address, port: given } = server.address();
  const url = `http://${HERE}:${given}`;
  const redirectUri = `${url}/v1/sign-in/return`;
  const stop = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  const madeUp = await startMadeUpGoogle({ redirectUri, env }).catch(async (error) => { await stop(); throw error; });
  const google = createGoogle({ ...CLIENT, redirectUri, madeUp: madeUp.url });
  const db = localDatabase(sqlite);
  const deletion = createDeletion({ db, journal: localDatabase(journal), clock, log, rows: DELETE_CHUNK_ROWS });
  await deletion.goOnAll(); // whatever was stopped with the last server
  const publicTotal = createPublicTotal({ db, clock, log, settings: withoutAccount ? { ...ADDITION_BATCH_SETTINGS, PUB_INTERVAL: BATCH_SETTINGS.PUB_INTERVAL } : BATCH_SETTINGS });
  const figures = createGroupFigures({ db, clock, log: () => {}, settings: { ...GROUP_FIGURE_SETTINGS, PUB_INTERVAL: BATCH_SETTINGS.PUB_INTERVAL } });
  const stopped = (event) => () => { log({ event, outcome: 'STOPPED' }); return 'STOPPED'; };
  /** Gives what came of the shared total. */
  const batch = async () => { await figures.run().catch(stopped('group-totals')); return publicTotal.run().catch(stopped('public-total')); };
  await batch();
  const { routes } = createRoutes({ db, deletion, clock, google, origin: url, settings: SIGN_IN_SETTINGS, countSettings: COUNT_SETTINGS, totalSettings: TOTAL_SETTINGS, groupSettings: GROUP_SETTINGS, groupKinds, withoutAccount, additionSettings: ADDITION_SETTINGS, additionWords: ADDITION_WORDS, about: ABOUT, log });
  set(routes);
  return { url, address, google: madeUp.url, batch, close: () => Promise.all([stop(), madeUp.close()]) };
}
