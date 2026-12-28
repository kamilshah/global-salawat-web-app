// Screen-level tests for the UX prototype: app.js runs against a small stand-in for the DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../../design/prototype/' + f, import.meta.url), 'utf8');

function boot(tweak) {
  const timers = []; const els = new Map(); const on = {}; let buttons = [];
  const el = (name) => {
    let html = '';
    const e = {
      name, writes: 0, value: '', checked: false, textContent: '', dataset: {}, listeners: {}, focused: 0, open: false,
      get innerHTML() { return html; }, set innerHTML(v) { html = v; e.writes += 1; },
      addEventListener(t, f) { e.listeners[t] = f; }, focus() { e.focused += 1; doc.activeElement = e; },
      contains: (x) => !!x && x.inMain === true,
      querySelector: (q) => $(q), querySelectorAll: () => [],
    };
    return e;
  };
  const $ = (q) => { if (!els.has(q)) els.set(q, el(q)); return els.get(q); };
  const dlg = $('#dlg');
  dlg.querySelectorAll = (q) => {
    if (q !== '[data-i]') return [];
    buttons = [...dlg.innerHTML.matchAll(/data-i="(\d+)">([^<]*)</g)].map(([, i, label]) => ({ label, dataset: { i }, addEventListener(t, f) { this.click = f; } }));
    return buttons;
  };
  dlg.showModal = () => { dlg.open = true; };
  dlg.close = () => { dlg.open = false; if (dlg.onclose) dlg.onclose(); };
  const doc = { body: {}, documentElement: { dataset: {} }, activeElement: null, querySelector: $, addEventListener: (t, f) => { on[t] = f; } };
  let hash = ''; const win = { addEventListener: (t, f) => { on[t] = f; }, scrollTo() {} };
  const location = { get hash() { return hash; }, set hash(v) { hash = '#' + String(v).replace(/^#/, ''); on.hashchange(); }, reload() {} };
  const ctx = vm.createContext({ window: win, document: doc, location, setTimeout: (f) => timers.push(f), clearTimeout: (id) => { if (id) timers[id - 1] = null; } });
  vm.runInContext(read('model.js'), ctx);
  ctx.window.Model = ctx.window.Model || vm.runInContext('Model', ctx);
  let state = null;
  { const M = ctx.window.Model, make = M.createState; let first = true; M.createState = (o) => { const s = make(o); if (first && !o) { first = false; state = s; if (tweak) tweak(s); } return s; }; }
  vm.runInContext(read('app.js'), ctx);
  const app = {
    get state() { return state; },
    $, doc, main: $('#main'), nav: $('#nav'), dlg,
    text: () => $('#main').innerHTML,
    go: (r) => { location.hash = r; },
    act: (act, data = {}) => on.click({ target: { closest: () => ({ dataset: { act, ...data } }) } }),
    press: (label) => { const b = buttons.find((x) => x.label === label); assert.ok(b, 'no dialog button ' + label); b.click(); },
    set: (q, v) => { if (typeof v === 'boolean') $(q).checked = v; else $(q).value = v; },
    run: () => { for (let i = 0; i < timers.length; i++) { const f = timers[i]; timers[i] = null; if (f) f(); } },
    net: (state) => { $('#demo-open').listeners.click(); demo(state); },
    change: (id, value) => $('#main').listeners.change({ target: { id, value } }),
  };
  function demo({ online = true, member = true, data = 'normal', nextDay = false }) {
    app.set('#d-net', online ? 'on' : 'off'); app.set('#d-srv', 'accept'); app.set('#d-data', data); app.set('#d-day', nextDay ? 'next' : 'same'); app.set('#d-tz', 'same'); app.set('#d-mem', member ? 'in' : 'out');
    app.press('Apply');
  }
  return app;
}

function newPerson(a, name = 'Demo Person') {
  a.go('confirm'); a.set('#adult', true); a.act('confirm');
  a.set('#dn', name); a.set('#tz', 'Europe/London'); a.act('profile');
}
const signOut = (a, choice) => { a.act('signout'); if (choice) a.press(choice); };
const waiting = (a) => { a.go('count'); return a.text().match(/Not submitted<\/span> <span class="big">([\d,]+)/)[1]; };

test('counts kept at sign-out on a new account survive, whoever signs in next', () => {
  const a = boot(); signOut(a); newPerson(a, 'Demo First'); a.net({ online: false });
  a.go('count'); a.act('tap'); a.act('tap'); a.act('tap'); signOut(a, 'Keep for this account');
  a.act('signin', { id: '0' }); signOut(a); newPerson(a, 'Demo Second');
  assert.equal(waiting(a), '0');
  signOut(a); a.go('signin');
  assert.match(a.text(), /data-id="1">[^<]*Demo First/);
  a.act('signin', { id: '1' });
  assert.equal(waiting(a), '3');
});

test('a name set by a new account does not carry over to the demo account', () => {
  const a = boot(); signOut(a); newPerson(a, 'Demo First'); signOut(a); a.act('signin', { id: '0' });
  a.go('account');
  assert.doesNotMatch(a.text(), /Demo First/);
});

test('a new person sees their own saved counts', () => {
  const a = boot(); signOut(a); newPerson(a); a.go('count'); a.act('tap'); a.act('submit'); a.run();
  a.go('history');
  assert.match(a.text(), /Lifetime total: <strong>1</);
});

test('rejected counts are never shown as saved, and sign-out warns about them', () => {
  const a = boot(); a.go('count'); a.change('grp', 'g1'); a.net({ online: false }); a.act('tap'); a.act('submit'); a.net({ member: false }); a.net({ member: false, online: true }); a.run();
  a.go('count');
  assert.match(a.text(), /Not counted: see below/);
  a.act('signout');
  assert.equal(a.dlg.open, true);
});

test('a deleted group can no longer be managed', () => {
  const a = boot(); a.go('manage.g2'); a.act('delgroup', { id: 'g2' }); a.set('#gsure', true); a.press('Delete group'); a.go('manage.g2');
  assert.doesNotMatch(a.text(), /Invitation link/);
});

test('after a deletion request the account cannot be used or signed back into', () => {
  const a = boot(); a.go('manage.g2'); a.act('delgroup', { id: 'g2' }); a.set('#gsure', true); a.press('Delete group');
  a.go('delete'); a.set('#sure', true); a.act('delete');
  a.act('signin', { id: '0' }); a.go('history');
  assert.doesNotMatch(a.text(), /Lifetime total/);
});

test('an invitation survives signing in, and is forgotten if abandoned', () => {
  const a = boot(); signOut(a); a.go('join'); a.act('signintojoin'); a.act('signin', { id: '0' });
  assert.match(a.text(), /Join a group/);
  const b = boot(); signOut(b); b.go('join'); b.act('signintojoin'); b.go('welcome'); b.act('signin', { id: '0' });
  assert.doesNotMatch(b.text(), /Join a group/);
});

test('a group whose notice was dismissed can be accepted later', () => {
  const a = boot(); a.go('create'); a.set('#gn', 'Demo New'); a.act('create'); a.run(); a.dlg.close(); a.go(a.text().match(/#group\.\w+|/)[0] || 'groups');
  a.go('groups');
  const id = a.text().match(/#group\.(\w+)"><span>Demo New/)[1];
  assert.ok(!['g1', 'g2'].includes(id));
  a.go('group.' + id);
  assert.match(a.text(), /Read and accept/);
});

test('a background redraw keeps focus on a heading or a link, and leaves the navigation alone', () => {
  for (const focused of [{ tagName: 'H1', sel: 'h1' }, { tagName: 'A', sel: 'a[href="#count"]', href: '#count' }]) {
    const a = boot(); a.go('count'); a.act('tap'); a.act('submit'); a.go('home');
    a.doc.activeElement = { inMain: true, dataset: {}, tagName: focused.tagName, getAttribute: () => focused.href || null };
    const nav = a.nav.writes; const before = a.$(focused.sel).focused;
    a.run();
    assert.equal(a.$(focused.sel).focused, before + 1, focused.sel);
    assert.equal(a.nav.writes, nav);
  }
});

test('actions that need a connection are refused offline', () => {
  const a = boot(); a.net({ online: false }); a.go('create'); a.set('#gn', 'Demo New'); a.act('create');
  assert.equal(a.dlg.open, true);
  a.press('Close'); a.go('groups');
  assert.doesNotMatch(a.text(), /Demo New/);
});

test('nothing is sent until the person presses Submit', () => {
  const a = boot(); a.go('count'); a.act('tap'); a.act('tap'); a.run();
  assert.equal(waiting(a), '2');
  assert.match(a.text(), /data-act="submit">Submit 2</);
  a.act('submit'); a.run();
  assert.equal(waiting(a), '0');
  a.go('history');
  assert.match(a.text(), /Lifetime total: <strong>4,212</);
});

test('signing out with an unsubmitted count warns, and Submit now sends it', () => {
  const a = boot(); a.go('count'); a.act('tap'); a.act('signout');
  assert.equal(a.dlg.open, true);
  a.press('Submit now'); a.act('signin', { id: '0' }); a.go('history');
  assert.match(a.text(), /Lifetime total: <strong>4,211</);
});

const meaning = 'O Allah, send prayers and peace upon our Master Muhammad, and upon his Family and his Companions';

test('the Salawat artwork appears on the welcome and count screens, with the supplied meaning as text', () => {
  for (const [route, file] of [['welcome', 'salawat.jpg'], ['count', 'salawat-text.jpg'], ['home', 'salawat.jpg']]) {
    const a = boot(); a.go(route);
    assert.ok(a.text().includes('src="' + file + '"'), route);
    assert.ok(a.text().includes(meaning), route);
    assert.doesNotMatch(a.text(), /awaiting Owner-approved content/);
  }
});

test('light and dark can be chosen, or left to the device', () => {
  const a = boot(); a.go('account');
  assert.match(a.text(), /id="theme"/);
  const root = a.doc.documentElement.dataset;
  a.change('theme', 'dark'); assert.equal(root.theme, 'dark');
  a.change('theme', 'light'); assert.equal(root.theme, 'light');
  a.change('theme', ''); assert.equal(root.theme, undefined);
});

const selected = (a) => (a.text().match(/<option value="(\w+)" selected>/) || [])[1] || '';

test('the group page links to Count with that group selected', () => {
  const a = boot(); a.go('group.g2');
  assert.match(a.text(), /href="#count\.g2">Count for this group</);
  a.go('count.g2');
  assert.match(a.text(), />Count<\/h1>/);
  assert.equal(selected(a), 'g2');
});

test('after arriving from a group, the person can still change the choice', () => {
  const a = boot(); a.go('count.g2'); a.change('grp', ''); a.act('tap');
  assert.equal(selected(a), '');
});

test('a link to an unread group asks for the notice first, and a link to a group you are not in selects nothing', () => {
  const a = boot(); a.go('create'); a.set('#gn', 'Demo New'); a.act('create'); a.run(); a.dlg.close();
  a.go('count.c3');
  assert.equal(a.dlg.open, true);
  assert.equal(selected(a), '');
  a.press('I understand');
  assert.equal(selected(a), 'c3');
  a.go('count.nope');
  assert.equal(selected(a), '');
});

test('adding a number submits it straight away and says where it goes', () => {
  const a = boot(); a.go('count.g2'); a.act('tap');
  assert.match(a.text(), /Goes to: Demo Study Group/);
  assert.match(a.text(), />Submit this number</);
  a.set('#units', '50'); a.main.listeners.submit({ preventDefault() {}, target: { id: 'manual' } }); a.run();
  assert.equal(waiting(a), '1');
  a.go('history');
  assert.match(a.text(), /Lifetime total: <strong>4,260</);
});

test('every screen carries the Global Salawat brand, outside the content that changes', () => {
  const html = read('index.html');
  const brand = html.match(/<header class="brand">.*<\/header>/);
  assert.ok(brand, 'no brand bar');
  assert.match(brand[0], /src="salawat-mark\.jpg" alt=""/);
  assert.match(brand[0], />Global Salawat</);
  assert.ok(html.indexOf('class="brand"') < html.indexOf('<main'));
  assert.ok(readFileSync(new URL('../../design/prototype/salawat-mark.jpg', import.meta.url)).length > 0);
});

test('Home puts Count Salawat under the artwork, and Count puts the tap button above it', () => {
  const a = boot(); a.go('home');
  assert.ok(a.text().indexOf('src="salawat.jpg"') < a.text().indexOf('>Count Salawat<'));
  a.go('count');
  assert.ok(a.text().indexOf('id="tap"') < a.text().indexOf('src="salawat-text.jpg"'));
});

test('Share my count by WhatsApp shares today’s saved total and submits nothing', () => {
  const a = boot(); a.go('count'); a.act('tap'); a.act('tap');
  assert.match(a.text(), />Share my count by WhatsApp</);
  a.act('whatsapp');
  assert.match(a.dlg.innerHTML, /My Salawat today: 133</);
  assert.match(a.dlg.innerHTML, /2 not submitted yet, so not included/);
  a.press('Close'); a.run();
  assert.equal(waiting(a), '2');
});

test('today’s total can be shared with nothing left to submit', () => {
  const a = boot(); a.go('count');
  assert.doesNotMatch(a.text(), /data-act="whatsapp" disabled/);
  a.act('whatsapp');
  assert.match(a.dlg.innerHTML, /My Salawat today: 133</);
});

test('offline, the shared total leaves out what is not saved, and says so', () => {
  const a = boot(); a.net({ online: false }); a.go('count'); a.act('tap'); a.act('submit'); a.act('whatsapp');
  assert.match(a.dlg.innerHTML, /My Salawat today: 133</);
  assert.match(a.dlg.innerHTML, /1 not saved yet, so not included/);
});

test('a group page shares only that group’s total for today', () => {
  const a = boot(); a.go('group.g1');
  assert.match(a.text(), /data-act="whatsappgroup" data-id="g1"/);
  a.act('whatsappgroup', { id: 'g1' });
  assert.match(a.dlg.innerHTML, /Demo Family Circle, Salawat today: 600</);
  assert.doesNotMatch(a.dlg.innerHTML, /My Salawat|Demo Member/);
});

test('an owner can preview a WhatsApp invitation, without anything being sent', () => {
  const a = boot(); a.go('manage.g2');
  assert.match(a.text(), /data-act="whatsappinvite" data-id="g2">Invite by WhatsApp</);
  a.act('whatsappinvite', { id: 'g2' });
  assert.match(a.dlg.innerHTML, /Join my group Demo Study Group on Global Salawat: demo-invite-link/);
  assert.match(a.dlg.innerHTML, /nothing is sent to WhatsApp/);
});

test('a WhatsApp invitation needs a connection, and someone who cannot invite has no button', () => {
  const a = boot(); a.net({ online: false }); a.go('manage.g2'); a.act('whatsappinvite', { id: 'g2' });
  assert.match(a.dlg.innerHTML, /need to be online/);
  const b = boot(); b.go('group.g1');
  assert.doesNotMatch(b.text(), /whatsappinvite|#manage\.g1/);
});

test('a group share warns that it can show one person’s count, and so do the notices', () => {
  const a = boot(); a.go('group.g1');
  assert.doesNotMatch(a.text(), /Nothing about one person is public/);
  a.act('whatsappgroup', { id: 'g1' });
  assert.match(a.dlg.innerHTML, /this can be one person’s count/);
  for (const r of ['group.g1', 'join', 'privacy']) { const b = boot(); b.go(r); assert.match(b.text(), /share the group’s total for the day outside the group/, r); }
});

test('a pending deletion keeps what is on the device, and finishing it clears it', () => {
  const a = boot((s) => { s.groups = []; });
  a.net({ online: false }); a.go('count'); a.act('tap'); a.act('submit'); a.net({});
  a.go('delete'); a.set('#sure', true); a.act('delete');
  assert.equal(a.state.queue.length, 1);
  a.act('finishdelete');
  assert.equal(a.state.queue.length, 0);
});

test('an unsubmitted count shows its age, gives a reminder, and says it can be lost', () => {
  const a = boot(); a.go('count'); a.act('tap');
  assert.match(a.text(), /Clearing this browser’s data loses it/);
  assert.match(a.text(), /Counted today/);
  a.net({ nextDay: true }); a.go('count');
  assert.match(a.text(), /Waiting since 16 February 2027/);
  assert.match(a.text(), /Submit it soon/);
});

test('name and time zone cannot be changed offline', () => {
  const a = boot(); a.net({ online: false }); a.go('timezone'); a.set('#tz', 'Africa/Lagos'); a.act('zone');
  assert.match(a.dlg.innerHTML, /need to be online/); a.press('Close');
  a.act('rename'); assert.match(a.dlg.innerHTML, /need to be online/);
});

test('each new person confirms their own age, and signing out clears the group choice', () => {
  const a = boot(); signOut(a); newPerson(a); signOut(a); a.go('confirm');
  assert.doesNotMatch(a.text(), /id="adult" checked/);
  const b = boot(); b.go('count.g2'); signOut(b); b.act('signin', { id: '0' }); b.go('count');
  assert.equal(selected(b), '');
});

test('discarding another account’s counts asks first', () => {
  const a = boot(); a.net({ online: false }); a.go('count'); a.act('tap'); signOut(a, 'Keep for this account'); newPerson(a);
  a.go('count'); assert.match(a.text(), /waiting for another account/);
  a.act('dropother'); assert.equal(a.dlg.open, true); a.press('Keep');
  a.go('home'); a.go('count'); assert.match(a.text(), /waiting for another account/);
});

test('a day that does not exist shows History', () => {
  const a = boot(); a.go('day.abc'); assert.doesNotMatch(a.text(), /NaN/);
});

test('sign-up needs the 18+ tick, in order, and protected screens need sign-in', () => {
  const a = boot(); signOut(a);
  a.go('profile'); assert.match(a.text(), /Before you start/);
  a.set('#adult', false); a.act('confirm'); assert.match(a.text(), /Tick the box/);
  for (const r of ['history', 'account', 'group.g1']) { a.go(r); assert.match(a.text(), /Welcome to Global Salawat/, r); }
});

test('deletion needs the tick, a connection and no solely owned group, and then locks the account', () => {
  const a = boot(); a.go('delete'); assert.match(a.text(), /data-act="delete" disabled/);
  const b = boot((s) => { s.groups = []; });
  b.go('delete'); b.set('#sure', false); b.act('delete'); assert.match(b.text(), /Tick the box/);
  b.net({ online: false }); b.go('delete'); b.set('#sure', true); b.act('delete'); assert.doesNotMatch(b.text(), /Deletion in progress/);
  b.press('Close'); b.net({}); b.go('delete'); b.set('#sure', true); b.act('delete');
  b.go('join'); assert.match(b.text(), /Deletion in progress/);
});

test('joining needs the tick and a connection', () => {
  const a = boot(); a.go('join'); a.set('#ack', false); a.act('join'); assert.match(a.text(), /Tick the box/);
  a.net({ online: false }); a.go('join'); a.set('#ack', true); a.act('join'); assert.match(a.dlg.innerHTML, /need to be online/);
});

test('group controls respect roles and membership', () => {
  const a = boot(); a.go('group.g2'); a.act('leave', { id: 'g2' }); assert.match(a.dlg.innerHTML, /only owner/); a.press('Close');
  a.go('manage.g2'); a.act('delgroup', { id: 'g2' }); a.set('#gsure', false); a.press('Delete group'); a.go('manage.g2'); assert.match(a.text(), /Manage group/);
  a.go('manage.g1'); assert.doesNotMatch(a.text(), /Invitation link/);
  const b = boot((s) => { s.groups[0].canInvite = true; }); b.go('manage.g1');
  assert.match(b.text(), /<h1>Invite<\/h1>/); assert.doesNotMatch(b.text(), /Delete group|Options/);
  const c = boot((s) => { s.groups[0].member = false; }); c.go('group.g1'); assert.match(c.text(), /Group not available/);
});

test('sharing is off with nothing saved, the public total has an error state, and only rejected entries can be resent', () => {
  const a = boot(); signOut(a); newPerson(a); a.go('count'); assert.match(a.text(), /data-act="whatsapp" disabled/);
  const b = boot(); b.net({ data: 'error' }); b.go('home'); assert.match(b.text(), /public total can’t be loaded/);
  const c = boot((s) => { s.queue.push({ id: 'q1', units: 1, groupId: null, status: 'queued', open: false, day: 16, source: 'tap' }); });
  c.act('resubmit', { id: 'q1' }); assert.equal(c.state.queue[0].id, 'q1');
});
