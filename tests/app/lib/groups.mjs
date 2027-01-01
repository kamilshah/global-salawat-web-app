// Other made-up people for the tests of the group screens. They have no browser: what they do goes straight to the server.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SIGN_IN_SETTINGS } from '../../../src/local/test-values.mjs';
import { audit } from './audit.mjs';
import { NOW, until } from './page.mjs';

/** What the tests of the group screens do with a page. */
export const handy = (p) => Object.assign(p, {
  fits: async (what) => assert.deepEqual(await p.evaluate(`(${audit})()`), [], what),
  write: async (field, text) => { await p.click('textbox', field); await p.evaluate('document.activeElement.select()'); await p.type(text); },
  /** Picks from a list, once both are there. */
  choose: (label, value) => until(() => p.evaluate(`(() => { const s = [...document.querySelectorAll('label')].find((l) => l.textContent === ${JSON.stringify(label)})?.control; const o = [...s?.options ?? []].find((o) => o.textContent === ${JSON.stringify(value)}); if (!o) return false; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`), `"${value}" under "${label}"`),
  at: () => p.evaluate('location.hash'),
  focused: (words) => until(() => p.evaluate(`document.activeElement?.textContent === ${JSON.stringify(words)}`), `the focus on "${words}"`),
  again: async () => { await p.lookAway(); await p.lookBack(); },
});
/** Every table row that a query gives. */
export const rowsOf = (s) => (sql) => s.sqlite.prepare(sql).all().map((r) => ({ ...r }));
/** The same four layouts for every new screen: [name, options, script]. */
export const LAYOUTS = [
  ['in dark', { dark: true }, ''],
  ['at 200% text size, 320 pixels wide', { width: 320 }, 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; });'],
  ['at 200% text size with wide letters', {}, 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; document.documentElement.style.letterSpacing = "0.05em"; });'],
  ['at 200% text size, 320 pixels wide, with wide letters', { width: 320 }, 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; document.documentElement.style.letterSpacing = "0.05em"; });'],
  ['on a wide screen', { width: 1200, height: 800 }, ''],
];

/** Makes an account and gives what it can do. s: from serve. */
export function another(s, n, name = `Quiet River ${n}`) {
  const [id, account, token] = [`made-up-account-${n}`, `made-up-other-${n}`, `made-up-session-of-person-${n}`];
  const day = new Date(NOW).toISOString().slice(0, 10);
  s.sqlite.prepare('INSERT INTO accounts (id, zone, created_at, ref, display_name) VALUES (?, ?, ?, ?, ?)').run(id, 'Europe/London', NOW, account, name);
  s.sqlite.prepare('INSERT INTO consents (account_id, agreed_at, words_version) VALUES (?, ?, ?)').run(id, NOW, SIGN_IN_SETTINGS.CONSENT_VERSION);
  s.sqlite.prepare('INSERT INTO sessions (token_hash, account_id, created_day, renewed_day, ends_day) VALUES (?, ?, ?, ?, ?)').run(createHash('sha256').update(token).digest('hex'), id, day, day, '2028-03-06');
  const cookie = { ...s.cookie, value: token };
  return { id, name, cookie, ...acting(s, { ...s.headers, cookie: `__Host-session=${token}`, 'x-account': account }) };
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
    count: async (units, group = null, ago = 0) => {
      const [now, then] = [0, ago].map((ms) => new Date(s.clock.now - ms).toISOString());
      return post('/v1/submissions', { op_id: crypto.randomUUID(), units, source: 'TAP', group_id: group, claimed_occurred_at: then, sent_at: now });
    },
  };
}
