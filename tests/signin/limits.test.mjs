// The limits on requests (#129): who is counted for what, and what somebody over a limit is told. The limiter itself is the host's.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoutes } from '../../src/routes.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { service } from './lib/service.mjs';

const start = async (t, more) => {
  const asked = [];
  const over = new Set();
  const limits = { account: async (id) => { asked.push(['account', id]); return !over.has('account'); }, signIn: async (request) => { asked.push(['signIn', request.headers.get('x-from')]); return !over.has('signIn'); } };
  const s = await service(t, { create: createRoutes, countSettings: TEST_VALUES, totalSettings: { TOTAL_MAX_AGE: 60 }, limits, ...more });
  const p = s.browser();
  const { account } = await p.signIn(1);
  const [{ id }] = s.rows().accounts;
  const body = () => ({ op_id: crypto.randomUUID(), units: 5, source: 'TAP', claimed_occurred_at: new Date(s.clock.now).toISOString(), sent_at: new Date(s.clock.now).toISOString() });
  const ask = (route, more = {}) => p.ask(route, { headers: { 'x-account': account }, ...more });
  asked.length = 0;
  return { s, p, id, ask, body, asked, over };
};
const CHANGES = ['POST /v1/submissions', 'POST /v1/corrections', 'POST /v1/me/delete'];

test('whatever changes something is counted for the account, and over the limit it is refused and changes nothing', async (t) => {
  const { s, id, ask, body, asked, over } = await start(t);
  over.add('account');
  const before = JSON.stringify([s.rows(), s.sqlite.prepare('SELECT * FROM ledger').all()]);
  for (const route of CHANGES) {
    asked.length = 0;
    const { status, body: said, set } = await ask(route, { body: route.includes('submissions') ? body() : { op_id: crypto.randomUUID(), submission_id: crypto.randomUUID(), units: 1 } });
    assert.deepEqual([status, said.code, said.retryable, set, asked], [429, 'TOO_MANY', true, [], [['account', id]]], route);
  }
  assert.equal(JSON.stringify([s.rows(), s.sqlite.prepare('SELECT * FROM ledger').all()]), before);
  over.clear();
  for (const route of CHANGES.slice(2)) assert.equal((await ask(route, { headers: {} })).status, 401, route); // names no account
  const sent = body();
  assert.deepEqual([(await ask(CHANGES[0], { body: sent })).status, (await ask(CHANGES[0], { body: sent })).status], [201, 200]);
  assert.equal((await ask('POST /v1/me/delete')).status, 200);
});

test('starting to sign in is counted for where it comes from, and over the limit nothing is started', async (t) => {
  const { p, asked, over } = await start(t);
  over.add('signIn');
  const { status, to, set } = await p.ask('GET /v1/sign-in', { headers: { 'x-from': 'here' } });
  assert.deepEqual([status, to, set, asked], [303, '/#signin.busy', [], [['signIn', 'here']]]);
  over.clear();
  assert.notEqual((await p.ask('GET /v1/sign-in')).to, '/#signin.busy');
});

test('signing out is never limited, as somebody else may use the device next', async (t) => {
  for (const route of ['POST /v1/sign-out', 'POST /v1/sign-out/everywhere']) {
    const { s, ask, asked, over } = await start(t);
    over.add('account');
    assert.deepEqual([(await ask(route)).status, s.rows().sessions.length, asked], [200, 0, []], route);
  }
});

test('reading is counted for nobody', async (t) => {
  const { ask, asked } = await start(t);
  for (const route of ['GET /v1/session', 'GET /v1/me/totals', 'GET /v1/total']) assert.equal((await ask(route)).status, 200);
  assert.deepEqual(asked, []);
});
