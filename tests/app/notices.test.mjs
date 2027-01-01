// What people are told of what an operator has done (#165 part 6), in a real browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { ABOUT } from '../../src/local/test-values.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { NOW, buildApp, chrome, only, serve, until } from './lib/page.mjs';

const binary = findBrowser();
const ME = 'made-up-account-1';
const DAY = new Date(NOW).toISOString().slice(0, 10);

test('What an operator has done', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** The person owns "Harbour Walk", with Amber Kite in it, and is in "Quiet Hill" of Quiet River 9. */
  const page = (name, run, { before = () => {}, at = 'groups', script = '', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    [s.me, s.owner, s.third] = [acting(s, s.headers), another(s, 9), another(s, 8, 'Amber Kite')];
    [s.mine, s.theirs] = [await s.me.create('Harbour Walk'), await s.owner.create('Quiet Hill')];
    await s.third.join(await s.me.link(s.mine));
    await s.me.join(await s.owner.link(s.theirs));
    s.all = rowsOf(s);
    let n = 0;
    s.done = (kind, target, why = 'Made-up reason') => s.sqlite.prepare(`INSERT INTO measures (id, kind, ${kind.startsWith('GROUP_') ? 'group_id' : 'account_id'}, day, why) VALUES (?, ?, ?, ?, ?)`).run(String(n += 1).padStart(32, '0'), kind, target, DAY, why);
    s.lift = () => s.sqlite.prepare("UPDATE measures SET lifted_day = ?, lifted_why = 'Made-up change of mind'").run(DAY);
    await before(s);
    const p = handy(await browser.open(`${s.url}/#${typeof at === 'function' ? at(s) : at}`, { ...options, before: script }));
    await run(p, s);
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });
  const all = (s) => { for (const [kind, target] of [['GROUP_ABOUT', s.mine], ['GROUP_NAME', s.mine], ['GROUP_HIDDEN', s.theirs], ['ACCOUNT_NAME', ME], ['ACCOUNT_GROUP_DELETED', ME]]) s.done(kind, target); };

  await Promise.all([
    page('the Groups screen says what was done and why, and where to object', async (p, s) => {
      await p.shows('What people read about Renamed group was taken away.');
      await p.shows('Renamed group was given this neutral name.');
      await p.shows('A group that you are in is hidden.');
      await p.shows('Your display name was replaced.');
      await p.shows('A group that you were in was deleted.');
      assert.equal((await p.text()).split('Made-up reason').length, 6);
      await p.shows('If you think this is wrong, write to');
      await p.find('link', ABOUT.contact);
      await p.fits('all of them');
      s.lift();
      await p.again();
      await p.shows('You can write again what people read about Renamed group.');
      await p.shows('You can choose your display name again.');
      await p.shows('Made-up change of mind');
    }, { before: all }),

    page('with nothing done, nothing is said', async (p) => {
      await p.find('link', /Harbour Walk/);
      assert.ok(!(await p.text()).includes('If you think this is wrong'));
    }),

    page('a reason that was lost in a restore is said to be', async (p) => {
      await p.shows('The reason was not kept.');
    }, { before: (s) => s.done('GROUP_NAME', s.mine, null) }),

    page('a hidden group is listed without its name or total, and a member can leave it', async (p, s) => {
      await p.find('link', /Hidden group/);
      assert.ok(!(await p.text()).includes('Quiet Hill'));
      await p.click('link', /Hidden group/);
      await p.shows('This group is hidden after a report.');
      await p.shows('Made-up reason');
      await p.fits('hidden');
      await p.click('button', 'Leave group');
      await p.click('button', 'Leave');
      await p.shows('You have left the group.');
      await p.focused('Group');
      assert.deepEqual(s.all(`SELECT group_id FROM group_members WHERE account_id = '${ME}'`), [{ group_id: s.mine }]);
    }, { before: (s) => s.done('GROUP_HIDDEN', s.theirs) }),

    page('its only owner can’t leave it, and can delete it after a question', async (p, s) => {
      await p.shows('This group is hidden after a report.');
      assert.ok(!(await p.tree()).some((n) => n.name === 'Leave group'));
      await p.click('button', 'Delete group');
      await p.click('button', 'Keep it');
      assert.equal(s.all('SELECT id FROM groups').length, 2);
      await p.click('button', 'Delete group');
      await p.click('button', 'Delete');
      await p.shows('The group is deleted.');
      assert.deepEqual(s.all('SELECT id FROM groups'), [{ id: s.theirs }]);
    }, { before: (s) => s.done('GROUP_HIDDEN', s.mine), at: (s) => `manage.${s.mine}` }),

    page('a suspended person is told on every screen, and what they count waits on the device until it is lifted', async (p, s) => {
      await p.shows('Your account is suspended');
      await p.shows('Made-up reason');
      assert.ok(!(await p.tree()).some((n) => n.role === 'link' && ['Create a group', 'Find a public group', 'Join with an invitation'].includes(n.name)));
      await p.fits('suspended');
      await p.click('link', 'Count');
      await p.shows('Your account is suspended');
      await p.write('How many?', '7');
      await p.click('button', 'Submit this number');
      await p.shows(/waiting|on this device/);
      assert.deepEqual(s.all('SELECT units FROM ledger'), []);
      s.lift();
      await p.reload();
      await until(() => s.all('SELECT units FROM ledger').length === 1, 'the count to be sent');
      assert.ok(!(await p.text()).includes('Your account is suspended'));
    }, { before: async (s) => { await s.me.change('delete', { group: s.mine, agreed: true }); s.done('ACCOUNT_SUSPENDED', ME); } }),

    page('a page that was open already says it as soon as a count is refused for it', async (p, s) => {
      await p.find('textbox', 'How many?');
      await s.me.change('delete', { group: s.mine, agreed: true });
      s.done('ACCOUNT_SUSPENDED', ME);
      await p.write('How many?', '4');
      await p.click('button', 'Submit this number');
      await p.shows('Your account is suspended');
    }, { at: 'count' }),

    page('a suspended person who takes their consent back is told when the account goes, and keeps it by agreeing again', async (p) => {
      await p.click('button', 'Take back my consent');
      await p.shows('You took back your consent');
      await p.shows('will be deleted on or soon after');
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Agree');
      await until(async () => !(await p.text()).includes('You took back your consent'), 'the word about it to go');
      await p.shows('Your account is suspended');
      await p.find('button', 'Take back my consent');
    }, { at: 'account', before: async (s) => { await s.me.change('delete', { group: s.mine, agreed: true }); s.done('ACCOUNT_SUSPENDED', ME); } }),

    page('a name or words that are held say so when they are saved', async (p, s) => {
      await p.write('Display name', 'Calm River');
      await p.click('button', 'Save name');
      await p.shows('Your name was replaced after a report, so you can’t change it now.');
      await p.evaluate(`location.hash = 'manage.${s.mine}'`);
      await p.write(/What is this group for/, 'Other words');
      await p.click('button', 'Save');
      await p.shows('These words were taken away after a report, so you can’t write new ones now.');
    }, { at: 'account', before: (s) => { s.done('ACCOUNT_NAME', ME); s.done('GROUP_ABOUT', s.mine); } }),

    ...LAYOUTS.map(([name, options, script]) => page(`it fits ${name}`, async (p) => {
      await p.shows('If you think this is wrong, write to');
      await p.fits(name);
    }, { ...options, script, before: all })),
  ]);
});
