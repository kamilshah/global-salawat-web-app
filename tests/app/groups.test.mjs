// The list of groups, making one, and joining by a link, in a real browser (#134 scope 2 and 4). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { focus } from './lib/audit.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { PERSON, buildApp, chrome, only, serve, until } from './lib/page.mjs';

const binary = findBrowser();
const LONG = 'W'.repeat(40);

test('Groups: the list, making one and joining', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** run(p, s, token): p is the browser of PERSON, s the server, token a link to the group "Harbour Walk" of somebody else. */
  const page = (name, run, { signedIn = true, at = () => '', before = () => {}, script = '', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist, { signedIn });
    t.after(s.close);
    s.owner = another(s, 9);
    s.group = await s.owner.create('Harbour Walk');
    const token = await s.owner.link(s.group);
    await before(s, token);
    s.rows = rowsOf(s);
    s.members = () => s.rows('SELECT account_id FROM group_members ORDER BY account_id').map((r) => r.account_id);
    const p = handy(await browser.open(`${s.url}/${at(token)}`, { ...options, before: script }));
    p.becomes = ({ cookie }) => p.send('Network.setCookie', cookie); // somebody else signs in, in another tab
    p.kept = () => p.evaluate("sessionStorage.getItem('global-salawat-invitation')");
    await run(p, s, token);
    assert.ok(!p.asked.some((url) => url.includes(token)), 'the link was asked for in an address');
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []); // which the browser says of every refusal
  });

  await Promise.all([
    page('the list shows each group with the role and total, and says so if there is none', async (p, s) => {
      await p.click('link', 'Groups');
      await p.find('heading', 'Groups');
      await p.shows('You’re not in a group. Counting works without one.');
      await p.fits('no group');
      const me = acting(s, s.headers);
      const mine = await me.create(LONG);
      await me.join(await s.owner.link(s.group));
      await me.count(700, mine);
      await me.count(600, mine);
      await s.owner.count(7, s.group);
      s.clock.now += 86_400_000; // what others count is told from the next day on
      await p.lookAway();
      await p.lookBack();
      await p.shows(/W{40}\s+You are an owner\s+1,300 in total/);
      await p.shows(/Harbour Walk\s+Member\s+7 in total/);
      await p.fits('two groups');
    }, { width: 320 }),

    page('a list that can’t be read says so, and is read again', async (p) => {
      await p.block('*/v1/groups');
      await p.click('link', 'Groups');
      await p.shows('Your groups can’t be loaded.');
      await p.fits('failed');
      await p.block();
      await p.click('button', 'Try again');
      await p.shows('You’re not in a group.');
    }),

    page('a group is made with a made-up name and a tick, once, also after a lost answer', async (p, s) => {
      await p.click('link', 'Create a group');
      await p.find('heading', 'Create a group');
      await p.shows('Use a made-up name');
      await p.shows('Members see each other’s display names');
      await p.fits('create');
      await p.click('button', 'Create group');
      await p.shows('Choose another name');
      await p.write('Group name', 'You');
      await p.click('button', 'Create group');
      await p.shows('Choose another name');
      await p.write('Group name', ' Morning  Kite ');
      await p.click('button', 'Create group');
      await p.shows('Tick the box');
      await p.fits('what is missing');
      assert.equal(s.rows('SELECT * FROM groups').length, 1);
      await p.click('checkbox', /what members see/);
      await p.meet('/v1/groups/create', 'lose the answer');
      await p.click('button', 'Create group');
      await p.shows('was not made, as far as the app can tell');
      await p.meet('', null);
      await p.click('button', 'Create group');
      await p.shows('Morning Kite is ready. You are its owner.');
      await p.focused('Create a group');
      assert.deepEqual(s.rows("SELECT name FROM groups WHERE name <> 'Harbour Walk'"), [{ name: 'Morning Kite' }]);
      await p.fits('made');
      await p.click('link', 'See your groups');
      await p.shows(/Morning Kite\s+You are an owner/);
    }, { at: () => '#groups' }),

    page('nobody can make more groups than allowed, and is told so', async (p, s) => {
      const me = acting(s, s.headers);
      for (let i = 0; i < 10; i += 1) await me.create('Test group');
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /what members see/);
      await p.click('button', 'Create group');
      await p.shows('You are in as many groups as you can be.');
    }, { at: () => '#create' }),

    page('a link shows the group’s name, and joins only after a tick', async (p, s, token) => {
      await p.find('heading', 'Join a group');
      await p.shows('You’ve been invited to Harbour Walk.');
      assert.equal(await p.at(), '#join'); // the link itself is out of the address bar
      assert.ok(!(await p.evaluate('document.title')).includes('Harbour'));
      await p.shows('Your display name and one total for what you contributed to this group in the month, without the days');
      await p.fits('the question');
      await p.click('button', 'Join group');
      await p.shows('Tick the box');
      assert.deepEqual(s.members(), [s.owner.id]);
      await p.click('checkbox', /what members will see/);
      await p.meet('/v1/groups/join', 'lose the answer');
      await p.click('button', 'Join group');
      await p.shows('couldn’t be reached');
      await p.meet('', null);
      await p.click('button', 'Join group');
      await p.shows('You are in Harbour Walk now.');
      await p.focused('Join a group');
      assert.deepEqual([s.members(), await p.kept()], [[PERSON.id, s.owner.id], null]);
      await p.fits('joined');
      await p.click('link', 'See your groups');
      await p.shows(/Harbour Walk\s+Member/);
      await p.evaluate('history.back()');
      await p.shows('Open the invitation link that you were sent');
    }, { at: (token) => `#join.${token}` }),

    page('a link that has ended, was withdrawn or is wrong says the same, and is forgotten', async (p, s) => {
      await p.shows('This invitation doesn’t work.');
      await p.fits('ended');
      const words = await p.text();
      assert.equal(await p.kept(), null);
      await p.evaluate("location.hash = '#join.wrong'");
      await p.shows('This invitation doesn’t work.');
      assert.deepEqual([await p.text(), await p.at()], [words, '#join']);
      // Another link that is opened while the screen is there is looked at anew.
      const good = await s.owner.link(s.group);
      await p.evaluate(`location.hash = '#join.${good}'`);
      await p.shows('You’ve been invited to Harbour Walk.');
      assert.equal(await p.at(), '#join');
    }, { at: (token) => `#join.${token}`, before: (s) => s.owner.change('withdraw', { group: s.group }) }),

    page('who is in the group already is told so, and who says not now is not asked again', async (p, s, token) => {
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.click('button', 'Not now');
      await p.find('heading', 'Home');
      assert.equal(await p.kept(), null);
      await acting(s, s.headers).join(token);
      await p.evaluate(`location.hash = '#join.${token}'`);
      await p.shows('You are already in Harbour Walk.');
      assert.equal(await p.kept(), null);
      await p.fits('already in it');
    }, { at: (token) => `#join.${token}` }),

    page('a link that can’t be looked at is kept, and looked at again', async (p) => {
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.block('*/v1/groups/look');
      await p.reload();
      await p.shows('Your invitation can’t be looked at');
      await p.block();
      await p.click('button', 'Try again');
      await p.shows('You’ve been invited to Harbour Walk.');
    }, { at: (token) => `#join.${token}` }),

    page('who comes with a link while signed out signs in first, and then joins', async (p, s) => {
      await p.find('heading', 'Join a group');
      await p.shows('You’ve been invited to a private group.');
      assert.ok(!(await p.text()).includes('Harbour'));
      assert.equal(await p.at(), '#join');
      await p.fits('signed out');
      await p.click('link', 'Sign in to join');
      await p.click('link', 'Sign in with Google');
      await p.click('link', PEOPLE[0].name);
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.click('checkbox', /what members will see/);
      await p.click('button', 'Join group');
      await p.shows('You are in Harbour Walk now.');
      assert.equal(s.members().length, 2);
      await p.reload();
      await p.shows('Open the invitation link that you were sent');
    }, { signedIn: false, at: (token) => `#join.${token}` }),

    page('somebody who has an account comes back to the invitation too, and only once', async (p, s) => {
      s.sqlite.prepare('INSERT INTO sign_in_identities (sub, account_id) VALUES (?, ?)').run(PEOPLE[0].sub, another(s, 8).id);
      await p.click('link', 'Sign in to join');
      await p.click('link', 'Sign in with Google');
      await p.click('link', PEOPLE[0].name);
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.click('link', 'Home');
      await p.find('heading', 'Home');
      await p.evaluate("document.title = 'before'");
      await p.reload();
      await until(() => p.evaluate("document.title !== 'before' && document.querySelector('main h1')?.textContent === 'Home'"), 'Home again');
    }, { signedIn: false, at: (token) => `#join.${token}` }),

    page('signing out forgets the invitation, so that the next person doesn’t get it', async (p, s) => {
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.click('link', 'Account');
      await p.click('button', 'Sign out');
      await p.shows('You are signed out.');
      assert.equal(await p.kept(), null);
    }, { at: (token) => `#join.${token}` }),

    page('deleting the account forgets the invitation', async (p) => {
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.click('link', 'Account');
      await p.click('link', 'Delete account');
      await p.click('checkbox', /can’t be undone/);
      await p.click('button', 'Delete my account');
      await p.find('heading', 'Account deleted');
      assert.equal(await p.kept(), null);
    }, { at: (token) => `#join.${token}` }),

    ...[['while the app is open', (p) => p.again()], ['before the app is opened again', (p) => p.reload()]].map(([when, look]) => page(`an account deleted on another device ${when} leaves no invitation behind`, async (p, s) => {
      await p.shows('You’ve been invited to Harbour Walk.');
      assert.equal((await fetch(`${s.url}/v1/me/delete`, { method: 'POST', headers: s.headers, body: '{}' })).status, 200);
      await look(p);
      await p.find('heading', 'Account deleted');
      assert.equal(await p.kept(), null);
    }, { at: (token) => `#join.${token}` })),

    page('somebody under 18 leaves no invitation behind', async (p) => {
      await p.click('link', 'Sign in to join');
      await p.click('link', 'Sign in with Google');
      await p.click('link', PEOPLE[0].name);
      await p.click('button', 'I am under 18');
      await p.shows('No account has been made.');
      assert.equal(await p.kept(), null);
    }, { signedIn: false, at: (token) => `#join.${token}` }),

    page('somebody else who has signed in meanwhile doesn’t get the invitation, but can open one of their own', async (p, s) => {
      const other = another(s, 8);
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.becomes(other);
      await p.reload();
      await p.shows('Open the invitation link that you were sent');
      assert.equal(await p.kept(), null);
      await p.evaluate(`location.hash = '#join.${await s.owner.link(s.group)}'`);
      await p.shows('You’ve been invited to Harbour Walk.');
      await p.becomes(another(s, 7));
      await p.click('link', 'Account');
      await p.click('button', 'Sign out');
      await p.shows('Somebody else has signed in');
      assert.equal(await p.kept(), null);
    }, { at: (token) => `#join.${token}` }),

    page('nor if they have signed in while the first one was signing up', async (p, s) => {
      await p.click('link', 'Sign in to join');
      await p.click('link', 'Sign in with Google');
      await p.click('link', PEOPLE[0].name);
      await p.find('button', 'Continue');
      await p.becomes(another(s, 8));
      await p.block('*/v1/sign-up');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await until(async () => await p.at() === '#signin.other', 'the words about somebody else');
      assert.equal(await p.kept(), null);
    }, { signedIn: false, at: (token) => `#join.${token}` }),

    page('a link that opens the app is for who is signed in now, whoever it showed last', async (p) => {
      await p.shows('You’ve been invited to Harbour Walk.');
    }, { at: (token) => `#join.${token}`, script: "if (!localStorage.getItem('global-salawat-account')) localStorage.setItem('global-salawat-account', 'somebody-before');" }),

    page('who is signed out meanwhile is told so when making a group or joining one', async (p, s) => {
      await p.shows('You’ve been invited to Harbour Walk.');
      s.sqlite.exec('DELETE FROM sessions WHERE account_id = \'' + PERSON.id + '\'');
      await p.click('checkbox', /what members will see/);
      await p.click('button', 'Join group');
      await p.shows('You haven’t joined, as you are signed out here.');
      await p.shows('Sign in again');
      s.startSession();
      await p.again();
      await until(async () => !(await p.text()).includes('Sign in again'), 'signed in again');
      await p.evaluate("location.hash = '#create'");
      await p.shows('Who can join'); // the screen has read what is switched on, while still signed in
      s.sqlite.exec('DELETE FROM sessions WHERE account_id = \'' + PERSON.id + '\'');
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /what members see/);
      await p.click('button', 'Create group');
      await p.shows('Your group was not made, as you are signed out here.');
      await p.shows('Sign in again');
    }, { at: (token) => `#join.${token}` }),

    page('without a link the screen says how to get in, signed in or not', async (p, s) => {
      await p.click('link', 'I have a group invitation');
      await p.shows('Open the invitation link that you were sent');
      await p.fits('no link');
    }, { signedIn: false }),

    page('a long name fits, and a name is text and never markup', async (p, s) => {
      for (const name of [LONG, '<img src=x onerror=a()>', 'أمين']) {
        s.sqlite.prepare('UPDATE groups SET name = ?').run(name);
        await p.evaluate(`location.hash = '#join.${await s.owner.link(s.group)}'`);
        await p.shows(name);
        await p.fits(name);
        assert.equal(await p.evaluate("document.querySelector('main bdi').textContent"), name);
        await p.click('link', 'Home');
        await p.find('heading', 'Home');
      }
    }, { width: 320 }),

    ...LAYOUTS.map(([name, options, script]) => page(`every new screen ${name}: contrast, sizes and names, and nothing cut off`, async (p, s) => {
      s.sqlite.prepare('UPDATE groups SET name = ?').run(LONG);
      await p.shows('Private groups are joined by invitation.');
      await p.fits('an empty list');
      await p.click('link', 'Create a group');
      await p.click('button', 'Create group');
      await p.shows('Tick the box');
      await p.fits('what is missing');
      await p.write('Group name', LONG);
      await p.click('checkbox', /what members see/);
      await p.click('button', 'Create group');
      await p.shows('is ready');
      await p.fits('made');
      await p.evaluate(`location.hash = '#join.${await s.owner.link(s.group)}'`);
      await p.shows('You’ve been invited to');
      await p.click('button', 'Join group');
      await p.shows('Tick the box');
      await p.fits('an invitation');
      await p.click('checkbox', /what members will see/);
      await p.click('button', 'Join group');
      await p.shows('You are in');
      await p.click('link', 'See your groups');
      await p.shows('in total');
      await p.fits('the list');
      await p.evaluate("location.hash = '#join.wrong'");
      await p.shows('doesn’t work');
      await p.fits('an ended invitation');
    }, { at: () => '#groups', before: () => {}, ...options, script })),

    page('with the keyboard alone somebody joins, and each stop on the way is seen', async (p, s) => {
      await p.shows('You’ve been invited to');
      const to = async (words) => {
        for (let i = 0; i < 20; i += 1) {
          await p.key('Tab');
          const at = await p.evaluate(`(${focus})()`);
          if (at.tag === 'BODY') continue;
          assert.deepEqual([at.name, at.ring, at.hidden], [at.name, true, false]);
          if (words.test(at.name)) return;
        }
        assert.fail(`Tab never reaches ${words}`);
      };
      await to(/what members will see/);
      await p.key(' ');
      await to(/^Join group$/);
      await p.key('Enter');
      await p.shows('You are in Harbour Walk now.');
      assert.equal(s.members().length, 2);
    }, { at: (token) => `#join.${token}` }),
  ]);
});
