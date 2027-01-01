// Public groups on the screens, in a real browser (#151, part 2). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const binary = findBrowser();
const WHO = 'Who can join';
const FIELD = 'What is this group for? (optional)';

test('Public groups on the screens', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** "Open Harbour" is public and Quiet River 9 runs it; River 8 is in it too. role: what the person is there. */
  const page = (name, run, { role = 'none', at = 'groups', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.rows = rowsOf(s);
    [s.me, s.other, s.third] = [acting(s, s.headers), another(s, 9), another(s, 8)];
    const made = await s.other.change('create', { key: crypto.randomUUID(), name: 'Open Harbour', about: 'For anybody who likes.', agreed: true, public: true });
    s.group = made.group;
    await s.third.change('join-public', { group: s.group, agreed: true });
    await s.third.count(70, s.group);
    if (role !== 'none') await s.me.change('join-public', { group: s.group, agreed: true });
    if (role === 'owner') s.sqlite.prepare("UPDATE group_members SET role = 'OWNER', may_invite = 1 WHERE account_id = 'made-up-account-1'").run();
    const p = handy(await browser.open(`${s.url}/#${at.replace('*', s.group)}`, options));
    p.text = () => p.evaluate("document.querySelector('main').innerText");
    p.select = async (selector, value) => {
      await until(() => p.evaluate(`!!document.querySelector('${selector} option[value="${value}"]')`), `the choice ${value}`);
      await p.evaluate(`(() => { const s = document.querySelector('${selector}'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    };
    await run(p, s);
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });
  const kinds = (s, name) => s.rows(`SELECT visibility FROM groups WHERE name = '${name}'`).map((g) => g.visibility);

  await Promise.all([
    page('a public group is made after being told who sees what', async (p, s) => {
      await p.shows('Private: only with your invitation');
      await p.select('#kind', 'public');
      await p.shows('Anyone signed in sees the name, what it is for and your display name, as soon as you make it. Nobody checks them first.');
      await p.shows('Anybody you make an owner has their name shown in the same way.');
      await p.shows('This can’t be changed later.');
      await p.shows('Owners see each member’s display name and one total each for the month, without the days.');
      assert.match(await p.text(), /Everybody signed in sees it/);
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /who sees what/);
      await p.click('button', 'Create group');
      await p.shows('Morning Kite is ready. You are its owner.');
      await p.shows('Anyone signed in can join it from the list of public groups.');
      assert.ok(!(await p.text()).includes('Invite people'));
      assert.deepEqual(kinds(s, 'Morning Kite'), ['PUBLIC']);
    }, { at: 'create' }),

    page('a group is private unless public is chosen', async (p, s) => {
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /what members see/);
      await p.click('button', 'Create group');
      await p.shows('Morning Kite is ready');
      assert.deepEqual(kinds(s, 'Morning Kite'), ['PRIVATE']);
    }, { at: 'create' }),

    page('choosing private after a lost public try says that the group is public', async (p, s) => {
      await p.select('#kind', 'public');
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /who sees what/);
      await p.meet('/v1/groups/create', 'lose the answer');
      await p.click('button', 'Create group');
      await p.shows('was not made, as far as the app can tell');
      await p.meet('', null);
      await p.select('#kind', 'private');
      await p.click('checkbox', /what members see/); // another choice, so it is asked again
      await p.click('button', 'Create group');
      await p.shows('The group was made already, as a public group');
      assert.deepEqual(kinds(s, 'Morning Kite'), ['PUBLIC']);
    }, { at: 'create' }),

    page('a public group is found and joined, after being told what owners see', async (p, s) => {
      await p.click('link', 'Find a public group');
      await p.shows('For anybody who likes.');
      await p.shows('Run by Quiet River 9');
      assert.ok(!(await p.text()).includes('Quiet River 8'));
      assert.equal(await p.evaluate("document.querySelectorAll('main a .about').length"), 0); // the words are not part of the link
      await p.click('link', /Open Harbour/);
      await p.shows('Owners see your display name and one total for what you contributed to this group in the month, without the days.');
      await p.shows('If an owner later makes you an owner, your name is shown to everybody signed in.');
      await p.shows('Everybody signed in sees the group’s total, rounded down to 100. You may have counted most of the first one.');
      await p.shows('You can add at most 10,000 a day to a public group, unless you are one of its owners.');
      await p.click('button', 'Join group');
      await p.shows('Tick the box if you want to join.');
      await p.click('checkbox', /who sees what/);
      await p.click('button', 'Join group');
      await p.shows('You are in Open Harbour now.');
      assert.equal(s.rows("SELECT count(*) AS n FROM group_members WHERE account_id = 'made-up-account-1'")[0].n, 1);
    }),

    page('a member sees the owners and their own counts, and nobody else and no total', async (p, s) => {
      await s.me.count(5, s.group);
      await p.again();
      await p.shows('Run by Quiet River 9');
      await p.shows('Your contributions this month');
      await p.shows('You can add at most 10,000 a day to this group.');
      await p.shows('Everybody signed in sees the group’s total, rounded down to 100. You may have counted most of the first one.');
      const text = await p.text();
      assert.match(text, /\b5\b/);
      for (const word of ['Quiet River 8', 'Group total', '70', '75', 'Invite']) assert.ok(!text.includes(word), word);
      await p.click('button', 'Leave group');
      await p.shows('You can join again from the list.');
    }, { role: 'member', at: 'group.*' }),

    page('the list of a member’s groups holds no total of a public one', async (p) => {
      await p.shows('Open Harbour');
      await p.shows('Public · Member');
      await p.shows('No total yet');
      assert.ok(!(await p.text()).includes('in total'));
    }, { role: 'member' }),

    page('a member of a public group counts for it', async (p, s) => {
      await p.select('#group', s.group);
      await p.write('How many?', '7');
      await p.click('button', /Submit this number/);
      await until(() => s.rows("SELECT 1 FROM ledger WHERE account_id = 'made-up-account-1' AND units = 7 AND group_id IS NOT NULL").length, 'the count stored');
    }, { role: 'member', at: 'count' }),

    page('who is made an owner is told that their name is shown to everybody', async (p) => {
      await p.shows('You are an owner, so your display name is shown to everybody signed in.');
      await p.shows('Group total');
      await p.shows('Quiet River 8');
    }, { role: 'owner', at: 'group.*' }),

    page('an owner of a public group is offered no links, and is told what making an owner shows', async (p) => {
      await p.shows('Anyone signed in can join from the list of public groups.');
      const text = await p.text();
      assert.match(text, /Everybody signed in sees it/);
      for (const word of ['Invite', 'invitation link', 'Withdraw all links']) assert.ok(!text.includes(word), word);
      await p.click('button', 'Options for Quiet River 8');
      await p.shows('their display name is shown to everybody signed in');
      assert.ok(!(await p.text()).includes('Let them invite'));
    }, { role: 'owner', at: 'manage.*' }),

    page('an owner gets to Manage group from the group, and can change the words there', async (p) => {
      await p.click('link', 'Manage group');
      await p.shows('Anyone signed in can join from the list of public groups.');
    }, { role: 'owner', at: 'group.*' }),

    page('who stops being an owner of a public group is not said to have lost inviting', async (p) => {
      await p.click('button', 'Options for Quiet River 9');
      await p.click('button', 'Stop them being an owner');
      await p.shows('Quiet River 9 is not an owner any more.');
      assert.ok(!(await p.text()).includes('invite any more'));
    }, { role: 'owner', at: 'manage.*' }),

    page('a member who opens Manage group by its address is told that it is for owners', async (p) => {
      await p.shows('Only owners can manage a public group.');
      assert.ok(!(await p.text()).includes('Delete'));
    }, { role: 'member', at: 'manage.*' }),

    page('before a public group is made, its owner is told what a first total can show', async (p) => {
      await p.select('#kind', 'public');
      await p.shows('Its total, rounded down to 100, is shown to everybody signed in once 5 people have counted. One of them may have counted most of the first total, and your name is beside it.');
    }, { at: 'create' }),

    page('a member of a public group is shown its rounded total, and is told so where there is none yet', async (p, s) => {
      await p.shows('No total yet. It is shown rounded down to 100, once at least 5 people have counted and it has reached 100.');
      s.sqlite.prepare('UPDATE group_figures SET published_units = 1200 WHERE group_id = ?').run(s.group);
      await p.again();
      await p.shows('1,200');
      await p.shows('Rounded down to 100, and updated at most every 15 minutes.');
    }, { role: 'member', at: 'group.*' }),

    page('the total is shown in the list of one’s groups, of public groups and before joining', async (p, s) => {
      await p.shows('Run by Quiet River 9');
      s.sqlite.prepare('UPDATE group_figures SET published_units = 1200 WHERE group_id = ?').run(s.group);
      await p.again();
      await p.shows('Total: 1,200');
      await p.click('link', /Open Harbour/);
      await p.shows('1,200');
      await p.shows('Rounded down to 100');
      await p.click('checkbox', /who sees what/);
      await p.click('button', 'Join group');
      await p.shows('You are in Open Harbour now.');
      await p.click('link', 'See your groups');
      await p.shows(/1,200\s+in total/);
    }, { at: 'find' }),

    page('an owner can remove somebody, who can then join again', async (p, s) => {
      await p.click('button', 'Options for Quiet River 8');
      await p.click('button', 'Remove from the group');
      await p.shows('Removed, they can join again from the list. Blocked, they can’t, and that can’t be undone.');
      await p.click('button', 'Remove');
      await p.shows('Quiet River 8 is not in the group any more. They can join again from the list.');
      assert.equal((await s.third.change('join-public', { group: s.group, agreed: true })).group, s.group);
    }, { role: 'owner', at: 'manage.*' }),

    page('an owner can remove and block somebody', async (p, s) => {
      await p.click('button', 'Options for Quiet River 8');
      await p.click('button', 'Remove from the group');
      await p.click('button', 'Remove and block');
      await p.shows('Quiet River 8 is removed and blocked. They can’t join this group again.');
      assert.equal((await s.third.change('join-public', { group: s.group, agreed: true })).code, 'GROUP_NOT_FOUND');
    }, { role: 'owner', at: 'manage.*' }),

    ...LAYOUTS.map(([how, options, before]) => page(`the new screens fit ${how}`, async (p, s) => {
      await p.shows('Run by Quiet River 9');
      await p.fits('the list');
      await p.click('link', /Open Harbour/);
      await p.shows('Owners see your display name');
      await p.fits('joining');
      await p.evaluate("location.hash = 'create'");
      await p.shows(WHO);
      await p.select('#kind', 'public');
      await p.shows('Nobody checks them first.');
      await p.fits('making');
    }, { at: 'find', ...options, before })),
  ]);
});
