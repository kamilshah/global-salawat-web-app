// Consent on the screens (#165 part 2), in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { audit } from './lib/audit.mjs';
import { acting, another } from './lib/groups.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const ASKED = 'Until you agree, nothing new is counted';
const FIRST = 'Agree above first';
const WAITS = 'Agree at the top of this page to send it';
const binary = findBrowser();

test('Consent', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 2 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  const page = (name, run, { signedIn = true, before = () => {} } = {}) => only(t, name, async (t) => {
    const s = await serve(dist, { signedIn });
    t.after(s.close);
    before(s);
    s.count = (table) => s.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
    await run(await browser.open(`${s.url}/`), s);
  });

  await Promise.all([
    page('sign-up makes no account until both boxes are ticked', async (p, s) => {
      for (const link of ['Sign in to count', 'Sign in with Google', PEOPLE[0].name]) await p.click('link', link);
      await p.click('checkbox', /18 or over/);
      await p.click('button', 'Continue');
      await p.shows('Tick the box if you agree');
      assert.equal(s.count('accounts'), 0);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
      assert.deepEqual([s.count('accounts'), s.count('consents')], [1, 1]);
      assert.ok(!(await p.evaluate('document.body.innerText')).includes(ASKED));
    }, { signedIn: false }),

    page('somebody who signed up earlier is asked, what they count waits, and it is sent once they agree', async (p, s) => {
      await p.shows(ASKED);
      assert.deepEqual(await p.evaluate(`(${audit})()`), []);
      await p.click('link', 'Count');
      await p.click('textbox', 'How many?');
      await p.type('7');
      await p.click('button', 'Submit this number');
      await p.shows(WAITS);
      assert.ok(!(await p.evaluate('document.body.innerText')).includes('keeps trying'));
      await p.click('button', 'Agree'); // without the tick
      await p.shows('Tick the box if you agree');
      assert.deepEqual([s.count('consents'), s.count('ledger')], [0, 0]);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Agree');
      await until(() => s.count('ledger') === 1, 'the count to be sent');
      assert.equal(s.count('consents'), 1);
      assert.equal(s.sqlite.prepare('SELECT units FROM ledger').get().units, 7);
      await until(async () => !(await p.evaluate('document.body.innerText')).includes(ASKED), 'the question to go');
    }, { before: (s) => s.sqlite.exec('DELETE FROM consents') }),

    page('a page that was open already asks as soon as a count is refused for it', async (p, s) => {
      await p.click('link', 'Count');
      await p.find('textbox', 'How many?');
      s.sqlite.exec('DELETE FROM consents');
      await p.click('textbox', 'How many?');
      await p.type('4');
      await p.click('button', 'Submit this number');
      await p.shows(ASKED);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Agree');
      await until(() => s.count('ledger') === 1, 'the count to be sent');
    }),

    page('making, inviting, describing and joining say that agreeing comes first, and ask', async (p, s) => {
      const me = acting(s, s.headers);
      const mine = await me.create('Harbour Walk');
      const them = another(s, 9);
      const open = (await them.change('create', { key: crypto.randomUUID(), name: 'Open Field', agreed: true, public: true })).group;
      const token = await them.link(await them.create('Quiet Hill'));
      const refused = async (press, what) => {
        await p.find('button', press);
        assert.ok(!(await p.evaluate('document.body.innerText')).includes(ASKED), what);
        s.sqlite.prepare('DELETE FROM consents WHERE account_id = ?').run('made-up-account-1');
        await p.click('button', press);
        await p.shows(FIRST);
        await p.shows(ASKED);
        await p.click('checkbox', /I agree/);
        await p.click('button', 'Agree');
        await until(async () => !(await p.evaluate('document.body.innerText')).includes(ASKED), `${what}: the question to go`);
        await until(async () => !(await p.evaluate('document.body.innerText')).includes(FIRST), `${what}: the word about it to go too`);
      };
      await p.evaluate("location.hash = 'create'");
      await p.click('textbox', 'Group name');
      await p.type('Amber Kite');
      await p.click('checkbox', /what members see/);
      await refused('Create group', 'making');
      await p.evaluate(`location.hash = 'manage.${mine}'`);
      await refused('Make an invitation link', 'inviting');
      await refused('Save', 'describing');
      await p.evaluate(`location.hash = 'public.${open}'`);
      await p.click('checkbox', /who sees what/);
      await refused('Join group', 'joining a public one');
      await p.evaluate(`location.hash = 'join.${token}'`);
      await p.click('checkbox', /what members will see/);
      await refused('Join group', 'joining');
      assert.equal(s.count('groups'), 3);
    }),

    page('the question does not stand above deleting the account', async (p) => {
      await p.shows(ASKED);
      await p.click('link', 'Account');
      await p.click('link', 'Delete account');
      await p.find('button', 'Delete my account');
      assert.ok(!(await p.evaluate('document.body.innerText')).includes(ASKED));
    }, { before: (s) => s.sqlite.exec('DELETE FROM consents') }),
  ]);
});
