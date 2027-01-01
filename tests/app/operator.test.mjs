// The operator's page (#165 part 6), in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { PERSON, buildApp, chrome, only, serve, until } from './lib/page.mjs';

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

    page('a description is taken away and allowed again, each with a reason', async (p, s) => {
      await p.enter();
      await p.choose('What to do', 'Take away what the group says it is for');
      await p.click('button', 'Do this');
      await p.shows('Say why. The people concerned will read it.');
      assert.deepEqual(s.all('SELECT * FROM measures'), []);
      await p.write('Why', 'Made-up reason');
      await p.click('button', 'Do this');
      await p.shows('Done.');
      await p.find('heading', 'In force');
      await p.fits('something in force');
      await p.write('Why it is lifted', 'Made-up change of mind');
      await p.click('button', 'Lift this');
      await p.find('heading', 'Done earlier');
      assert.deepEqual(s.all('SELECT kind, why, lifted_why FROM measures'), [{ kind: 'GROUP_ABOUT', why: 'Made-up reason', lifted_why: 'Made-up change of mind' }]);
    }),

    page('a name is given to whoever is chosen, the reported person first', async (p, s) => {
      await p.enter();
      await p.choose('What to do', 'Give somebody a neutral name');
      await p.choose('Who', 'Amber Kite');
      await p.write('Why', 'Made-up reason');
      await p.click('button', 'Do this');
      await p.shows('Done.');
      assert.deepEqual(s.all('SELECT account_id FROM measures'), [{ account_id: s.third.id }]);
      await p.choose('What to do', 'Give somebody a neutral name');
      await p.write('Why', 'Made-up reason');
      await p.click('button', 'Do this');
      await p.shows(/About\s+Quiet River 9/);
      await until(() => s.all('SELECT account_id FROM measures').length === 2, 'the second');
      assert.ok(s.all('SELECT account_id FROM measures').some((m) => m.account_id === s.owner.id));
    }),

    page('suspending an only owner shows which groups go first, and these are hidden and then deleted after a question', async (p, s) => {
      const other = await s.owner.create('Quiet Hill');
      await p.enter();
      const act = async (what, group) => { await p.choose('What to do', what); if (group) await p.choose('Which group', group); await p.write('Why', 'Made-up reason'); await p.click('button', 'Do this'); };
      await act('Suspend somebody’s account');
      await p.shows('They are the only owner of these groups. Hide and delete each first:');
      await p.fits('the groups that go first');
      for (const name of ['Quiet Hill', 'Harbour Walk']) {
        await act('Hide a group', name);
        await p.shows('Done.');
        await act('Delete a hidden group', name);
        await p.shows('This can’t be undone.');
        assert.ok(s.all('SELECT id FROM groups').length > (name === 'Quiet Hill' ? 1 : 0), 'not before the answer');
        await p.click('button', 'Delete');
        await p.shows('Done.');
      }
      assert.deepEqual(s.all('SELECT id FROM groups'), []);
      assert.ok(other);
    }, { reported: true }),

    page('what the server refuses is said: not hidden yet, and done already', async (p, s) => {
      await p.enter();
      const act = async (what, why) => { await p.choose('What to do', what); await p.write('Why', why); await p.click('button', 'Do this'); };
      await act('Delete a hidden group', 'Made-up reason');
      await p.click('button', 'Delete');
      await p.shows('Hide the group first.');
      await act('Hide a group', 'Made-up reason');
      await p.shows('Done.');
      await act('Hide a group', 'Another reason');
      await p.shows('This is done already, with another reason.');
      assert.equal(s.all('SELECT * FROM measures').length, 1);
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
