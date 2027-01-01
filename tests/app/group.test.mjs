// The page of one group, invitation links and what owners can do, in a real browser (#134 scope 3, 5, 6, 9 and 10). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { focus } from './lib/audit.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { PERSON, buildApp, chrome, only, serve, until } from './lib/page.mjs';

const DAY = 86_400_000;
const LONG = 'W'.repeat(40);
const COPY = "globalThis.copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { globalThis.copied = text; } } });";
const binary = findBrowser();

test('One group: its page, links and owner tools', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** "Harbour Walk" belongs to PERSON, or with mine: false to Quiet River 9. Quiet River 9 and Amber Kite are in it too. early: since two days ago, and before() moves the clock on. */
  const page = (name, run, { mine = true, at = 'group', before = () => {}, early = false, script = '', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    if (early) s.clock.now -= 2 * DAY;
    s.rows = rowsOf(s);
    [s.me, s.other, s.third] = [acting(s, s.headers), another(s, 9), another(s, 8, 'Amber Kite')];
    s.owner = mine ? s.me : s.other;
    s.group = await s.owner.create('Harbour Walk');
    const token = await s.owner.link(s.group);
    for (const person of [s.me, s.other, s.third]) await person.join(token);
    s.ref = (id) => s.rows(`SELECT ref FROM group_members WHERE group_id = '${s.group}' AND account_id = '${id}'`)[0]?.ref;
    s.member = (id) => { const [m] = s.rows(`SELECT role, may_invite FROM group_members WHERE group_id = '${s.group}' AND account_id = '${id}'`); return m && [m.role, m.may_invite]; };
    s.links = () => s.rows('SELECT ends_at FROM group_invitations').map((r) => r.ends_at);
    s.appoint = (id) => s.sqlite.prepare("UPDATE group_members SET role = 'OWNER' WHERE group_id = ? AND account_id = ?").run(s.group, id);
    await before(s);
    const p = handy(await browser.open(`${s.url}/#${at}.${s.group}`, { ...options, before: script }));
    p.lines = (heading) => p.evaluate(`[...[...document.querySelectorAll('main h2')].find((h) => h.textContent.startsWith('${heading}')).parentElement.querySelectorAll('li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim())`);
    p.options = async (name) => { await p.click('button', `Options for ${name}`); await p.fits(`options for ${name}`); };
    await run(p, s);
    assert.ok(!p.asked.some((url) => url.includes(s.group) || url.includes(token)), 'the group was asked for in an address');
    assert.ok(!(await p.evaluate('document.title')).includes('Harbour'));
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });

  await Promise.all([
    page('members see the total, one figure each from A to Z, and only their own days', async (p) => {
      await p.shows(/Harbour Walk\s+Group total\s+1,122/);
      assert.deepEqual(await p.lines('Members'), ['Blue Lantern you 9', 'Quiet River 9 owner 1,105']);
      assert.deepEqual(await p.lines('Your contributions this month'), ['31 January 2027 7', '29 January 2027 2']);
      assert.deepEqual(await p.evaluate("[...document.querySelectorAll('main .tag')].map((e) => e.textContent)"), ['Draft wording', 'you', 'owner']);
      await p.shows('Members see each other’s display names and one total each for the month, without the days. Those totals are updated once a day. Somebody who leaves or is removed isn’t listed any more, but the group’s total keeps what they counted');
      await p.shows('Yours is up to date, the others are updated once a day. What others add on the last day of a month is only in the group’s total.');
      await p.shows('January 2027');
      await p.shows('earlier months');
      await p.fits('the page');
    }, {
      mine: false,
      early: true,
      before: async (s) => {
        for (const units of [1000, 100]) await s.other.count(units, s.group);
        await s.me.count(2, s.group);
        s.clock.now += DAY;
        await s.other.count(5, s.group);
        await s.third.count(8, s.group);
        await s.third.change('leave', { group: s.group });
        s.clock.now += DAY;
        await s.me.count(4, s.group);
        await s.me.count(3, s.group);
        await s.me.count(900);
        await s.other.count(50, s.group); // today, so not yet
      },
    }),

    page('a member without current consent is listed without a total', async (p) => {
      await p.shows(/Group total\s+9\s/);
      assert.deepEqual(await p.lines('Members'), ['Amber Kite Not shown', 'Blue Lantern you owner 0', 'Quiet River 9 0']);
      await p.shows('a member who hasn’t agreed to the current consent wording: they are listed, but without a total.');
      await p.fits('not shown');
    }, { early: true, before: async (s) => { await s.third.count(9, s.group); s.clock.now += 2 * DAY; s.sqlite.prepare('DELETE FROM consents WHERE account_id = ?').run(s.third.id); } }),

    page('it is reached from the list, and what others counted is there on the next day', async (p, s) => {
      await p.click('link', 'Groups');
      await p.click('link', /Harbour Walk/);
      await p.find('heading', 'Group');
      await p.shows('None yet this month.');
      await p.fits('nothing yet');
      await s.other.count(5, s.group);
      await s.me.count(2, s.group);
      await p.again();
      await p.shows(/Group total\s+2\s/);
      await p.shows(/Quiet River 9\s+0/);
      s.clock.now += DAY;
      await p.again();
      await p.shows(/Group total\s+7\s/);
      await p.shows(/Quiet River 9\s+5/);
      await p.click('link', 'Back to Groups');
      await p.shows(/Harbour Walk\s+You are an owner\s+7 in total/);
    }, { at: 'home', early: true }),

    page('a group that can’t be read says so, and is read again', async (p) => {
      await p.shows('Harbour Walk');
      await p.block('*/v1/group');
      await p.again();
      await p.shows('This group can’t be loaded.');
      await p.fits('failed');
      await p.block();
      await p.click('button', 'Try again');
      await p.shows('Harbour Walk');
    }),

    page('for who isn’t in it, a group of others, a deleted one and an unknown one look the same', async (p, s) => {
      const said = [];
      const foreign = await s.other.create('Morning Walk');
      const gone = await s.other.create('Evening Walk');
      await s.other.change('delete', { group: gone, agreed: true });
      for (const screen of ['group', 'manage', 'invite']) {
        for (const id of [foreign, gone, 'nothing', '']) {
          await p.evaluate("location.hash = '#home'");
          await p.find('heading', 'Home');
          await p.evaluate(`location.hash = '#${screen}.${id}'`);
          await p.shows('You’re not in this group, or it has gone.');
          said.push(await p.evaluate("[...document.querySelector('main').children].slice(1).map((e) => e.innerText).join()")); // all but the heading
        }
      }
      assert.equal(new Set(said).size, 1);
      await p.fits('not there');
    }),

    page('a person leaves after a question, and what they counted stays', async (p, s) => {
      await p.click('button', 'Leave group');
      await p.shows('Leave Harbour Walk?');
      await p.shows('You won’t be listed any more, but others may be able to work out your number.');
      await p.fits('the question');
      await p.click('button', 'Stay');
      assert.deepEqual(s.member(PERSON.id), ['MEMBER', 0]);
      await p.click('button', 'Leave group');
      await p.click('button', 'Leave');
      await p.shows('You have left Harbour Walk.');
      await p.focused('Group');
      await p.fits('left');
      assert.equal(s.member(PERSON.id), undefined);
      assert.equal(s.rows('SELECT total_units FROM group_counters')[0].total_units, 6);
      await p.click('link', 'See your groups');
      await p.shows('You’re not in a group.');
    }, { mine: false, before: (s) => s.me.count(6, s.group) }),

    page('a failure to leave is told, and after a lost answer the screen shows that it was done', async (p, s) => {
      await p.click('button', 'Leave group');
      await p.block('*/v1/groups/leave');
      await p.click('button', 'Leave');
      await p.shows('The app couldn’t be reached.');
      assert.deepEqual(s.member(PERSON.id), ['MEMBER', 0]);
      await p.block();
      await p.meet('/v1/groups/leave', 'lose the answer');
      await p.click('button', 'Leave group');
      await p.click('button', 'Leave');
      await p.shows('You’re not in this group, or it has gone.');
      assert.equal(s.member(PERSON.id), undefined);
    }, { mine: false }),

    page('the only owner is told why they can’t leave, also if they became it just before', async (p, s) => {
      await p.shows('You are the only owner');
      assert.ok(!(await p.tree()).some((n) => n.role === 'button' && n.name === 'Leave group'));
      s.appoint(s.other.id);
      await p.again();
      await p.find('button', 'Leave group');
      assert.ok(!(await p.text()).includes('You are the only owner'));
      await s.other.change('leave', { group: s.group });
      await p.click('button', 'Leave group');
      await p.click('button', 'Leave');
      await p.shows('You haven’t left');
      await p.shows('You are the only owner');
      assert.deepEqual(s.member(PERSON.id), ['OWNER', 1]);
    }),

    page('a member who may not invite can’t, and one who may gets nothing else', async (p, s) => {
      await p.shows('Harbour Walk');
      assert.deepEqual((await p.tree()).filter((n) => n.role === 'link' && /Manage|Invite/.test(n.name)), []);
      await p.evaluate(`location.hash = '#manage.${s.group}'`);
      await p.shows('Only owners, and members they allow, can invite.');
      await p.fits('not allowed');
      await s.other.change('member', { group: s.group, member: s.ref(PERSON.id), owner: false, may_invite: true });
      await p.click('link', 'Back to the group');
      await p.shows(/Blue Lantern\s+you\s+can invite/);
      await p.click('link', 'Invite');
      await p.find('heading', 'Invite');
      await p.find('button', 'Make an invitation link');
      const text = await p.text();
      for (const words of ['Withdraw', 'Options', 'Delete group']) assert.ok(!text.includes(words), words);
      await p.fits('invite');
    }, { mine: false }),

    page('a link is made for seven days unless another time is chosen, is copied, and lets somebody in', async (p, s) => {
      await p.click('link', 'Manage group');
      await p.find('button', 'Make an invitation link'); // the heading is there before the group
      assert.equal(await p.evaluate("document.querySelector('select').value"), '7');
      s.sqlite.exec('DELETE FROM group_invitations');
      await p.click('button', 'Make an invitation link');
      await p.shows('It works until 7 February 2027 at 10:00');
      assert.deepEqual(s.links(), [s.clock.now + 7 * DAY]);
      await p.shows('Anyone who has it and signs in can join');
      const link = await p.evaluate("document.querySelector('.link').textContent");
      const [address, token] = link.split('#join.');
      assert.equal(address, `${s.url}/`);
      await p.click('button', 'Copy link');
      await p.shows('Copied.');
      assert.equal(await p.evaluate('globalThis.copied'), link);
      await p.fits('a link');
      await p.again(); // from the app that it was sent with
      await p.shows(link);
      assert.equal((await another(s, 7).join(token)).name, 'Harbour Walk');
      assert.ok(!(await p.evaluate('JSON.stringify([{ ...localStorage }, { ...sessionStorage }])')).includes(token));
      for (const [days, words] of [[1, '1 February 2027'], [30, '2 March 2027']]) {
        await p.evaluate(`(() => { const s = document.querySelector('select'); s.value = '${days}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await p.click('button', 'Make an invitation link');
        await p.shows(`It works until ${words}`);
      }
      assert.deepEqual(s.links().sort(), [1, 7, 30].map((d) => s.clock.now + d * DAY));
      await p.evaluate(`location.hash = '#manage.${await s.me.create('Morning Walk')}'`);
      await p.shows('Morning Walk');
      assert.equal(await p.evaluate("document.querySelector('.link')"), null); // it was for the other group
    }, { script: COPY }),

    page('if the browser can’t copy, the person is told how to', async (p) => {
      await p.click('button', 'Make an invitation link');
      await p.click('button', 'Copy link');
      await p.shows('Select the link and copy it yourself.');
    }, { at: 'manage', script: "Object.defineProperty(navigator, 'clipboard', { value: undefined });" }),

    page('too many links are told, and withdrawing all of them ends them', async (p, s) => {
      for (let i = 1; i < 5; i += 1) { await p.click('button', 'Make an invitation link'); await until(() => s.links().length === i + 1, 'a link'); }
      await p.click('button', 'Make an invitation link');
      await p.shows('There are too many working links.');
      await p.click('button', 'Withdraw all links');
      await p.shows('Withdraw all links?');
      await p.fits('the question');
      await p.click('button', 'Keep them');
      assert.equal(s.links().length, 5);
      await p.click('button', 'Withdraw all links');
      await p.click('button', 'Withdraw them');
      await p.shows('No link works any more.');
      assert.deepEqual(s.links(), []);
      assert.equal(await p.evaluate("document.querySelector('.link')"), null);
    }, { at: 'manage' }),

    page('an owner lets a member invite or not, and makes them an owner or not', async (p, s) => {
      await p.find('button', 'Options for Amber Kite');
      assert.deepEqual(await p.lines('Members'), ['Amber Kite Options', 'Quiet River 9 Options']); // not the person
      const press = async (button, is) => { await p.click('button', button); await p.shows(is); };
      await p.options('Quiet River 9');
      await press('Let them invite', /Quiet River 9\s+can invite/);
      assert.deepEqual(s.member(s.other.id), ['MEMBER', 1]);
      await p.options('Quiet River 9');
      await p.shows('Links they have already given keep working');
      await press('Stop them inviting', 'Quiet River 9 can’t invite any more.');
      assert.deepEqual(s.member(s.other.id), ['MEMBER', 0]);
      await p.options('Quiet River 9');
      await p.shows('An owner can do all that you can: also remove you, stop you being an owner, and delete the group.');
      await press('Make an owner', /Quiet River 9\s+owner/);
      assert.deepEqual(s.member(s.other.id), ['OWNER', 0]);
      await p.options('Quiet River 9');
      await press('Stop them being an owner', 'Quiet River 9 is not an owner and can’t invite any more.');
      assert.deepEqual([s.member(s.other.id), s.member(s.third.id)], [['MEMBER', 0], ['MEMBER', 0]]);
      await p.options('Amber Kite');
      await p.click('button', 'Cancel');
      assert.deepEqual(s.member(s.third.id), ['MEMBER', 0]);
    }, { at: 'manage' }),

    page('letting somebody invite who has just been made an owner leaves them an owner', async (p, s) => {
      await p.options('Amber Kite');
      s.appoint(s.third.id);
      await p.click('button', 'Let them invite');
      await p.shows(/Amber Kite\s+owner/);
      assert.deepEqual(s.member(s.third.id), ['OWNER', 1]);
    }, { at: 'manage' }),

    page('stopping somebody inviting who has just been made an owner says that they still can', async (p, s) => {
      await p.options('Amber Kite');
      await p.click('button', 'Let them invite');
      await p.shows(/Amber Kite\s+can invite/);
      await p.options('Amber Kite');
      s.appoint(s.third.id);
      await p.click('button', 'Stop them inviting');
      await p.shows('Amber Kite is an owner now, so they can still invite.');
      assert.ok(!(await p.text()).includes('any more'));
      assert.deepEqual(s.member(s.third.id), ['OWNER', 0]);
    }, { at: 'manage' }),

    page('stopping an owner takes away the right to invite that they had before', async (p, s) => {
      await p.options('Amber Kite');
      await p.click('button', 'Let them invite');
      await p.shows(/Amber Kite\s+can invite/);
      await p.options('Amber Kite');
      await p.click('button', 'Make an owner');
      await p.shows('Amber Kite is an owner now.');
      assert.deepEqual(s.member(s.third.id), ['OWNER', 1]);
      await p.options('Amber Kite');
      await p.click('button', 'Stop them being an owner');
      await p.shows('Amber Kite is not an owner and can’t invite any more.');
      assert.deepEqual(s.member(s.third.id), ['MEMBER', 0]);
    }, { at: 'manage' }),

    page('an owner removes a member after a question, which ends every link', async (p, s) => {
      await p.click('button', 'Make an invitation link');
      await p.shows('It works until');
      await p.options('Amber Kite');
      await p.click('button', 'Remove from the group');
      await p.shows('Remove Amber Kite?');
      await p.shows('They won’t be listed any more.');
      await p.shows('All invitation links end');
      await p.fits('the question');
      await p.click('button', 'Keep them in');
      assert.deepEqual(s.member(s.third.id), ['MEMBER', 0]);
      await p.options('Amber Kite');
      await p.click('button', 'Remove from the group');
      await p.click('button', 'Remove');
      await p.shows('Amber Kite is not in the group any more. All invitation links have ended.');
      assert.deepEqual([s.member(s.third.id), s.links(), await p.evaluate("document.querySelector('.link')")], [undefined, [], null]);
      await p.click('link', 'Back to the group');
      await p.shows(/Group total\s+9\s/);
      assert.deepEqual(await p.lines('Members'), ['Blue Lantern you owner 0', 'Quiet River 9 0']);
    }, { at: 'manage', early: true, before: async (s) => { await s.third.count(9, s.group); s.clock.now += 2 * DAY; } }),

    page('who has stopped being an owner meanwhile, or acts on somebody who has left, is told', async (p, s) => {
      await p.find('button', 'Options for Amber Kite');
      await s.third.change('leave', { group: s.group });
      await p.options('Amber Kite');
      await p.click('button', 'Let them invite');
      await p.shows('Amber Kite has left the group.');
      await p.meet('/v1/groups/member', { status: 503, body: { code: 'STORAGE_TRANSIENT', retryable: true } });
      await p.options('Quiet River 9');
      await p.click('button', 'Let them invite');
      await p.shows('The app couldn’t be reached.');
      await p.meet('', null);
      s.appoint(s.other.id);
      await s.other.change('member', { group: s.group, member: s.ref(PERSON.id), owner: false, may_invite: true });
      await p.options('Quiet River 9');
      await p.click('button', 'Remove from the group');
      await p.click('button', 'Remove');
      await p.shows('You are not an owner any more, so nothing was changed.');
      assert.equal(s.member(s.other.id)[0], 'OWNER');
      assert.ok(!(await p.text()).includes('Delete group'));
      await s.other.change('member', { group: s.group, member: s.ref(PERSON.id), owner: false, may_invite: false });
      await p.click('button', 'Make an invitation link');
      await p.shows('Only owners, and members they allow, can invite.');
    }, { at: 'manage' }),

    page('an owner deletes the group after a tick, and everybody’s own total stays', async (p, s) => {
      await p.shows('Members keep their own totals');
      await p.click('button', 'Delete group');
      await p.shows('Tick the box');
      await p.fits('the tick is missing');
      assert.equal(s.rows("SELECT * FROM groups WHERE state = 'ACTIVE'").length, 1);
      await p.click('checkbox', /can’t be undone/);
      await p.click('button', 'Delete group');
      await p.shows('Harbour Walk is deleted.');
      await p.focused('Manage group');
      await p.fits('deleted');
      assert.deepEqual([s.rows('SELECT * FROM groups'), s.rows('SELECT lifetime_units FROM account_counters WHERE lifetime_units > 0'), s.rows('SELECT gross_added_units AS n FROM global_counter')], [[], [{ lifetime_units: 9 }], [{ n: 9 }]]);
      await p.click('link', 'See your groups');
      await p.shows('You’re not in a group.');
    }, { at: 'manage', before: (s) => s.third.count(9, s.group) }),

    page('after a lost answer to deleting, the screen shows that it was done', async (p, s) => {
      await p.click('checkbox', /can’t be undone/);
      await p.meet('/v1/groups/delete', 'lose the answer');
      await p.click('button', 'Delete group');
      await p.shows('You’re not in this group, or it has gone.');
      assert.deepEqual(s.rows('SELECT * FROM groups'), []);
    }, { at: 'manage' }),

    page('from making a group, joining one and deleting an account, the group is one press away', async (p, s) => {
      await p.shows('You are the only owner of a group:');
      await p.click('link', 'Harbour Walk');
      await p.find('heading', 'Manage group');
      await p.evaluate("location.hash = '#create'");
      await p.write('Group name', 'Morning Kite');
      await p.click('checkbox', /what members see/);
      await p.click('button', 'Create group');
      await p.click('link', 'Invite people');
      await p.find('button', 'Make an invitation link');
      await p.evaluate(`location.hash = '#join.${await s.other.link(await s.other.create('Evening Walk'))}'`);
      await p.click('checkbox', /what members will see/);
      await p.click('button', 'Join group');
      await p.click('link', 'Open the group');
      await p.shows(/Evening Walk\s+Group total/);
    }, { at: 'delete' }),

    ...LAYOUTS.map(([name, options, script]) => page(`the page and the tools ${name}: contrast, sizes and names, and nothing cut off`, async (p, s) => {
      await p.shows(/W{40}\s+Group total/);
      await p.fits('the page');
      await p.evaluate(`location.hash = '#manage.${s.group}'`);
      await p.click('button', 'Make an invitation link');
      await p.shows('It works until');
      await p.click('button', 'Delete group');
      await p.shows('Tick the box');
      await p.fits('the tools');
      await p.options(LONG);
      await p.click('button', 'Remove from the group');
      await p.shows('Remove W');
      await p.fits('the question');
    }, {
      ...options,
      script,
      before: async (s) => {
        s.sqlite.prepare('UPDATE groups SET name = ?').run(LONG);
        s.sqlite.prepare('UPDATE accounts SET display_name = ? WHERE id = ?').run(LONG, s.other.id);
        s.appoint(s.other.id);
        await s.other.count(1000, s.group);
        await s.third.count(5, s.group);
        await s.third.change('leave', { group: s.group });
      },
    })),

    page('names are text and never markup, in their own direction', async (p, s) => {
      for (const name of ['<img src=x onerror=a()>', 'أمين']) {
        s.sqlite.prepare('UPDATE groups SET name = ?').run(name);
        s.sqlite.prepare('UPDATE accounts SET display_name = ? WHERE id = ?').run(name, s.other.id);
        await p.again();
        await p.shows(name);
        assert.equal(await p.evaluate(`[...document.querySelectorAll('main bdi')].filter((e) => e.textContent === ${JSON.stringify(name)}).length`), 2);
      }
    }),

    page('with the keyboard alone an owner makes somebody an owner, and each stop is seen', async (p, s) => {
      await p.find('button', 'Options for Amber Kite');
      const to = async (words) => {
        for (let i = 0; i < 30; i += 1) {
          await p.key('Tab');
          const at = await p.evaluate(`(${focus})()`);
          if (at.tag === 'BODY') continue;
          assert.deepEqual([at.name, at.ring, at.hidden], [at.name, true, false]);
          if (words.test(at.name)) return;
        }
        assert.fail(`Tab never reaches ${words}`);
      };
      await to(/^Options for Amber Kite$/);
      await p.key('Enter');
      await p.shows('An owner can do all that you can');
      if (!/^Make an owner$/.test((await p.evaluate(`(${focus})()`)).name)) await to(/^Make an owner$/);
      await p.key('Enter');
      await p.shows(/Amber Kite\s+owner/);
      assert.deepEqual(s.member(s.third.id), ['OWNER', 0]);
      await p.focused('Manage group');
    }, { at: 'manage' }),
  ]);
});
