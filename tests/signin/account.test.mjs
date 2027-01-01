// Each request names its account (#112 scope 6): a tab that belongs to one person never acts for another who has signed in
// since. All routes together, on local SQLite with the made-up Google.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoutes } from '../../src/routes.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { service } from './lib/service.mjs';

const uuid = () => crypto.randomUUID();
const counting = { create: createRoutes, countSettings: TEST_VALUES, totalSettings: { TOTAL_MAX_AGE: 60 } };
const LEDGER = ['ledger', 'operation_keys', 'account_counters', 'global_counter', 'month_totals'];

async function twoPeople(t) {
  const s = await service(t, counting);
  const p = s.browser();
  const submission = (units) => ({ op_id: uuid(), units, source: 'TAP', claimed_occurred_at: new Date(s.clock.now).toISOString(), sent_at: new Date(s.clock.now).toISOString() });
  const as = (account) => ({ headers: account === undefined ? {} : { 'x-account': account } });
  const send = (account, body) => p.ask('POST /v1/submissions', { ...as(account), body });
  const lifetime = async (account) => (await p.ask('GET /v1/me/totals', as(account))).body.lifetime_units;
  const ledger = () => LEDGER.map((name) => s.sqlite.prepare(`SELECT * FROM ${name}`).all().map((r) => ({ ...r })));
  return { s, p, submission, as, send, lifetime, ledger };
}

test('a request that names another account, or none, is refused on every route about a person and saves nothing', async (t) => {
  const { s, p, submission, as, send, ledger } = await twoPeople(t);
  const { account: first } = await p.signIn(1);
  const { body: { submission_id: id, attributed_local_date: date } } = await send(first, submission(5));
  const { account: second } = await p.signIn(2);
  const before = ledger();
  const id2 = s.rows().accounts.find((a) => a.ref === second).id;
  for (const wrong of [first, undefined, '', id2, second.toUpperCase(), `${second}, ${first}`]) {
    for (const [route, more] of [
      ['POST /v1/submissions', { body: submission(1) }], ['POST /v1/corrections', { body: { op_id: uuid(), submission_id: id, units: 1 } }],
      ['GET /v1/me/totals', {}], ['GET /v1/groups', {}], ['GET /v1/group', {}], ['GET /v1/me/entries', { query: `?date=${date}` }],
    ]) {
      const { status, body } = await p.ask(route, { ...as(wrong), ...more });
      assert.deepEqual([status, body.code], [401, 'UNAUTHENTICATED'], `${route} ${wrong}`);
    }
  }
  assert.deepEqual(ledger(), before);
});

test('two tabs with two people, with a count under way in the first: each count is in the right account, once', async (t) => {
  const { p, submission, send, lifetime } = await twoPeople(t);
  const { account: first } = await p.signIn(1);
  const underWay = submission(5);
  const { account: second } = await p.signIn(2); // in a second tab
  assert.equal((await send(first, underWay)).status, 401); // the first tab goes on
  assert.equal((await send(second, submission(7))).status, 201);
  assert.equal(await lifetime(second), 7);
  await p.signIn(1);
  assert.deepEqual([(await send(first, underWay)).status, (await send(first, underWay)).status], [201, 200]);
  assert.equal(await lifetime(first), 5);
});

test('signed out: every route refuses, also with the right name', async (t) => {
  const { p, submission, as, send, ledger } = await twoPeople(t);
  const { account } = await p.signIn(1);
  await p.ask('POST /v1/sign-out', as(account));
  const before = ledger();
  assert.equal((await send(account, submission(1))).status, 401);
  assert.equal((await p.ask('GET /v1/me/totals', as(account))).status, 401);
  assert.deepEqual(ledger(), before);
});

test('counts and corrections too are taken only from the app’s own address and as JSON', async (t) => {
  const { s, p, submission, ledger } = await twoPeople(t);
  const { account } = await p.signIn(1);
  const before = ledger();
  for (const wrong of [{ origin: 'https://evil.example' }, { origin: null }, { 'content-type': 'text/plain' }]) {
    for (const [route, body] of [['POST /v1/submissions', submission(1)], ['POST /v1/corrections', { op_id: uuid(), submission_id: uuid(), units: 1 }]]) {
      const { status, body: said } = await p.ask(route, { body, headers: { 'x-account': account, ...wrong } });
      assert.deepEqual([status, said.code], [403, 'NOT_FROM_THE_APP'], `${route} ${JSON.stringify(wrong)}`);
    }
  }
  assert.deepEqual(ledger(), before);
  assert.deepEqual(s.logs.at(-1), { event: 'correction', status: 403, outcome: 'NOT_FROM_THE_APP' });
});

test('there are these thirty-eight routes, and the reference of an account is in no address', async (t) => {
  const { s, p } = await twoPeople(t);
  assert.deepEqual(Object.keys(s.routes).sort(), [
    'GET /v1/group', 'GET /v1/groups', 'GET /v1/groups/public', 'GET /v1/me/entries', 'GET /v1/me/history', 'GET /v1/me/totals', 'GET /v1/operator/reports', 'GET /v1/session', 'GET /v1/sign-in', 'GET /v1/sign-in/return', 'GET /v1/total', 'POST /v1/consent', 'POST /v1/consent/withdraw', 'POST /v1/corrections', 'POST /v1/groups/about', 'POST /v1/groups/create', 'POST /v1/groups/delete', 'POST /v1/groups/invite', 'POST /v1/groups/join', 'POST /v1/groups/join-public', 'POST /v1/groups/leave', 'POST /v1/groups/look', 'POST /v1/groups/member', 'POST /v1/groups/remove', 'POST /v1/groups/report', 'POST /v1/groups/withdraw', 'POST /v1/me/delete', 'POST /v1/me/name', 'POST /v1/operator/act', 'POST /v1/operator/deal', 'POST /v1/operator/delete-group', 'POST /v1/operator/enter', 'POST /v1/operator/lift', 'POST /v1/sign-out',
    'POST /v1/sign-out/everywhere', 'POST /v1/sign-up', 'POST /v1/sign-up/under-18', 'POST /v1/submissions',
  ]);
  const { account } = await p.signIn(1);
  for (const route of ['GET /v1/me/totals', 'GET /v1/groups', 'GET /v1/me/entries', 'POST /v1/sign-out']) {
    const { status } = await p.ask(route, { query: `?account=${account}&x-account=${account}` });
    assert.equal(status, 401, `${route} does not take it from the address`);
  }
});
