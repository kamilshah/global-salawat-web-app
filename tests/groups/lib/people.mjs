// Made-up people with browsers, on all routes of the server and an empty database. Not Cloudflare D1, unless `npm run test:d1` runs it.
import { createRoutes } from '../../../src/routes.mjs';
import { TEST_VALUES } from '../../submissions/lib/config.mjs';
import { service } from '../../signin/lib/service.mjs';

export const TABLES = ['groups', 'group_members', 'group_invitations', 'group_counters'];
export { DAY, GROUP_SETTINGS } from '../../signin/lib/service.mjs';

/** Signs in n people, each with their own browser: p.post('join', body) and p.get('/v1/groups') name their account. */
export async function people(t, n, more = {}) {
  const between = { act: null }; // what happens once, just before the next save
  const wrap = (db) => ({ ...db, batch: async (steps) => { const { act } = between; between.act = null; await act?.(); return db.batch(steps); } });
  const s = await service(t, { wrap, create: createRoutes, countSettings: TEST_VALUES, totalSettings: { TOTAL_MAX_AGE: 60 }, groupKinds: { private: true, public: true }, ...more });
  const all = (sql, ...values) => s.sqlite.prepare(sql).all(...values).map((r) => ({ ...r }));
  const stored = () => Object.fromEntries(TABLES.map((name) => [name, all(`SELECT * FROM ${name} ORDER BY 1, 2`)]));
  async function person(i) {
    const b = s.browser();
    const { account } = await b.signIn(i);
    const id = all('SELECT id FROM accounts WHERE ref = ?', account)[0].id;
    const headers = { 'x-account': account };
    const post = (name, body, more = {}) => b.ask(`POST /v1/groups/${name}`, { headers: { ...headers, ...more }, body });
    const p = {
      ...b, account, id, post,
      get: (path, extra = {}) => b.ask(`GET ${path}`, { headers: { ...headers, ...extra } }),
      create: async (name = 'Test group', key = crypto.randomUUID()) => (await post('create', { key, name, agreed: true })).body.group,
      link: async (group, days = 7) => (await post('invite', { group, days })).body.token,
      join: (token) => post('join', { token, agreed: true }),
      submission: (units, group = null, more = {}) => ({ op_id: crypto.randomUUID(), units, source: 'TAP', group_id: group, claimed_occurred_at: new Date(s.clock.now).toISOString(), sent_at: new Date(s.clock.now).toISOString(), ...more }),
      send: (body) => b.ask('POST /v1/submissions', { headers, body }),
      count: async (units, group) => (await p.send(p.submission(units, group))).body.submission_id,
      correct: (id, units, op = crypto.randomUUID()) => b.ask('POST /v1/corrections', { headers, body: { op_id: op, submission_id: id, units } }),
      remove: () => b.ask('POST /v1/me/delete', { headers }),
      page: async (group) => (await p.get('/v1/group', { 'x-group': group })).body,
      lifetime: async () => (await p.get('/v1/me/totals')).body.lifetime_units,
    };
    return p;
  }
  const everybody = [];
  for (let i = 1; i <= n; i += 1) everybody.push(await person(i));
  return { ...s, between, all, stored, person, everybody };
}
export const said = ({ status, body }) => [status, body.code];
