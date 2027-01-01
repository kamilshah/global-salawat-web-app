// The operator's page (#165 part 6), in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { PERSON, buildApp, chrome, only, serve } from './lib/page.mjs';

const binary = findBrowser();
const CODE = 'made-up-operator-code-for-tests';
const HALF_HOUR = 30 * 60_000;

test('The operator’s page', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** PERSON is the operator, unless listed is false. Amber Kite has reported Quiet River 9, who owns "Harbour Walk", once or not at all. */
  const page = (name, run, { listed = true, reported = true, before = () => {}, script = '', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist, { operator: { accounts: listed ? [PERSON.account] : [], code: CODE } });
    t.after(s.close);
    [s.me, s.owner, s.third] = [acting(s, s.headers), another(s, 9), another(s, 8, 'Amber Kite')];
    s.group = await s.owner.create('Harbour Walk');
    await s.third.join(await s.owner.link(s.group));
    await s.owner.count(921, s.group);
    s.all = rowsOf(s);
    const member = s.all("SELECT ref FROM group_members WHERE role = 'OWNER'")[0].ref;
    s.report = (more = {}) => s.third.change('report', { group: s.group, key: crypto.randomUUID(), subject: 'MEMBER', member, reason: 'ABUSE', words: 'Made-up words', ...more });
    if (reported) await s.report();
    await before(s);
    const p = handy(await browser.open(`${s.url}/#operator`, { ...options, before: script }));
    p.enter = async (code = CODE) => { await p.write('Operator code', code); await p.click('button', 'Open'); };
    await run(p, s);
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });

  await Promise.all([
    page('the reports are shown after the code, as they were and as it is now, and one is dealt with', async (p, s) => {
      await p.find('heading', 'Reports');
      await p.fits('the code');
      await p.enter('wrong');
      await p.shows('That isn’t the code.');
      await p.enter();
      await p.shows('1 report waits');
      await p.shows('Abuse, hate or bullying');
      await p.shows('Made-up words');
      await p.shows(/Sent by\s+Amber Kite/);
      await p.shows(/About\s+Quiet River 9/);
      assert.ok(!(await p.text()).includes('921'));
      await p.fits('a report');
      await p.click('button', 'Mark as dealt with');
      await p.shows('Say what you did, or why nothing is needed.');
      assert.equal(s.all('SELECT dealt_day FROM reports')[0].dealt_day, null);
      await p.write('What was done, and why', 'Nothing needed');
      await p.click('button', 'Mark as dealt with');
      await p.shows('No report waits');
      await p.shows('Nothing needed');
      await p.focused('Reports');
      assert.equal(s.all('SELECT dealt_why FROM reports')[0].dealt_why, 'Nothing needed');
      await p.fits('dealt with');
    }),

    page('whoever isn’t listed is shown nothing but the reference of their own account', async (p) => {
      await p.shows('There is nothing here for this account.');
      await p.shows(PERSON.account);
      assert.ok(!(await p.tree()).some((n) => n.role === 'textbox'));
      await p.fits('closed');
    }, { listed: false }),

    page('too many wrong codes are told', async (p) => {
      for (let i = 0; i < 5; i += 1) { await p.enter('wrong'); await p.shows('That isn’t the code.'); }
      await p.enter();
      await p.shows('Too many wrong codes.');
    }, { reported: false }),

    page('when a visit has ended the code is asked again, and nothing is dealt with', async (p, s) => {
      await p.enter();
      await p.write('What was done, and why', 'Nothing needed');
      s.clock.now += HALF_HOUR;
      await p.click('button', 'Mark as dealt with');
      await p.find('textbox', 'Operator code');
      assert.ok(!(await p.text()).includes('Made-up words'));
      assert.equal(s.all('SELECT dealt_day FROM reports')[0].dealt_day, null);
    }),

    page('a failure to read or to deal with a report is told', async (p) => {
      await p.enter();
      await p.write('What was done, and why', 'Nothing needed');
      await p.block('*/v1/operator/*');
      await p.click('button', 'Mark as dealt with');
      await p.shows('The app couldn’t be reached.');
      await p.block();
      await p.click('button', 'Mark as dealt with');
      await p.shows('No report waits');
    }),

    page('what was deleted is said to have gone', async (p) => {
      await p.enter();
      await p.shows('The group has been deleted.');
      await p.shows('the words have gone');
      await p.fits('gone');
    }, { before: (s) => s.owner.change('delete', { group: s.group, agreed: true }) }),

    ...LAYOUTS.map(([name, options, script]) => page(`it fits ${name}`, async (p) => {
      await p.enter();
      await p.shows('1 report waits');
      await p.fits(name);
    }, { ...options, script })),
  ]);
});
