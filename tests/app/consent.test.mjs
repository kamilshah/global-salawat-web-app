// Consent on the screens (#165 part 2), in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { audit } from './lib/audit.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const ASKED = 'Nothing new is counted until you agree';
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
  ]);
});
