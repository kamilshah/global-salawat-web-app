// The display name on the screens, in a real browser (#134 scope 1, GR-2). Synthetic data only.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { cleanName } from '../../src/signin/display-name.mjs';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { audit } from './lib/audit.mjs';
import { PERSON, buildApp, chrome, only, serve, until } from './lib/page.mjs';

const MADE_UP = 'Use a made-up name';
const binary = findBrowser();
const words = (dist) => readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dist, 'assets', f), 'utf8')).join('');

test('The display name', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  const page = (name, run, { signedIn = true, before = () => {}, at = '', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist, { signedIn });
    t.after(s.close);
    before(s);
    s.name = () => s.sqlite.prepare('SELECT display_name AS name FROM accounts').get()?.name;
    const p = await browser.open(`${s.url}/${at}`, options);
    p.value = async () => { await p.find('textbox', 'Display name'); return p.evaluate("document.querySelector('#name').value"); };
    p.write = async (text) => { await p.click('textbox', 'Display name'); await p.evaluate("document.querySelector('#name').select()"); await p.type(text); };
    /** A long name moves along inside its field, as in every browser. */
    p.fits = async (what) => assert.deepEqual((await p.evaluate(`(${audit})()`)), [], what);
    await run(p, s);
  });
  const nameless = { before: (s) => s.sqlite.exec('UPDATE accounts SET display_name = NULL') };

  await Promise.all([
    page('sign-up asks for a made-up name, which is filled in, and refuses one that is no name', async (p, s) => {
      for (const link of ['Sign in to count', 'Sign in with Google', PEOPLE[0].name]) await p.click('link', link);
      await p.find('textbox', 'Display name');
      await p.shows(MADE_UP);
      const given = await p.value();
      assert.equal(cleanName(given), given);
      await p.fits('sign-up');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.write('a@example');
      await p.click('button', 'Continue');
      await p.shows('Choose another name');
      assert.equal(s.name(), undefined);
      await p.write('Amber Kite');
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
      assert.equal(s.name(), 'Amber Kite');
    }, { signedIn: false }),

    page('a person changes their name on Account, and is told only once it is saved', async (p, s) => {
      assert.equal(await p.value(), PERSON.name);
      await p.shows(MADE_UP);
      await p.write('You');
      await p.click('button', 'Save name');
      await p.shows('Choose another name');
      await p.shows('an emoji joined from several');
      await p.write('  Amber   Kite ');
      await p.meet('/v1/me/name', { status: 503, body: { code: 'STORAGE_TRANSIENT' } });
      await p.click('button', 'Save name');
      await p.shows('was not saved');
      await p.meet('', null);
      await p.click('button', 'Save name');
      await p.shows('Your name is saved.');
      assert.deepEqual([await p.value(), s.name()], ['Amber Kite', 'Amber Kite']);
      await p.click('link', 'Home');
      await p.click('link', 'Account');
      await until(async () => await p.value() === 'Amber Kite', 'the new name');
      await p.fits('Account');
    }, { at: '#account' }),

    page('who is signed out or being deleted meanwhile is told so, and not to try again', async (p, s) => {
      await p.write('Amber Kite');
      s.sqlite.exec('DELETE FROM sessions');
      await p.click('button', 'Save name');
      await p.shows('Your name was not saved, as you are signed out here.');
      await p.shows('Sign in again');
      assert.ok(!(await p.text()).includes('try again'));
      assert.equal(s.name(), PERSON.name);
      s.startSession();
      await p.lookAway();
      await p.lookBack();
      await until(async () => !(await p.text()).includes('You are signed out here.'), 'signed in again');
      await p.meet('/v1/me/*', { status: 409, body: { code: 'ACCOUNT_DELETING', retryable: true } });
      await p.click('button', 'Save name');
      await p.find('heading', 'Deletion in progress');
    }, { at: '#account' }),

    page('somebody from before is asked once, and can still leave', async (p, s) => {
      await p.find('heading', 'Choose a display name');
      await p.fits('the question');
      await p.click('link', 'Count');
      await p.find('heading', 'Choose a display name');
      await p.click('link', 'Account');
      await p.find('button', 'Sign out');
      await p.find('link', 'Delete account');
      await p.click('link', 'Home');
      await p.write('Amber Kite');
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
      assert.deepEqual([await p.evaluate('document.activeElement.textContent'), s.name()], ['Home', 'Amber Kite']);
      await p.reload();
      await p.find('heading', 'Home');
    }, nameless),

    page('a name of forty wide letters fits, also at 200%, and is text and never markup', async (p) => {
      for (const name of ['W'.repeat(40), '<img src=x onerror=a()>', 'أمين']) {
        await p.write(name);
        await p.click('button', 'Save name');
        await p.shows('Your name is saved.');
        await p.fits(name);
      }
      assert.deepEqual(p.said, []);
    }, { at: '#account', width: 320 }),
  ]);
});

test('an app that is built for real people doesn’t have the words for made-up ones', async (t) => {
  const [mine, real] = [await buildApp(), await buildApp({ define: { 'import.meta.env.VITE_REAL_PEOPLE': '"yes"' } })];
  t.after(() => { mine.remove(); real.remove(); });
  assert.deepEqual([words(mine.dist).includes(MADE_UP), words(real.dist).includes(MADE_UP)], [true, false]);
  assert.deepEqual([words(mine.dist).includes('be your real name'), words(real.dist).includes('be your real name')], [false, true]);
});
