// Taking consent back on the screens (#165 Q1, as the Owner changed it), in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { LAYOUTS, acting, another, handy } from './lib/groups.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const BACK = 'You took back your consent';
const COPY = "globalThis.copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { globalThis.copied = text; } } });";
const binary = findBrowser();

test('Taking consent back', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 2 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });
  const page = (name, run, options = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.me = acting(s, s.headers);
    s.count = (table) => s.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
    const p = handy(await browser.open(`${s.url}/`, { before: COPY, ...options }));
    p.says = async (words) => (await p.evaluate('document.body.innerText')).includes(words);
    await run(p, s);
  });

  await Promise.all([
    page('one press on Account does it, the history can be copied, and agreeing again keeps the account', async (p, s) => {
      for (const units of [900, 300]) await s.me.count(units);
      const them = another(s, 9);
      await s.me.join(await them.link(await them.create('Quiet Hill')));
      await p.click('link', 'Account');
      await p.click('button', 'Take back my consent');
      await p.shows(BACK);
      assert.equal(s.count('group_members'), 1);
      await p.focused('Account');
      assert.ok(await p.says('on or soon after 14 February 2027'), 'the day is told');
      assert.ok(!await p.says('Take back my consent'));
      await p.click('button', 'Copy my history');
      await p.shows('Copied.');
      assert.match(await p.evaluate('globalThis.copied'), /\d{4}: 1,200\n.*Lifetime total: 1,200/s);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Agree');
      await until(async () => !await p.says(BACK), 'the word about it to go');
      await p.find('button', 'Take back my consent');
      assert.equal(s.count('group_members'), 1, 'nobody is put back into a group');
    }),

    page('an only owner is told of the group, hands it over, and is out of it', async (p, s) => {
      const group = await s.me.create('Harbour Walk');
      const them = another(s, 9);
      await them.join(await s.me.link(group));
      await p.click('link', 'Account');
      await p.click('button', 'Take back my consent');
      await p.shows('You are still in');
      await p.click('link', 'Harbour Walk');
      await p.click('button', `Options for ${them.name}`);
      await p.click('button', 'Make an owner');
      await p.shows('is an owner now');
      await p.shows('You’re not in this group');
      assert.deepEqual(s.sqlite.prepare('SELECT account_id, role FROM group_members').all().map((r) => ({ ...r })), [{ account_id: them.id, role: 'OWNER' }]);
      await p.click('link', 'Home');
      await p.shows(BACK);
      await until(async () => !await p.says('You are still in'), 'the group to go from the list');
    }),

    page('a page that was open already tells it, with the day, once a count is refused', async (p, s) => {
      await p.click('link', 'Count');
      await p.find('textbox', 'How many?');
      await fetch(`${s.url}/v1/consent/withdraw`, { method: 'POST', headers: s.headers, body: '{}' });
      await p.write('How many?', '4');
      await p.click('button', 'Submit this number');
      await p.shows(BACK);
      assert.equal(s.count('ledger'), 0);
    }),

    page('a lost answer is looked up, and a press that reached nothing is told and works again', async (p, s) => {
      await p.click('link', 'Account');
      await p.find('button', 'Take back my consent');
      await p.block('*/v1/consent/withdraw');
      await p.click('button', 'Take back my consent');
      await p.shows('Your consent was not taken back');
      await p.block();
      await p.meet('/v1/consent/withdraw', 'lose the answer');
      await p.click('button', 'Take back my consent');
      await p.shows(BACK);
      assert.equal(s.count('consents'), 1);
    }),

    ...LAYOUTS.map(([name, options, script]) => page(`it fits ${name}`, async (p, s) => {
      await s.me.create('Harbour Walk');
      await p.click('link', 'Account');
      await p.find('button', 'Take back my consent');
      await p.fits('before');
      await p.click('button', 'Take back my consent');
      await p.shows('You are still in');
      await p.fits('after');
    }, { ...options, before: COPY + script })),
  ]);
});
