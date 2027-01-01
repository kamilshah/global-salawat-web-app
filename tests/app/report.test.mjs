// "Report a problem" on the screens (#165 part 5), in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { ABOUT, GROUP_SETTINGS } from '../../src/local/test-values.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { PERSON, buildApp, chrome, only, serve } from './lib/page.mjs';

const binary = findBrowser();

test('Report a problem', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** "Harbour Walk" belongs to Quiet River 9. PERSON and Amber Kite are in it too. */
  const page = (name, run, { at = 'report', before = () => {}, script = '', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    [s.me, s.owner, s.third] = [acting(s, s.headers), another(s, 9), another(s, 8, 'Amber Kite')];
    s.group = await s.owner.create('Harbour Walk');
    const token = await s.owner.link(s.group);
    for (const person of [s.me, s.third]) await person.join(token);
    s.stored = () => rowsOf(s)('SELECT subject, reason, words, reporter_id AS reporter, reported_name AS name FROM reports ORDER BY rowid');
    await before(s);
    const p = handy(await browser.open(`${s.url}/#${at}.${s.group}`, { ...options, before: script }));
    p.choose = (label, value) => p.evaluate(`(() => { const s = [...document.querySelectorAll('label')].find((l) => l.textContent === '${label}').control; s.value = [...s.options].find((o) => o.textContent === '${value}').value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await run(p, s);
    assert.ok(!p.asked.some((url) => url.includes(s.group)), 'the group was asked for in an address');
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });
  const ABOUT_WHAT = 'What is it about?';
  const SAFETY = 'Something else about safety';
  const WHY = 'What is wrong?';
  const ready = async (p) => { await p.find('button', 'Send report'); await p.choose(ABOUT_WHAT, SAFETY); await p.choose(WHY, 'Somebody may be in danger'); };

  await Promise.all([
    page('a member reports somebody from the group’s page, and is told first that nobody reads it at once', async (p, s) => {
      await p.click('link', 'Report a problem');
      await p.find('heading', 'Report a problem');
      await p.shows('Nobody reads this at once.');
      await p.shows('999');
      await p.fits('empty');
      await p.click('button', 'Send report');
      await p.shows('Choose what it is about.');
      await p.shows('Choose what is wrong.');
      await p.fits('what is missing');
      await p.choose(ABOUT_WHAT, 'Somebody in the group');
      await p.choose(WHY, 'Something else');
      await p.click('button', 'Send report');
      await p.shows('Choose who it is about.');
      await p.shows('Say in a few words what is wrong.');
      await p.fits('more is missing');
      assert.deepEqual(s.stored(), []);
      await p.choose('Who is it about?', 'Amber Kite');
      await p.write('What happened? (optional)', 'Made-up words');
      await p.click('button', 'Send report');
      await p.shows('Your report is sent.');
      await p.focused('Report a problem');
      await p.fits('sent');
      assert.deepEqual(s.stored(), [{ subject: 'MEMBER', reason: 'OTHER', words: 'Made-up words', reporter: PERSON.id, name: 'Amber Kite' }]);
      await p.click('link', 'Back to the group');
      await p.find('heading', 'Group');
    }, { at: 'group' }),

    page('an owner finds it on the page for managing too', async (p) => {
      await p.click('link', 'Report a problem');
      await p.find('button', 'Send report');
    }, { at: 'manage' }),

    page('after a lost answer it is sent once, and other words are another report', async (p, s) => {
      await ready(p);
      await p.write('What happened? (optional)', 'First');
      await p.meet('/v1/groups/report', 'lose the answer');
      await p.click('button', 'Send report');
      await p.shows('as far as the app can tell');
      await p.fits('not sent');
      await p.click('button', 'Send report');
      await p.shows('as far as the app can tell');
      assert.equal(s.stored().length, 1);
      await p.meet('', null);
      await p.write('What happened? (optional)', 'Second');
      await p.click('button', 'Send report');
      await p.shows('Your report is sent.');
      assert.deepEqual(s.stored().map((r) => r.words), ['First', 'Second']);
    }),

    page('words that are too long are told at once, and stay', async (p, s) => {
      await ready(p);
      await p.write('What happened? (optional)', 'x'.repeat(501));
      await p.click('button', 'Send report');
      await p.shows('Use at most 500 characters.');
      assert.equal(await p.evaluate("document.querySelector('textarea').value.length"), 501);
      assert.deepEqual(s.stored(), []);
    }),

    page('at the limit the screen gives the address to write to', async (p, s) => {
      await ready(p);
      await p.click('button', 'Send report');
      await p.shows('You have sent as many reports as you can today.');
      await p.find('link', ABOUT.contact);
      await p.fits('the limit');
      assert.equal(s.stored().length, GROUP_SETTINGS.MAX_REPORTS);
    }, { before: async (s) => { for (let i = 0; i < GROUP_SETTINGS.MAX_REPORTS; i += 1) await s.me.change('report', { group: s.group, key: crypto.randomUUID(), subject: 'GROUP', reason: 'ABUSE', words: '' }); } }),

    page('who is reported and has just left is told of, and the report can still be sent another way', async (p, s) => {
      await p.find('button', 'Send report');
      await p.choose(ABOUT_WHAT, 'Somebody in the group');
      await p.choose('Who is it about?', 'Amber Kite');
      await p.choose(WHY, 'Abuse, hate or bullying');
      await p.write('What happened? (optional)', 'Made-up words');
      await s.third.change('leave', { group: s.group });
      await p.click('button', 'Send report');
      await p.shows('Amber Kite has left the group.');
      await p.choose(ABOUT_WHAT, SAFETY);
      await p.click('button', 'Send report');
      await p.shows('Your report is sent.');
      assert.deepEqual(s.stored().map((r) => [r.subject, r.words]), [['SAFETY', 'Made-up words']]);
    }),

    page('who is not in the group any more is given the address, there and under Groups', async (p) => {
      await p.shows('You’re not in this group, or it has gone.');
      await p.find('link', ABOUT.contact);
      await p.fits('not in it');
      await p.click('link', 'Groups');
      await p.shows('A problem in a group that you have left?');
      await p.find('link', ABOUT.contact);
      await p.fits('the list');
    }, { before: (s) => s.me.change('leave', { group: s.group }) }),

    ...LAYOUTS.map(([name, options, script]) => page(`it fits ${name}`, async (p) => {
      await p.find('button', 'Send report');
      await p.choose(ABOUT_WHAT, 'Somebody in the group');
      await p.click('button', 'Send report');
      await p.shows('Choose who it is about.');
      await p.fits(name);
    }, { ...options, script })),
    ...LAYOUTS.map(([name, options, script]) => page(`the address fits ${name}`, async (p) => {
      await p.find('link', ABOUT.contact);
      await p.fits(name);
    }, { ...options, script, before: (s) => s.me.change('leave', { group: s.group }) })),
  ]);
});
