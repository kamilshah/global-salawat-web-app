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
  const page = (name, then, run, { at = 'groups', member = true } = {}) => only(t, name, async (t) => {
    const groupKinds = { private: true, public: true };
    const s = await serve(dist, { groupKinds });
    t.after(s.close);
    const me = acting(s, s.headers);
    if (member) s.hidden = await me.create('Quiet Harbour');
    s.shared = (await another(s, 9).change('create', { key: crypto.randomUUID(), name: 'Open Harbour', agreed: true, public: true })).group;
    Object.assign(groupKinds, then);
    const p = handy(await browser.open(`${s.url}/#${at.replace('*', s.hidden).replace('+', s.shared)}`));
    p.text = () => p.evaluate("document.querySelector('main').innerText");
    await run(p, s);
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });
  const OFF = { private: false, public: false };
  const not = async (p, ...words) => { const text = await p.text(); for (const word of words) assert.ok(!text.includes(word), word); };

  await Promise.all([
    page('with both off and no group, the screen says groups are not open and offers nothing', OFF, async (p) => {
      await p.shows('Groups aren’t open yet. Counting works without one.');
      await not(p, 'Create a group', 'Find a public group', 'Join with an invitation');
    }, { member: false }),

    page('with both off, a group that somebody is in is still there, and takes no counts', OFF, async (p, s) => {
      await p.shows('Quiet Harbour');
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
