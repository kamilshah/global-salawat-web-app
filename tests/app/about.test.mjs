// What a group is for, on the screens, in a real browser (#145, GR-7). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { focus } from './lib/audit.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const binary = findBrowser();
const WIDE = 'W'.repeat(500);
const FIELD = 'What is this group for? (optional)';

test('What a group is for', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** "Harbour Walk" belongs to the person, or with mine: false to Quiet River 9. */
  const page = (name, run, { mine = true, at = 'group', about = 'Read on Fridays.\nBring a chair.', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.rows = rowsOf(s);
    [s.me, s.other] = [acting(s, s.headers), another(s, 9)];
    s.owner = mine ? s.me : s.other;
    s.group = await s.owner.create('Harbour Walk');
    if (about) s.sqlite.prepare('UPDATE groups SET about = ? WHERE id = ?').run(about, s.group);
    s.about = () => s.rows(`SELECT about FROM groups WHERE id = '${s.group}'`)[0].about;
    s.token = await s.owner.link(s.group);
    if (!mine && at !== 'join') await s.me.join(s.token);
    const p = handy(await browser.open(`${s.url}/${at === 'join' ? `#join.${s.token}` : at.startsWith('#') ? at : `#${at}.${s.group}`}`, options));
    p.words = () => p.evaluate("document.querySelector('main .about')?.innerText ?? null");
    p.typed = () => p.evaluate("document.querySelector('textarea')?.value");
    await run(p, s);
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });

  await Promise.all([
    page('members see the words at the top, with their lines, and markup in them does nothing', async (p) => {
      await p.shows('Group total');
      assert.equal(await p.words(), 'Read on Fridays.\nBring <img src=x onerror=alert(1)>');
      assert.equal(await p.evaluate("document.querySelectorAll('main img').length"), 0);
      await p.fits('words');
    }, { mine: false, about: 'Read on Fridays.\nBring <img src=x onerror=alert(1)>' }),

    page('a group without words shows nothing about it', async (p) => {
      await p.shows('Group total');
      assert.equal(await p.words(), null);
    }, { about: null }),

    page('who opens a working link sees the words before joining', async (p) => {
      await p.shows('You’ve been invited to Harbour Walk');
      assert.equal(await p.words(), 'Read on Fridays.\nBring a chair.');
      await p.fits('invitation');
    }, { at: 'join', mine: false }),

    page('a group is made with words, after being told who sees them', async (p, s) => {
      await p.shows('anybody who opens a working invitation link');
      await p.shows('Don’t write anything private');
      await p.shows('Write made-up text');
      await p.write('Group name', 'Morning Kite');
      await p.write(FIELD, 'see example.com');
      await p.click('checkbox', /what members see/);
      await p.click('button', 'Create group');
      await p.shows('Take out links and email addresses');
      await p.fits('what is wrong');
      await p.write(FIELD, 'For the made-up class');
      await p.click('button', 'Create group');
      await p.shows('Morning Kite is ready');
      assert.deepEqual(s.rows("SELECT about FROM groups WHERE name = 'Morning Kite'"), [{ about: 'For the made-up class' }]);
    }, { at: '#create' }),

    page('making a group again with other words shows what was stored', async (p, s) => {
      await p.write('Group name', 'Morning Kite');
      await p.write(FIELD, 'The first words');
      await p.click('checkbox', /what members see/);
      await p.meet('/v1/groups/create', 'lose the answer');
      await p.click('button', 'Create group');
      await p.shows('was not made, as far as the app can tell');
      await p.meet('', null);
      await p.write(FIELD, 'Other words');
      await p.click('button', 'Create group');
      await p.shows('was made already, with these words');
      assert.equal(await p.words(), 'The first words');
      await p.click('link', 'Change them');
      await p.find('heading', 'Manage group');
      assert.deepEqual(s.rows("SELECT about FROM groups WHERE name = 'Morning Kite'"), [{ about: 'The first words' }]);
    }, { at: '#create' }),

    page('an owner changes the words and empties them', async (p, s) => {
      await p.find('button', 'Save');
      assert.equal(await p.evaluate("document.querySelector('textarea').value"), 'Read on Fridays.\nBring a chair.');
      await p.shows('anybody who opens a working invitation link');
      await p.write(FIELD, 'see example.com');
      await p.click('button', 'Save');
      await p.shows('Take out links and email addresses');
      await p.write(FIELD, 'Now on Mondays.');
      await p.click('button', 'Save');
      await p.shows('Saved.');
      assert.equal(s.about(), 'Now on Mondays.');
      await p.evaluate("(document.querySelector('textarea').select(), document.execCommand('delete'))");
      await p.click('button', 'Save');
      await p.shows('Saved.');
      assert.equal(s.about(), null);
      await p.fits('manage');
    }, { at: 'manage' }),

    page('another owner’s words are not overwritten unseen, and what was typed stays', async (p, s) => {
      await p.write(FIELD, 'Mine');
      s.sqlite.prepare('UPDATE groups SET about = ? WHERE id = ?').run('Theirs', s.group);
      await p.again(); // the screen reads the newer words, and what was typed still starts from the older ones
      await p.shows('Theirs');
      await p.click('button', 'Save');
      await p.shows('Another owner has changed these words');
      assert.equal(await p.words(), 'Theirs');
      assert.equal(await p.evaluate("document.querySelector('textarea').value"), 'Mine');
      assert.equal(s.about(), 'Theirs');
      await p.fits('conflict');
      await p.click('button', 'Save');
      await p.shows('Saved.');
      assert.equal(s.about(), 'Mine');
    }, { at: 'manage' }),

    page('with no connection, Save keeps what was typed, which is saved once it is back', async (p, s) => {
      await p.write(FIELD, 'Mine');
      await p.offline(true);
      await p.click('button', 'Save');
      await p.shows('The app couldn’t be reached. Please try again.');
      await p.shows('This group couldn’t be read again');
      assert.equal(await p.typed(), 'Mine');
      await p.fits('no connection');
      await p.offline(false);
      await p.click('button', 'Save');
      await p.shows('Saved.');
      assert.equal(s.about(), 'Mine');
    }, { at: 'manage' }),

    page('coming back to the app with no connection keeps what was typed', async (p) => {
      await p.write(FIELD, 'Mine');
      await p.offline(true);
      await p.again();
      await p.shows('This group couldn’t be read again');
      assert.equal(await p.typed(), 'Mine');
      await p.offline(false); // being back online reads the group again
      await until(async () => !(await p.text()).includes('couldn’t be read again'), 'the group to be read');
      assert.equal(await p.typed(), 'Mine');
    }, { at: 'manage' }),

    page('words that changed meanwhile and can’t be read are not said to be shown', async (p, s) => {
      await p.write(FIELD, 'Mine');
      s.sqlite.prepare('UPDATE groups SET about = ? WHERE id = ?').run('Theirs', s.group);
      await p.meet('/v1/group', { status: 500, body: {} }); // the save is answered, and only the reading after it fails
      await p.click('button', 'Save');
      await p.shows('The app couldn’t be reached. Please try again.');
      assert.equal(await p.words(), 'Read on Fridays.\nBring a chair.');
      await p.meet('', null);
      await p.click('button', 'Save');
      await p.shows('Another owner has changed these words');
      assert.equal(await p.words(), 'Theirs');
      assert.equal(s.about(), 'Theirs');
    }, { at: 'manage' }),

    page('an owner’s own earlier try, whose answer was lost, is not called another owner’s', async (p, s) => {
      await p.write(FIELD, 'First');
      await p.meet('/v1/groups/about', 'lose the answer');
      await p.click('button', 'Save');
      await p.shows('The app couldn’t be reached.');
      await p.meet('', null);
      await p.write(FIELD, 'Second');
      await p.click('button', 'Save');
      await p.shows('Saved.');
      assert.equal(s.about(), 'Second');
    }, { at: 'manage' }),

    page('what is typed while saving goes on stays, and can be saved next', async (p, s) => {
      await p.write(FIELD, 'First part');
      await p.evaluate("((send) => { window.fetch = (...a) => (String(a[0]).includes('/groups/about') ? new Promise((done) => { window.go = () => { window.fetch = send; done(send(...a)); }; }) : send(...a)); })(window.fetch.bind(window))");
      await p.click('button', 'Save');
      await p.click('textbox', FIELD);
      await p.evaluate('document.activeElement.setSelectionRange(10, 10)');
      await p.type(' and more');
      await p.evaluate('go()');
      await p.shows('Saved.');
      assert.equal(await p.typed(), 'First part and more');
      await p.click('button', 'Save');
      await until(() => s.about() === 'First part and more', 'the rest to be saved');
    }, { at: 'manage' }),

    page('who has stopped being an owner meanwhile is told that nothing was changed', async (p, s) => {
      const [{ ref }] = s.rows(`SELECT ref FROM group_members WHERE group_id = '${s.group}' AND account_id != 'made-up-account-9'`);
      await s.other.change('member', { group: s.group, member: ref, owner: true, may_invite: null });
      await p.again();
      await p.write(FIELD, 'Mine');
      await s.other.change('member', { group: s.group, member: ref, owner: false, may_invite: false });
      await p.click('button', 'Save');
      await p.shows('You are not an owner any more, so nothing was changed.');
      assert.equal(s.about(), 'Read on Fridays.\nBring a chair.');
    }, { at: 'manage', mine: false }),

    ...LAYOUTS.map(([layout, options, script]) => page(`500 wide letters stay on the screen ${layout}`, async (p, s) => {
      await p.shows('Group total');
      await p.fits('group page');
      await p.evaluate(`location.hash = 'manage.${s.group}'`);
      await p.find('button', 'Save');
      await p.fits('manage');
    }, { about: WIDE, ...options, before: script })),

    ...[480, 660, 854, 868, 882, 896].map((height) => page(`with the keyboard the whole field is seen on a screen ${height} high`, async (p) => {
      await p.find('button', 'Save');
      let at = {};
      for (let i = 0; i < 30 && at.tag !== 'TEXTAREA'; i += 1) { await p.key('Tab'); at = await p.evaluate(`(${focus})()`); }
      assert.deepEqual([at.tag, at.ring, at.hidden], ['TEXTAREA', true, false]);
    }, { at: 'manage', height, before: 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.letterSpacing = "0.05em"; });' })),

    page('words in another writing direction don’t disturb the line around them', async (p) => {
      await p.shows('Group total');
      assert.equal(await p.evaluate("getComputedStyle(document.querySelector('main .about')).direction"), 'rtl');
      await p.fits('rtl');
    }, { about: 'مجموعة للتجربة.' }),
  ]);
});
