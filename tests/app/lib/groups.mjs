// Other made-up people for the tests of the group screens. They have no browser: what they do goes straight to the server.
import { createHash } from 'node:crypto';
import { NOW } from './page.mjs';

/** Makes an account and gives what it can do. s: from serve. */
export function another(s, n, name = `Quiet River ${n}`) {
  const [id, account, token] = [`made-up-account-${n}`, `made-up-other-${n}`, `made-up-session-of-person-${n}`];
  const day = new Date(NOW).toISOString().slice(0, 10);
  s.sqlite.prepare('INSERT INTO accounts (id, zone, created_at, ref, display_name) VALUES (?, ?, ?, ?, ?)').run(id, 'Europe/London', NOW, account, name);
  s.sqlite.prepare('INSERT INTO sessions (token_hash, account_id, created_day, renewed_day, ends_day) VALUES (?, ?, ?, ?, ?)').run(createHash('sha256').update(token).digest('hex'), id, day, day, '2028-03-06');
  return { id, name, ...acting(s, { ...s.headers, cookie: `__Host-session=${token}`, 'x-account': account }) };
}
/** What the person of these headers can do with groups, past the screens. */
export function acting(s, headers) {
  const post = async (path, body) => (await fetch(`${s.url}${path}`, { method: 'POST', headers, body: JSON.stringify(body) })).json();
  const change = (what, body) => post(`/v1/groups/${what}`, body);
  return {
    change,
    create: async (name) => (await change('create', { key: crypto.randomUUID(), name, agreed: true })).group,
    link: async (group) => (await change('invite', { group, days: 7 })).token,
    join: (token) => change('join', { token, agreed: true }),
    count: async (units, group = null) => {
      const now = new Date(s.clock.now).toISOString();
      return post('/v1/submissions', { op_id: crypto.randomUUID(), units, source: 'TAP', group_id: group, claimed_occurred_at: now, sent_at: now });
    },
  };
}
