// The display name: what is taken as one, asked for at sign-up, and changed (#134 scope 1, GR-2). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanName, madeUpName } from '../../src/signin/display-name.mjs';
import { service } from './lib/service.mjs';

test('a name is one line of 1 to 40 characters, and is kept as it was meant', () => {
  const same = ['A', 'Blue Lantern', 'n'.repeat(40), '🌙'.repeat(40), 'O’Neill-Smith', 'J. R. Kite', 'أمين', 'می‌خواهم', 'क्‍ष', 'नमस्ते', '李雷', 'Room 101', 'Zoë'];
  for (const name of same) assert.equal(cleanName(name), name, name);
  assert.equal(cleanName('  Blue \u00a0  Lantern '), 'Blue Lantern');
  assert.equal(cleanName('Zoe\u0308'), 'Zoë');
});

test('what is no name, or could mislead or reach somebody, is refused', () => {
  const bad = [undefined, null, 5, ['A'], '', '   ', 'n'.repeat(41), '🌙'.repeat(41), 'a\nb', 'a\tb', 'a\u0000b', 'a\u2028b', 'a\u202eb', 'a\u2066b', 'a\u200bb', '\ufeffab', 'a\u00adb', '\u3164', '\u2800', 'a\u034fb', '\u200d', 'a\u200c', '\u200cab', 'a \u200d b', '\ud800',
    'a@example', 'https://a', 'www.a', 'WWW.A', 'example.com', 'see example.co now', '0000000', '+00 00-00 (000)', 'call 000.0000', '٠٠٠٠٠٠٠', `a${'\u0301'.repeat(4)}`, '\u0301',
    'You', 'YOU', ' you ', 'Former member', 'former  member', 'Ｙｏｕ', 'Owner', 'yo\u200du'];
  for (const name of bad) assert.equal(cleanName(name), null, JSON.stringify(name));
});

test('a made-up name is one that is taken', () => {
  const some = new Set(Array.from({ length: 200 }, () => madeUpName()));
  assert.ok(some.size > 20);
  for (const name of some) assert.equal(cleanName(name), name);
});

test('signing up needs a name, which only the person is told', async (t) => {
  const s = await service(t);
  const p = s.browser();
  await p.choose(1);
  const before = s.rows();
  for (const name of [undefined, null, '', 'a\nb', 'n'.repeat(41), 'You', 5]) {
    const { status, body } = await p.agree({ adult: true, consent: true, zone: 'Europe/London', name });
    assert.deepEqual([status, body.code], [400, 'VALIDATION_FAILED'], String(name));
  }
  assert.deepEqual(s.rows(), before);
  assert.equal((await p.agree({ adult: true, consent: true, zone: 'Europe/London', name: ' Blue  Lantern ' })).status, 201);
  assert.equal(s.rows().accounts[0].display_name, 'Blue Lantern');
  assert.equal((await p.ask('GET /v1/session')).body.name, 'Blue Lantern');
  assert.ok(!JSON.stringify(s.logs).includes('Lantern'));
});

test('a person can change their own name, and nobody else’s', async (t) => {
  const s = await service(t);
  const [p, q] = [s.browser(), s.browser()];
  const [one, two] = [await p.signIn(1), await q.signIn(2)];
  const names = () => Object.fromEntries(s.rows().accounts.map((a) => [a.ref, a.display_name]));
  const change = (who, account, body, headers) => who.ask('POST /v1/me/name', { headers: { 'x-account': account, ...headers }, body });
  const done = await change(p, one.account, { name: '  Amber Kite ' });
  assert.deepEqual([done.status, done.body], [200, { name: 'Amber Kite' }]);
  const after = names();
  assert.deepEqual(after, { [one.account]: 'Amber Kite', [two.account]: two.name });
  for (const body of [{}, { name: 'You' }, { name: '' }, { name: 'Ok', more: 1 }, null, [], '{']) assert.equal((await change(p, one.account, body)).body.code, 'VALIDATION_FAILED', JSON.stringify(body));
  assert.equal((await change(p, two.account, { name: 'Other' })).status, 401); // an old tab of somebody else
  assert.equal((await change(s.browser(), one.account, { name: 'Other' })).status, 401);
  assert.equal((await change(p, one.account, { name: 'Other' }, { origin: 'https://evil.example' })).status, 403);
  assert.deepEqual(names(), after);
  assert.ok(!JSON.stringify(s.logs).includes('Kite'));
});

test('changing a name is counted against the limit', async (t) => {
  const s = await service(t, { limits: { account: async () => false, signIn: async () => true } });
  const p = s.browser();
  const { account, name } = await p.signIn(1);
  assert.equal((await p.ask('POST /v1/me/name', { headers: { 'x-account': account }, body: { name: 'Other' } })).status, 429);
  assert.equal(s.rows().accounts[0].display_name, name);
});

test('a name that arrives as the deletion starts is not stored, and the person is told why', async (t) => {
  let act = null;
  const s = await service(t, { wrap: (db) => ({ ...db, batch: async (steps) => { act?.(); act = null; return db.batch(steps); } }) });
  const p = s.browser();
  const { account } = await p.signIn(1);
  act = () => s.sqlite.exec("UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-01'");
  const { status, body } = await p.ask('POST /v1/me/name', { headers: { 'x-account': account }, body: { name: 'Other' } });
  assert.deepEqual([status, body.code, s.rows().accounts[0].display_name], [409, 'ACCOUNT_DELETING', null]);
});
