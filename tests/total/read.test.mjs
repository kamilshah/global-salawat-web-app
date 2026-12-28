// GET /v1/total, with all other routes around it (#121): one answer for everybody, and nothing internal in it. Local SQLite.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoutes } from '../../src/routes.mjs';
import { createPublicTotalHandler } from '../../src/total/read.mjs';
import { ORIGIN, service } from '../signin/lib/service.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { VALUES } from './lib/total.mjs';
import { createPublicTotal } from '../../src/total/batch.mjs';
import { localDatabase } from '../../src/db/local.mjs';

const TOTAL = 'GET /v1/total';
const VALUES_HERE = { ...VALUES, PUB_MIN_CONTRIBUTORS: 2, PUB_MIN_TOTAL_CONTRIBUTORS: 2 };

async function shared(t) {
  const s = await service(t, { create: createRoutes, countSettings: TEST_VALUES, totalSettings: { TOTAL_MAX_AGE: 60 } });
  const batch = () => { s.clock.now += VALUES.PUB_INTERVAL; return createPublicTotal({ db: localDatabase(s.sqlite), clock: () => s.clock.now, log: (l) => s.logs.push(l), settings: VALUES_HERE }).run(); };
  const person = async (n) => {
    const p = s.browser();
    const { account } = await p.signIn(n);
    const headers = { 'x-account': account };
    return { p, account, count: async (units) => (await p.ask('POST /v1/submissions', { headers, body: { op_id: crypto.randomUUID(), units, source: 'TAP', claimed_occurred_at: new Date(s.clock.now).toISOString(), sent_at: new Date(s.clock.now).toISOString() } })).body,
      correct: async (id, units) => (await p.ask('POST /v1/corrections', { headers, body: { op_id: crypto.randomUUID(), submission_id: id, units } })).status };
  };
  /** Everything of an answer: [status, headers, text]. */
  const read = async (headers = {}, query = '') => { const response = await s.routes[TOTAL](new Request(`${ORIGIN}/v1/total${query}`, { headers })); return [response.status, [...response.headers].map((h) => h.join(': ')).sort(), await response.text()]; };
  return { ...s, batch, person, read };
}

test('null before the first value, then the number, and nothing else in the answer or its headers', async (t) => {
  const s = await shared(t);
  const [one, two] = [await s.person(1), await s.person(2)];
  assert.deepEqual(await s.read(), [200, ['cache-control: public, max-age=60', 'content-type: application/json', 'etag: "none"'], '{"total":null}']);
  await one.count(20);
  await two.count(17);
  assert.equal(await s.batch(), 'PUBLISHED');
  assert.deepEqual(await s.read(), [200, ['cache-control: public, max-age=60', 'content-type: application/json', 'etag: "30"'], '{"total":30}']);
});

test('the answer is the same for everybody, whatever they send, and sets no cookie', async (t) => {
  const s = await shared(t);
  const { p, account } = await s.person(1);
  const plain = await s.read();
  for (const headers of [{ cookie: p.cookies() }, { cookie: p.cookies(), 'x-account': account }, { cookie: '__Host-session=wrong' }, { 'x-account': 'wrong' }, { origin: 'https://evil.example' }]) assert.deepEqual(await s.read(headers), plain, JSON.stringify(headers));
});

test('while too few took part, the answer is the same byte for byte after each count and correction', async (t) => {
  const s = await shared(t);
  const [one, two] = [await s.person(1), await s.person(2)];
  await one.count(20);
  await two.count(17);
  await s.batch();
  const before = await s.read();
  for (let i = 0; i < 5; i += 1) {
    const { submission_id: id } = await one.count(40);
    assert.deepEqual(await s.read(), before);
    assert.equal(await one.correct(id, 3), 201);
    assert.deepEqual(await s.read(), before);
    assert.equal(await s.batch(), 'NOT_YET');
    assert.deepEqual(await s.read(), before);
  }
});

test('who already has the number is told that it is the same, by the number alone', async (t) => {
  const s = await shared(t);
  assert.deepEqual(await s.read({ 'if-none-match': '"none"' }), [304, ['cache-control: public, max-age=60', 'etag: "none"'], '']);
  assert.equal((await s.read({ 'if-none-match': '"30"' }))[0], 200);
});

test('a parameter is refused, and an answer that is not the number is kept by nobody', async (t) => {
  const s = await shared(t);
  for (const query of ['?x', '?date=2027-01-31', '?exact=1']) {
    const [status, headers, text] = await s.read({}, query);
    assert.deepEqual([status, JSON.parse(text).code, headers[0]], [400, 'VALIDATION_FAILED', 'cache-control: private, no-store'], query);
  }
  s.sqlite.exec('DROP TABLE publication_basis');
  const [status, headers, text] = await s.read();
  assert.deepEqual([status, JSON.parse(text).code, headers[0]], [500, 'INTERNAL', 'cache-control: private, no-store']);
});

test('no answer of any route and no log line holds an internal value of the total', async (t) => {
  const s = await shared(t);
  const [one, two] = [await s.person(1), await s.person(2)];
  await one.count(23);
  await two.count(18); // 41 in all, of which 40 is shown
  await s.batch();
  await one.count(12); // 53
  const said = [await s.read(), ...await Promise.all(['GET /v1/session', 'GET /v1/me/totals', 'GET /v1/me/entries'].map(async (route) => (await two.p.ask(route, { headers: { 'x-account': two.account }, query: route.endsWith('entries') ? `?date=${new Date(s.clock.now).toISOString().slice(0, 10)}` : '' })).text)), s.logs];
  const text = JSON.stringify(said).replaceAll(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?/g, '').replaceAll(/[0-9a-f-]{32,}/g, '');
  for (const secret of ['41', '53', '35', 'slot', 'period', 'cohort', 'basis', 'step', 'gross']) assert.ok(!text.includes(secret), `${secret}: ${text}`);
  assert.deepEqual(s.logs.find((l) => l.event === 'total'), { event: 'total', status: 200, outcome: 'READ' });
});

test('it does not start without the time that the number may be kept', () => {
  for (const TOTAL_MAX_AGE of [undefined, '[TBD]', -1, 1.5]) assert.throws(() => createPublicTotalHandler({ settings: { TOTAL_MAX_AGE } }), /TOTAL_MAX_AGE is \[TBD\]/);
  assert.throws(() => createPublicTotalHandler({ settings: { TOTAL_MAX_AGE: 1, OTHER: 1 } }), /unknown setting: OTHER/);
});
