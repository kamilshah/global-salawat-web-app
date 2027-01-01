// The screens where a kind of group is switched off (#159), in a real browser. The server is what refuses; these say so. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { acting, another, handy } from './lib/groups.mjs';
import { buildApp, chrome, only, serve } from './lib/page.mjs';

const binary = findBrowser();

test('Groups with switches, on the screens', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** then: what is switched on, once the person is in a private "Quiet Harbour" and another runs a public "Open Harbour". */
  const page = (name, then, run, { at = 'groups', member = true, inShared = false } = {}) => only(t, name, async (t) => {
    const groupKinds = { private: true, public: true };
    const s = await serve(dist, { groupKinds });
    t.after(s.close);
    const me = acting(s, s.headers);
    if (member) {
      s.hidden = await me.create('Quiet Harbour');
      await another(s, 8).join(await me.link(s.hidden));
    }
    s.shared = (await another(s, 9).change('create', { key: crypto.randomUUID(), name: 'Open Harbour', agreed: true, public: true })).group;
    if (inShared) await me.change('join-public', { group: s.shared, agreed: true });
    Object.assign(groupKinds, then);
    s.kinds = groupKinds;
    const p = handy(await browser.open(`${s.url}/#${at.replace('*', s.hidden).replace('+', s.shared)}`));
    p.text = () => p.evaluate("document.querySelector('main').innerText");
    await run(p, s);
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });
  const OFF = { private: false, public: false };
  const not = async (p, ...words) => { const text = await p.text(); for (const word of words) assert.ok(!text.includes(word), word); };

  await Promise.all([
    page('a member of a closed public group is promised no total, no daily room and no way back', { public: false }, async (p) => {
      await p.shows('This group isn’t taking counts just now.');
      await not(p, 'at most 10,000 a day', 'No total yet');
      await p.click('button', 'Leave group');
      await p.shows('Nobody can join this group just now.');
      assert.ok(!(await p.evaluate('document.body.innerText')).includes('join again from the list'));
    }, { at: 'group.+', inShared: true }),

    page('a tick given for one kind does not make the other, when what is switched on changes under it', { private: false }, async (p, s) => {
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /who sees what/);
      Object.assign(s.kinds, { private: true });
      await p.again();
      await p.shows('Who can join');
      await p.click('button', 'Create group');
      await p.shows('Tick the box');
      assert.equal(s.sqlite.prepare("SELECT count(*) AS n FROM groups WHERE name = 'Morning Kite'").get().n, 0);
    }, { at: 'create' }),

    page('no kind is offered before what is switched on has been read', {}, async (p, s) => {
      await p.shows('Who can join');
      await p.meet('/v1/groups', 'lose the answer');
      await p.evaluate("location.hash = 'groups'");
      await p.shows('Your groups can’t be loaded');
      await p.evaluate("location.hash = 'create'");
      await p.shows('This can’t be loaded just now.');
      await not(p, 'Who can join', 'Group name');
      await p.meet('', null);
      await p.click('button', 'Try again');
      await p.shows('Who can join');
    }, { at: 'create' }),

    page('with private closed, an owner can still withdraw the links, and is not offered to let others invite', { private: false }, async (p, s) => {
      await p.click('button', 'Withdraw all links');
      await p.click('button', 'Withdraw them');
      await p.shows('No link works any more.');
      assert.equal(s.sqlite.prepare('SELECT count(*) AS n FROM group_invitations').get().n, 0);
      await not(p, 'You can make a new one');
      await p.click('button', 'Options for Quiet River 8');
      await p.shows('Remove from the group');
      assert.ok(!(await p.evaluate('document.body.innerText')).includes('Let them invite'));
      await p.click('button', 'Remove from the group');
      await p.shows('Nobody can join this group just now.');
      assert.ok(!(await p.evaluate('document.body.innerText')).includes('A new link would let them in'));
    }, { at: 'manage.*' }),

    page('the counting screen says why a closed group is not chosen', { private: false }, async (p) => {
      await p.shows('The group you chose isn’t taking counts just now. Please choose again.');
    }, { at: 'count.*' }),

    page('with both off and no group, the screen says groups are not open and offers nothing', OFF, async (p) => {
      await p.shows('Groups aren’t open yet. Counting works without one.');
      await not(p, 'A problem in a group');
      await not(p, 'Create a group', 'Find a public group', 'Join with an invitation');
    }, { member: false }),

    page('with both off, a group that somebody is in is still there, and takes no counts', OFF, async (p, s) => {
      await p.shows('Quiet Harbour');
      await p.shows('Groups aren’t open just now. You can still open yours, to leave or delete them.');
      await not(p, 'Create a group', 'Find a public group', 'Join with an invitation');
      await p.evaluate(`location.hash = 'group.${s.hidden}'`);
      await p.shows('This group isn’t taking counts just now.');
      await not(p, 'Count for this group');
      await p.evaluate("location.hash = 'count'");
      await p.shows('Tapped and typed numbers');
      await not(p, 'Quiet Harbour');
    }),

    page('with only private on, no public group is offered', { public: false }, async (p) => {
      await p.shows('Create a group');
      await not(p, 'Find a public group');
      await p.evaluate("location.hash = 'create'");
      await p.shows('What members see');
      await not(p, 'Who can join');
    }),

    page('with only public on, a group made is public and no invitation is offered', { private: false }, async (p, s) => {
      await p.shows('Who sees what');
      await not(p, 'Who can join');
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /who sees what/);
      await p.click('button', 'Create group');
      await p.shows('Morning Kite is ready');
      assert.equal(s.sqlite.prepare("SELECT visibility FROM groups WHERE name = 'Morning Kite'").get().visibility, 'PUBLIC');
    }, { at: 'create' }),

    page('the list of public groups says it is not open', { public: false }, async (p) => {
      await p.shows('Public groups aren’t open yet.');
      await not(p, 'Open Harbour', 'There are none yet');
    }, { at: 'find' }),

    page('the address of a public group says so too', { public: false }, async (p) => {
      await p.shows('Public groups aren’t open yet.');
      await not(p, 'Open Harbour', 'Join group');
    }, { at: 'public.+' }),
  ]);
});
