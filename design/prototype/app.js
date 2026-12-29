// Screens for the UX prototype. State lives in memory only; reload to reset.
(function () {
  'use strict';
  const M = window.Model;
  let s = M.createState();
  const ui = { data: 'normal', signedIn: true, tz: 'Europe/London', travel: false, name: 'You', formKey: 1, error: '', sending: false, deletion: null, consent: false, accounts: [], current: 0, invite: false, notice: '' };
  const $ = (q) => document.querySelector(q);
  const main = $('#main'), dlg = $('#dlg');
  // One entry per account used in this demo, so that switching never loses another account's counts.
  ui.accounts.push({ s, name: ui.name, tz: ui.tz, deletion: null });
  const keep = () => { ui.accounts[ui.current] = { s, name: ui.name, tz: ui.tz, deletion: ui.deletion }; };
  const use = (i) => { ui.current = i; ({ s, name: ui.name, tz: ui.tz, deletion: ui.deletion } = ui.accounts[i]); };
  const others = () => ui.accounts.filter((a, i) => i !== ui.current && a.s.queue.length);
  const n = (x) => x.toLocaleString('en-GB');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const say = (t) => { $('#live').textContent = ''; setTimeout(() => { $('#live').textContent = t; }, 30); };
  const go = (r) => { if (location.hash === '#' + r) render(true); else location.hash = r; };
  const day = (d) => (d === s.todayDay ? 'Today, ' : '') + d + ' February 2027';
  const groupName = (id) => { const g = id && M.groupById(s, id); return g ? g.name : 'Personal only'; };
  const route = () => (location.hash.slice(1) || 'home').split('.');
  const draft = '<span class="tag">draft copy for Owner review</span>';
  const plan = '<span class="tag">proposal: public groups</span>';
  const prop = (id) => '<span class="tag">proposal ' + id + '</span>';
  const PUBLIC = () => ui.data === 'loading' ? '<div class="skeleton" aria-hidden="true"></div><p>Loading…</p>'
    : ui.data === 'error' ? '<p>The public total can’t be loaded just now.</p><button data-act="retry">Try again</button>'
    : ui.data === 'empty' ? '<p>No public figure yet. It appears once enough people have contributed.</p>'
    : '<p class="big">' + n(s.publicTotal) + '</p><p class="muted">Self-reported. Rounded, and updated at most every 15 minutes. ' + draft + '</p>';
  const MEANING = 'O Allah, send prayers and peace upon our Master Muhammad, and upon his Family and his Companions';
  // The Owner's artwork, shown as supplied so the Arabic is never retyped.
  const art = (file, w, h, alt) => '<img class="art"' + (file === 'salawat-text.jpg' ? ' id="count-art"' : ' id="full-art"') + ' src="' + file + '" width="' + w + '" height="' + h + '" alt="' + alt + '">';
  const fullArt = () => art('salawat.jpg', 800, 828, 'The green dome and a minaret, with the Salawat in Arabic. Meaning: ' + MEANING);
  const publicCard = () => '<section class="card"><h2>Salawat submitted by participants</h2>' + PUBLIC() + '</section>';

  let timer;
  function scheduleSync() {
    clearTimeout(timer);
    if (!s.online || !ui.signedIn) return;
    timer = setTimeout(() => {
      ui.sending = true; render();
      timer = setTimeout(() => {
        ui.sending = false;
        const saved = M.sync(s).reduce((a, o) => a + o.units, 0);
        render();
        if (saved) say(saved + ' saved.');
        else if (s.queue.some((o) => o.status === 'waiting')) say('Waiting: a limit was reached. Nothing is lost.');
        else if (s.queue.some((o) => o.status === 'rejected')) say('An entry was not counted. See the message on screen.');
      }, 900);
    }, 1800);
  }

  function queueNotices() {
    let h = ui.notice ? '<div class="note warn">' + esc(ui.notice) + '</div>' : '';
    if (others().length) h += '<div class="note warn">Counts waiting for another account are kept on this device. They won’t be sent from this one. ' + draft + '<div class="row"><button data-act="dropother">Discard them</button></div></div>';
    if (!s.online) h += '<div class="note warn"><strong>Offline.</strong> Your count is kept on this device. What you submit is sent when you reconnect, and is not in your totals until then.</div>';
    for (const o of s.queue) {
      if (o.status === 'waiting') h += '<div class="note warn"><strong>' + n(o.units) + ' waiting.</strong> A limit was reached. We will keep trying; it is not counted yet. <span class="tag">limit value [TBD]</span></div>';
      if (o.status === 'rejected') h += '<div class="note bad"><strong>' + n(o.units) + ' not counted for ' + esc(groupName(o.groupId)) + '.</strong> ' + (o.reason === 'deleted' ? 'The group has been deleted.' : o.reason === 'daily' ? 'It would go over the daily limit of ' + n(s.dailyMax || M.DAILY_MAX) + ' for this public group.' : 'You are no longer a member.') + '<div class="row"><button data-act="resubmit" data-id="' + o.id + '">Count as personal only</button><button data-act="discard" data-id="' + o.id + '">Discard</button></div></div>';
    }
    return h;
  }

  const views = {};
  const blank = () => !s.entries.length && !s.lifetime;
  views.welcome = () => '<h1 class="sr">Welcome to Global Salawat</h1><p>Record your Salawat and see your own total and the shared total.</p>' + fullArt() + '' + publicCard() + '<div class="row"><a class="btn primary wide" href="#signin">Sign in to count</a></div><p><a href="#join">I have a group invitation</a></p>';
  views.signin = () => '<h1>Sign in</h1><div class="placeholder">The sign-in method has not been decided ' + prop('D5') + '</div><p>Signing in gives you access to your account. It does not check who you are.</p><a class="btn primary wide" href="#confirm">Simulate signing in (new person)</a><div class="row"><button class="wide" data-act="signin" data-id="0">Simulate signing in (returning)</button></div>' + ui.accounts.slice(1).map((a, i) => '<div class="row"><button class="wide" data-act="signin" data-id="' + (i + 1) + '">Simulate signing in (made in this demo: ' + esc(i + 1 === ui.current ? ui.name : a.name) + ')</button></div>').join('') + '<p class="muted">You stay signed in until you sign out, or until this browser drops the sign-in after 400 days without opening the app. On a shared device, sign out when you finish.</p>';
  views.confirm = () => '<h1>Before you start</h1><p>This service is for people aged 18 or over.</p><label class="check"><input type="checkbox" id="adult"' + (ui.consent ? ' checked' : '') + '><span>I confirm I am 18 or over and accept the terms. ' + draft + '</span></label><p class="muted">We record only that you confirmed, and when. This is your own declaration, not an age check.</p><div class="placeholder">Terms and privacy notice: not yet written</div>' + (ui.error ? '<p class="error" role="alert">' + ui.error + '</p>' : '') + '<button class="primary wide" data-act="confirm">Continue</button><div class="row"><button class="wide" data-act="under18">I am under 18</button></div>';
  views.under18 = () => '<h1>You can’t sign up</h1><p>This service is for people aged 18 or over. No account has been made.</p><a class="btn" href="#welcome">Back to the start</a>';
  views.profile = () => '<h1>Set up your account</h1><label for="dn">Display name</label><input type="text" id="dn" maxlength="40" value="Demo Person" aria-describedby="dnh"><p id="dnh" class="muted">1 to 40 characters. It doesn’t need to be your real name. Members of your groups see it.</p>' + zoneSelect() + '<p class="muted">Your days start and end in this time zone.</p>' + (ui.error ? '<p class="error" role="alert">' + ui.error + '</p>' : '') + '<button class="primary wide" data-act="profile">Finish</button>';
  const zoneSelect = () => '<label for="tz">Time zone</label><select id="tz">' + ['Europe/London', 'Asia/Karachi', 'Asia/Kuala_Lumpur', 'America/Toronto', 'Africa/Lagos'].map((z) => '<option' + (z === ui.tz ? ' selected' : '') + '>' + z + '</option>').join('') + '</select>';

  views.home = () => {
    const travel = ui.travel ? '<div class="note">This device is in a different time zone. Your account stays on ' + ui.tz + ' unless you change it.<div class="row"><a class="btn" href="#timezone">Review time zone</a><button data-act="keepzone">Keep</button></div></div>' : '';
    let mine;
    if (ui.data === 'loading') mine = '<section class="card" aria-busy="true"><h2>Today</h2><div class="skeleton" aria-hidden="true"></div><p>Loading your totals…</p></section>';
    else if (ui.data === 'error') mine = '<section class="card"><h2>Your totals</h2><p>Your totals can’t be loaded. Nothing has been lost.</p><button data-act="retry">Try again</button></section>';
    else if (ui.data === 'empty' || blank()) mine = '<section class="card"><h2>Today</h2><p class="big">0</p><p>You haven’t counted yet. Your totals appear here after your first saved count.</p></section>';
    else mine = '<section class="card"><h2>Today</h2><p class="big">' + n(M.today(s)) + '</p><p class="muted">Saved, ' + day(s.todayDay).replace('Today, ', '') + ' (' + ui.tz + ') ' + prop('D2') + '</p></section><section class="card"><h2>Your lifetime total</h2><p class="big">' + n(s.lifetime) + '</p><p class="muted">Only you can see this.</p></section>';
    const p = M.pendingUnits(s);
    return '<h1>Home</h1>' + travel + fullArt() + '<a class="btn primary wide art-btn" href="#count">Count Salawat</a>' + (M.draftUnits(s) ? '<div class="note"><strong>' + n(M.draftUnits(s)) + ' not submitted.</strong> <a href="#count">Review and submit</a></div>' : '') + (p > M.draftUnits(s) ? '<div class="note"><strong>' + n(p - M.draftUnits(s)) + ' submitted, not saved yet.</strong> <a href="#count">See status</a></div>' : '') + queueNotices() + mine + publicCard();
  };

  views.count = () => {
    const draftN = M.draftUnits(s), p = M.pendingUnits(s) - draftN, open = M.openBatch(s);
    const options = '<option value="">Personal only</option>' + s.groups.filter((g) => g.member).map((g) => '<option value="' + g.id + '"' + (s.selectedGroup === g.id ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('');
    const rej = M.rejectedUnits(s);
    const state = !p && rej ? 'Not counted: see below' : !p ? 'All saved' : !s.online ? 'Kept on this device' : ui.sending ? 'Sending…' : s.queue.some((o) => o.status === 'waiting') ? 'Waiting to retry' : 'Waiting to send';
    const chosen = s.selectedGroup ? esc(groupName(s.selectedGroup)) : '';
    const to = chosen ? ' to ' + chosen : '';
    return '<h1 class="sr">Count</h1>' +
      '<section class="card one"><div class="draft"><label for="grp">Everything you count goes into</label><select id="grp">' + options + '</select><p class="muted">Tapped and typed numbers both go to <strong>' + (chosen || 'your own total only') + '</strong>' + (chosen ? ' and your own total.' : '.') + '</p></div>' +
      '<div class="counter"><button id="tap" class="primary" data-act="tap"><span>Tap to count one</span></button></div>' +
      art('salawat-text.jpg', 760, 552, 'The Salawat in Arabic. Meaning: ' + MEANING) +
      '<div class="draft"><p class="tally"><span class="muted">Not submitted</span> <span class="big">' + n(draftN) + '</span></p>' +
      '<button class="primary wide" data-act="submit"' + (draftN ? '>Submit ' + n(draftN) + to : ' disabled>Submit') + '</button>' +
      '<button class="wide whatsapp" data-act="whatsapp"' + (M.today(s) ? '' : ' disabled') + '>Share my count by WhatsApp</button>' +
      '<p class="muted">Kept on this device until you submit it.</p><div class="row"><button data-act="untap"' + (open ? '' : ' disabled') + '>Remove one</button> ' + prop('D3') + ' ' + prop('D8') + '</div></div>' +
      '<hr><h2 id="mh">Or type a number</h2><p class="muted">For Salawat you recited away from the app.</p><form id="manual" novalidate><label for="units">How many?</label><input type="text" inputmode="numeric" id="units" autocomplete="off"' + (ui.error ? ' aria-invalid="true" aria-describedby="uerr"' : '') + '>' + (ui.error ? '<p id="uerr" class="error" role="alert">' + ui.error + '</p>' : '') + '<p class="muted">Goes to: ' + esc(groupName(s.selectedGroup)) + '</p><div class="row"><button class="primary">Submit this number' + to + '</button></div></form></section>' +
      '<div class="status"><div class="card"><p class="muted">Saved today</p><p class="big">' + n(M.today(s)) + '</p></div><div class="card"><p class="muted">Submitted, not saved</p><p class="big">' + n(p) + '</p><p class="muted">' + state + '</p></div></div>' +
      queueNotices() +
      '<p class="muted">Counts are your own and self-reported.</p>';
  };

  views.history = () => {
    if (ui.data === 'loading') return '<h1>History</h1><p>Loading…</p>';
    if (ui.data === 'error') return '<h1>History</h1><p>History can’t be loaded.</p><button data-act="retry">Try again</button>';
    const days = [...new Set(s.entries.map((e) => e.day))].sort((a, b) => b - a);
    const list = ui.data === 'empty' || !s.entries.length ? '<p>No counts this month yet.</p><a class="btn primary" href="#count">Count Salawat</a>' : '<ul class="list">' + days.map((d) => '<li><a class="item" href="#day.' + d + '"><span>' + day(d) + '</span><strong>' + n(s.entries.filter((e) => e.day === d).reduce((a, e) => a + e.units, 0)) + '</strong></a></li>').join('') + '</ul>';
    return '<h1>History</h1><p>Lifetime total: <strong>' + n(ui.data === 'empty' ? 0 : s.lifetime) + '</strong></p><h2>February 2027</h2><p class="muted">Days are in ' + ui.tz + '. Daily detail is kept for the current month only. After that only your lifetime total remains.</p>' + list;
  };
  views.day = (d) => '<p><a href="#history">‹ History</a></p><h1>' + day(Number(d)) + '</h1><p class="muted">' + ui.tz + ' ' + prop('D1') + '</p><ul class="list">' + s.entries.filter((e) => e.day === Number(d)).map((e) => '<li><span><strong>' + n(e.units) + '</strong> · ' + e.time + '<br><span class="muted">' + esc(groupName(e.groupId)) + (e.late ? ' · counted in this month’s totals' : '') + '</span></span>' + (e.units ? '<button data-act="correct" data-id="' + e.id + '" aria-label="Correct the entry of ' + e.units + ' at ' + e.time + '">Correct</button>' : '<span class="muted">Nothing left to correct</span>') + '</li>').join('') + '</ul>';

  views.groups = () => {
    if (ui.data === 'loading') return '<h1>Groups</h1><p>Loading…</p>';
    if (ui.data === 'error') return '<h1>Groups</h1><p>Groups can’t be loaded.</p><button data-act="retry">Try again</button>';
    const mine = s.groups.filter((g) => g.member);
    return '<h1>Groups</h1><p>Private groups are joined by invitation. Public groups can be joined by anyone signed in. ' + plan + '</p>' + (mine.length && ui.data !== 'empty' ? '<ul class="list">' + mine.map((g) => '<li><a class="item" href="#group.' + g.id + '"><span>' + esc(g.name) + '<br><span class="muted">' + (g.role === 'owner' ? 'You are an owner' : 'Member') + (g.public ? ' · Public · Yours: ' + n(yours(g.id)) : '') + '</span></span><strong>' + shown(g) + '</strong></a></li>').join('') + '</ul>' : '<p>You’re not in a group. Counting works without one.</p>') + '<div class="row"><a class="btn primary" href="#create">Create a group</a><a class="btn" href="#find">Find a public group</a><a class="btn" href="#join">Join with an invitation</a></div>';
  };
  // Public groups, as the plan proposes them. A to Z, never ordered by size.
  const yours = (id) => s.entries.filter((e) => e.groupId === id).reduce((sum, e) => sum + e.units, 0);
  const shown = (g) => (!g.public || g.role === 'owner' ? n(g.total) : M.figure(g) === null ? '<span class="muted">No figure yet</span>' : n(M.figure(g)));
  const total = (g) => (M.figure(g) === null ? '<p>No figure yet. It appears once enough people have joined. <span class="tag">number [TBD]</span></p>' : '<p class="big">' + n(M.figure(g)) + '</p><p class="muted">Rounded and updated in steps.</p>');
  const owners = (g) => '<p>Run by ' + g.members.filter((m) => m.endsWith('(owner)')).map((m) => esc(m.replace(' (owner)', ''))).join(', ') + '.</p>';
  const ownerSees = 'Owners see your display name and each of your counts in this group. Other members don’t. They don’t see your lifetime total or other groups. ';
  views.find = () => '<p><a href="#groups">‹ Groups</a></p><h1>Public groups</h1><p>Anyone signed in can join these. Each was approved before being listed. ' + plan + '</p><ul class="list">' +
    (M.listed(s).map((g) => '<li><a class="item" href="#public.' + g.id + '"><span>' + esc(g.name) + '<br><span class="muted">' + esc(g.about) + '</span></span></a></li>').join('') || '<li>There are none to join.</li>') + '</ul>';
  views.public = (id) => {
    const g = M.groupById(s, id);
    if (!g || !M.listed(s).includes(g)) return views.find();
    return '<p><a href="#find">‹ Public groups</a></p><h1>' + esc(g.name) + '</h1><p>' + esc(g.about) + '</p>' + owners(g) + '<section class="card"><h2>Group total</h2>' + total(g) + '</section>' +
      '<div class="note"><strong>What is seen</strong><br>' + ownerSees + 'A limit of ' + n(M.DAILY_MAX) + ' a day applies here. ' + draft + '</div><label class="check"><input type="checkbox" id="ackp"><span>I understand what the owners will see.</span></label>' +
      (ui.error ? '<p class="error" role="alert">' + ui.error + '</p>' : '') + '<button class="primary wide" data-act="joinpublic" data-id="' + id + '">Join group</button>';
  };
  const publicPage = (id, g) => {
    const head = '<p><a href="#groups">‹ Groups</a></p><h1>' + esc(g.name) + '</h1><p>' + esc(g.about) + '</p><p class="muted">Public group. ' + plan + '</p>';
    if (!g.approved) return head + '<div class="note warn">Waiting for approval. It isn’t listed until somebody has read its name and description.</div>';
    const mine = s.entries.filter((e) => e.groupId === id && e.units).map((e) => ({ day: e.day, units: e.units }));
    const added = g.anonymous.reduce((sum, a) => sum + a.units, 0);
    return head + owners(g) + '<section class="card"><h2>Your count this month</h2><p class="big">' + n(yours(id)) + '</p></section><section class="card"><h2>Group total</h2>' + (g.role === 'owner' ? '<p class="big">' + n(g.total) + '</p><p class="muted">Exact for owners. Others see it rounded.</p>' : total(g)) + (added ? '<p class="muted">Added by an owner, under no name: ' + n(added) + '</p>' : '') + '</section>' +
      '<div class="note">' + (g.role === 'owner' ? 'You see what each member counts, under “Manage group”. There is no daily limit for you.' : ownerSees + 'Today: ' + n(M.countedOn(s, id, s.todayDay)) + ' of ' + n(s.dailyMax || M.DAILY_MAX) + '.') + ' ' + draft + '</div>' +
      '<a class="btn primary wide" href="#count.' + id + '">Count for this group</a><h2>Your counts</h2><ul class="list">' + (mine.length ? mine.map((r) => '<li><span>' + day(r.day) + '</span><strong>' + n(r.units) + '</strong></li>').join('') : '<li>None yet this month.</li>') + '</ul>' +
      '<div class="row">' + (g.role === 'owner' ? '<a class="btn" href="#manage.' + id + '">Manage group</a>' : '') + '<a class="btn" href="#report.' + id + '">Report a concern</a><button class="danger" data-act="leave" data-id="' + id + '">Leave group</button></div>';
  };
  views.group = (id) => {
    const g = M.groupById(s, id);
    if (!g || !g.member) return '<h1>Group not available</h1><a class="btn" href="#groups">Back to groups</a>';
    if (ui.data === 'loading') return '<h1>Group</h1><p>Loading…</p>';
    if (ui.data === 'error') return '<h1>Group</h1><p>This group can’t be loaded.</p><button data-act="retry">Try again</button>';
    if (g.public) return publicPage(id, g);
    const unread = g.noticeAcknowledged ? '' : '<div class="note warn">Read what members can see before you count here.<div class="row"><button data-act="readnotice" data-id="' + id + '">Read and accept</button></div></div>';
    const rows = g.others.concat(s.entries.filter((e) => e.groupId === id && e.units).map((e) => ({ who: 'You', day: e.day, units: e.units }))).sort((a, b) => b.day - a.day);
    return '<p><a href="#groups">‹ Groups</a></p><h1>' + esc(g.name) + '</h1>' + unread + '<section class="card"><h2>Group total</h2><p class="big">' + n(g.total) + '</p><p class="muted">Contributions to this group only. Your personal total is separate.</p></section>' +
      '<div class="note">Members see each other’s display names and contributions to this group (number and date). They don’t see lifetime totals or other groups. Nothing about one person is public. ' + draft + '</div>' +
      '<a class="btn primary wide" href="#count.' + id + '">Count for this group</a>' +
      '<button class="wide" data-act="whatsappgroup" data-id="' + id + '">Share today’s total on WhatsApp</button>' +
      '<h2>This month’s contributions</h2><ul class="list">' + (rows.length ? rows.map((r) => '<li><span>' + esc(r.who) + '<br><span class="muted">' + day(r.day) + '</span></span><strong>' + n(r.units) + '</strong></li>').join('') : '<li>None yet this month.</li>') + '</ul>' +
      '<h2>Members</h2><ul class="list">' + g.members.map((m) => '<li>' + esc(label(g, m)) + '</li>').join('') + '</ul><p class="muted">Listed A to Z, newest contributions first ' + prop('D7') + '</p>' +
      '<div class="row">' + (g.canInvite ? '<a class="btn" href="#manage.' + id + '">' + (g.role === 'owner' ? 'Manage group' : 'Invite') + '</a>' : '') + '<a class="btn" href="#report.' + id + '">Report a concern</a><button class="danger" data-act="leave" data-id="' + id + '">Leave group</button></div>';
  };
  const label = (g, m) => m + ((g.coOwners || []).includes(m) ? ' (owner)' : '') + ((g.inviters || []).includes(m) ? ' (can invite)' : '');
  // A to Z, each with what they counted this month. Never ordered by amount.
  const managePublic = (id, g) => {
    const counted = (m) => g.others.filter((o) => o.who === m.replace(' (owner)', '')).reduce((sum, o) => sum + o.units, 0);
    return '<p><a href="#group.' + id + '">‹ ' + esc(g.name) + '</a></p><h1>Manage group</h1><section class="card"><h2>Members this month</h2><ul class="list">' +
      g.members.filter((m) => !m.startsWith('You')).sort().map((m) => '<li><span>' + esc(label(g, m)) + '<br><span class="muted">' + n(counted(m)) + '</span></span><button data-act="member" data-id="' + id + '" data-m="' + esc(m) + '">Options<span class="sr"> for ' + esc(m) + '</span></button></li>').join('') +
      '</ul><p class="muted">Removing somebody stops them adding more. What they counted stays, as owners can’t change anyone’s counts.</p></section>' +
      '<section class="card"><h2>Add an anonymous count</h2><p>It goes into the group’s total and the shared total, under nobody’s name.</p><label for="anon">How many?</label><input type="text" inputmode="numeric" id="anon">' + (ui.error ? '<p class="error" role="alert">' + ui.error + '</p>' : '') + '<div class="row"><button class="primary" data-act="addanon" data-id="' + id + '">Add</button></div>' +
      '<ul class="list">' + g.anonymous.map((a, i) => '<li><span>' + n(a.units) + '<br><span class="muted">' + day(a.day) + '</span></span><button data-act="takeanon" data-id="' + id + '" data-m="' + i + '">Take off<span class="sr"> ' + n(a.units) + '</span></button></li>').join('') + '</ul></section>';
  };
  views.manage = (id) => {
    const g = M.groupById(s, id);
    if (!g || !g.member || !(g.role === 'owner' || g.canInvite)) return views.groups();
    if (g.public) return managePublic(id, g);
    const invite = '<section class="card"><h2>Invitation link</h2><label for="exp">Expires</label><select id="exp"><option>No expiry</option><option>After a period you choose [TBD]</option></select><div class="row"><button class="primary" data-act="invite">Create invitation link</button><button data-act="whatsappinvite" data-id="' + id + '">Invite by WhatsApp</button><button data-act="revoke">Revoke links</button></div><p class="muted">Anyone with a working link who signs in can join.</p></section>';
    if (g.role !== 'owner') return '<p><a href="#group.' + id + '">‹ ' + esc(g.name) + '</a></p><h1>Invite</h1>' + invite;
    return '<p><a href="#group.' + id + '">‹ ' + esc(g.name) + '</a></p><h1>Manage group</h1>' + invite +
      '<section class="card"><h2>Members</h2><ul class="list">' + g.members.filter((m) => !m.startsWith('You')).map((m) => '<li><span>' + esc(label(g, m)) + '</span><button data-act="member" data-id="' + id + '" data-m="' + esc(m) + '">Options<span class="sr"> for ' + esc(m) + '</span></button></li>').join('') + '</ul><p class="muted">Owners can’t change or delete anyone’s contributions.</p></section>' +
      '<section class="card"><h2>Delete group</h2><p>This can’t be undone. Members keep their personal totals and the shared total doesn’t change.</p><button class="danger" data-act="delgroup" data-id="' + id + '">Delete group…</button></section>';
  };
  views.report = (id) => '<p><a href="#group.' + id + '">‹ Group</a></p><h1>Report a concern</h1><p>Reports go to the platform safety contact.</p><label for="what">What is it about?</label><select id="what"><option>A member</option><option>Group content, such as its name</option><option>A safety concern</option></select><label for="more">Details</label><textarea id="more" rows="4"></textarea><div class="row"><button class="primary" data-act="report">Send report</button></div>';
  views.create = () => '<p><a href="#groups">‹ Groups</a></p><h1>Create a group</h1><label for="gn">Group name</label><input type="text" id="gn"><label for="gkind">Who can join</label><select id="gkind"><option value="private">Private: only with your invitation</option><option value="public">Public: anyone signed in, after approval</option></select><label for="gabout">What is this group for? (optional)</label><textarea id="gabout" rows="3"></textarea><p class="muted">A public group’s name and description are read by somebody before it is listed, and your display name is shown as its owner. The kind can’t be changed later. You become its owner. ' + plan + '</p>' + (ui.error ? '<p class="error" role="alert">' + ui.error + '</p>' : '') + '<button class="primary wide" data-act="create">Create group</button>';
  views.join = () => '<h1>Join a group</h1><p>You’ve been invited to <strong>Demo Neighbours</strong>. ' + prop('D6') + '</p><div class="note"><strong>What members see</strong><br>Your display name and what you contribute to this group (number and date). Not your lifetime total or other groups. Nothing about you is public. ' + draft + '</div><label class="check"><input type="checkbox" id="ack"><span>I understand what members will see.</span></label>' + (ui.error ? '<p class="error" role="alert">' + ui.error + '</p>' : '') + (ui.signedIn ? '<button class="primary wide" data-act="join">Join group</button>' : '<button class="primary wide" data-act="signintojoin">Sign in to join</button>') + '<p><a href="#invalid">Try an expired link</a></p>';
  views.invalid = () => '<h1>This invitation doesn’t work</h1><p>Ask the person who sent it for a new one.</p><a class="btn" href="#home">Go home</a>';

  views.account = () => '<h1>Account</h1><section class="card"><h2>Profile</h2><ul class="list"><li><span>Display name<br><span class="muted">' + esc(ui.name) + '</span></span><button data-act="rename">Change</button></li><li><span>Sign-in<br><span class="muted">Method not yet decided</span></span></li><li><span>18+ confirmation<br><span class="muted">Given on 2 February 2027 (made up)</span></span></li></ul></section>' +
    '<section class="card"><h2>Appearance</h2><label for="theme">Light or dark</label><select id="theme">' + [['', 'Same as this device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => '<option value="' + v + '"' + ((document.documentElement.dataset.theme || '') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></section>' +
    '<section class="card"><ul class="list"><li><a class="item" href="#timezone"><span>Time zone</span><span>' + ui.tz + '</span></a></li><li><a class="item" href="#privacy"><span>Privacy and your data</span><span>›</span></a></li><li><a class="item" href="#inactivity"><span>Inactive accounts</span><span>›</span></a></li><li><a class="item" href="#groups"><span>Groups and leaving them</span><span>›</span></a></li></ul></section>' +
    '<div class="row"><button data-act="signout">Sign out</button><a class="btn danger" href="#delete">Delete account</a></div>';
  views.timezone = () => '<p><a href="#account">‹ Account</a></p><h1>Time zone</h1>' + zoneSelect() + '<p>A change applies from now on. Days already recorded stay as they are. It can’t be changed too often <span class="tag">limit [TBD]</span>.</p><button class="primary" data-act="zone">Save time zone</button>';
  views.privacy = () => '<p><a href="#account">‹ Account</a></p><h1>Privacy and your data</h1><h2>Who sees what</h2><ul><li>Your totals and history: you.</li><li>Group contributions: that group’s members. In a public group, only its owners.</li><li>The public: one rounded total, never anything about one person.</li></ul><h2>What is kept</h2><ul><li>Daily detail: the current month.</li><li>Lifetime total: while your account exists.</li><li>A short record used to stop a late retry counting twice, until it expires.</li><li>Your sign-in details, which may include an email address.</li><li>Backups may hold deleted data until they expire.</li></ul><div class="placeholder">Privacy notice: not yet written. A privacy assessment has not been done.</div>';
  views.inactivity = () => '<p><a href="#account">‹ Account</a></p><h1>Inactive accounts</h1><p>Only a saved Salawat count keeps an account active. Signing in or looking around does not.</p><ul><li>After five months without one, we send one final warning by email.</li><li>After at least six months, the account is permanently deleted. It can’t be restored.</li><li>A count saved before deletion cancels it and starts the clock again.</li></ul><p>Groups follow the same rule, and their owners get the warning.</p><p>Deletion never lowers the shared total.</p><p><a href="#email">Preview the warning email</a></p>';
  views.email = () => '<p><a href="#inactivity">‹ Inactive accounts</a></p><h1>Warning email preview</h1><p>' + draft + ' No email is sent, and no email service has been approved.</p><section class="card"><p><strong>Subject:</strong> Your Global Salawat account will be deleted</p><p>No Salawat has been saved on your account for five months.</p><p>To keep it, save a count before [deletion date]. Signing in alone is not enough.</p><p>If you do nothing, the account is permanently deleted and can’t be restored.</p></section><h2>Group owners</h2><section class="card"><p><strong>Subject:</strong> Your Global Salawat group will be deleted</p><p>No Salawat has been saved to [group name] for five months. A saved count in the group before [deletion date] keeps it.</p></section>';
  views.delete = () => {
    if (ui.deletion === 'pending') return '<h1>Deletion in progress</h1><div class="note warn" role="status">Your request was accepted and you’ve been signed out. Deletion is still finishing. ' + draft + '</div><button data-act="finishdelete">Simulate: deletion finished</button>';
    if (ui.deletion === 'done') return '<h1>Account deleted</h1><p>Data held on this device has been cleared. Copies in backups expire later.</p><button data-act="reset">Restart the demo</button>';
    const blocked = M.deletionBlockers(s);
    return '<p><a href="#account">‹ Account</a></p><h1>Delete account</h1><p>This permanently removes your account, history and lifetime total. It can’t be undone. Counts already in the shared total stay there, without your account. ' + draft + '</p>' +
      (M.pendingUnits(s) ? '<div class="note warn">You have ' + n(M.pendingUnits(s)) + ' not saved. Anything not submitted or still waiting is lost.</div>' : '') +
      (blocked.length ? '<div class="note bad"><strong>First, deal with groups you alone own:</strong><ul>' + blocked.map((g) => '<li><a href="#manage.' + g.id + '">' + esc(g.name) + '</a>: appoint another owner or delete it</li>').join('') + '</ul></div>' : '<label class="check"><input type="checkbox" id="sure"><span>I understand this can’t be undone.</span></label>') +
      (ui.error ? '<p class="error" role="alert">' + ui.error + '</p>' : '') + '<button class="danger wide" data-act="delete"' + (blocked.length || !s.online ? ' disabled' : '') + '>Delete my account</button>' + (s.online ? '' : '<p>You need to be online to delete your account.</p>');
  };
  views.states = () => '<h1>Other messages</h1><p>States that are hard to trigger by clicking. All copy is draft.</p>' + [
    ['Sending', 'Sending… not in your totals yet.'],
    ['Checking', 'We’re checking whether this was saved. It may already be counted, so please don’t enter it again.'],
    ['Saved late', 'Saved and counted in this month’s totals.'],
    ['Too old', 'This count waited too long to be sent and was not counted. Time limit [TBD].'],
    ['Device clock wrong', 'This count wasn’t accepted. Check your device’s date and time.'],
    ['Conflicting request', 'This entry couldn’t be saved and will not be retried.'],
    ['Device storage failed', 'Not saved. This device couldn’t keep your count.'],
    ['Month closed', 'This entry can no longer be corrected.'],
    ['Signed out elsewhere or session ended', 'Sign in again with the same account to send your waiting counts.'],
    ['Different account on this device', 'Counts waiting for another account won’t be sent from this one. Keep them for that person, or discard them.'],
    ['After a data restore (no signal defined yet)', 'Some recently saved counts may be lost. Unconfirmed ones are sent again. If a deletion was pending, request it again.']
  ].map(([h, t]) => '<section class="card"><h2>' + h + '</h2><p>' + t + '</p></section>').join('');

  const TABS = [['home', 'Home'], ['count', 'Count'], ['groups', 'Groups'], ['history', 'History'], ['account', 'Account']];
  const SECTION = { day: 'history', group: 'groups', manage: 'groups', report: 'groups', create: 'groups', join: 'groups', find: 'groups', public: 'groups', timezone: 'account', privacy: 'account', inactivity: 'account', email: 'account', delete: 'account' };
  const PUBLIC_ROUTES = ['welcome', 'signin', 'confirm', 'under18', 'profile', 'join', 'invalid', 'states'];

  const keyOf = (e) => !e || e === document.body ? null : e.id ? '#' + e.id : e.tagName === 'H1' ? 'h1' : e.tagName === 'A' ? 'a[href="' + e.getAttribute('href') + '"]' : e.dataset && e.dataset.act ? '[data-act="' + e.dataset.act + '"]' + (e.dataset.id ? '[data-id="' + e.dataset.id + '"]' : '') + (e.dataset.m ? '[data-m="' + e.dataset.m + '"]' : '') : null;
  function refocus(key) {
    let e = key && main.querySelector(key);
    if (!e || e.disabled) { e = main.querySelector('h1'); if (e) e.tabIndex = -1; }
    if (e) { if (e.tagName === 'H1' || key === 'h1') e.tabIndex = -1; e.focus({ preventScroll: true }); }
  }

  let navShown = '';
  function render(focus) {
    let [r, arg] = route();
    if (!views[r]) r = 'home';
    if (r === 'welcome') ui.invite = false;
    if (!ui.signedIn && !PUBLIC_ROUTES.includes(r) && !(r === 'delete' && ui.deletion)) r = 'welcome';
    const active = main.contains(document.activeElement) ? keyOf(document.activeElement) : null;
    const typed = {}; main.querySelectorAll('input,textarea,select:not(#grp):not(#tz):not(#theme)').forEach((e) => { if (e.id) typed[e.id] = e.type === 'checkbox' ? e.checked : e.value; });
    if (r === 'profile' && !ui.consent) r = 'confirm';
    if (ui.deletion && !['delete', 'welcome', 'signin', 'states'].includes(r)) r = 'delete';
    main.innerHTML = views[r](arg);
    if (!focus) for (const id in typed) { const e = main.querySelector('#' + id); if (e) { if (e.type === 'checkbox') e.checked = typed[id]; else e.value = typed[id]; } }
    // Rebuild the navigation only when it changes, so that a background redraw keeps focus there.
    const nav = ui.signedIn ? TABS.map(([k, label]) => '<a href="#' + k + '"' + ((SECTION[r] || r) === k ? ' aria-current="page"' : '') + '>' + label + '</a>').join('') : '';
    if (nav !== navShown) { $('#nav').innerHTML = nav; navShown = nav; }
    const h = main.querySelector('h1');
    if (focus) { if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); window.scrollTo(0, 0); } }
    else if (active) refocus(active);
  }

  function dialog(title, body, actions) {
    dlg.innerHTML = '<h2 id="dlg-title">' + title + '</h2>' + body + '<div class="row">' + actions.map((a, i) => '<button type="button" class="' + (a.cls || '') + '" data-i="' + i + '">' + a.label + '</button>').join('') + '</div>';
    dlg.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { const a = actions[b.dataset.i]; if (!a.run || a.run() !== false) dlg.close(); }));
    const opener = keyOf(document.activeElement);
    dlg.onclose = () => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) refocus(opener); });
    dlg.showModal();
  }
  const info = (title, text) => dialog(title, '<p>' + text + '</p>', [{ label: 'Close' }]);

  const online = () => { if (!s.online) info('Offline', 'You need to be online to do this. ' + prop('D4')); return s.online; };
  const arrive = () => go(ui.invite ? 'join' : 'home');
  const notice = (id, then) => dialog('Before you count in this group', '<p>Members see your display name and your contributions to this group (number and date). ' + draft + '</p>', [{ label: 'Not now' }, { label: 'I understand', cls: 'primary', run: () => { M.groupById(s, id).noticeAcknowledged = true; if (then) then(); else render(); } }]);

  const share = (message, extra) => info('Share on WhatsApp', 'Prototype only: nothing is sent to WhatsApp. The message would read:</p><p class="note">' + message + '</p>' + (extra ? '<p>' + extra + '</p>' : '') + '<p>You would choose who to send it to. ' + draft);

  const acts = {
    tap() { M.tap(s); render(); say(M.draftUnits(s) + ' not submitted'); },
    untap() { M.removeTap(s); render(); say(M.draftUnits(s) + ' not submitted'); },
    // Simulated: no link is opened and nothing leaves the page. Only a total for today is shared.
    whatsapp() {
      const unsent = M.draftUnits(s), waitingUnits = M.pendingUnits(s) - unsent;
      share('My Salawat today: ' + n(M.today(s)), (unsent ? n(unsent) + ' not submitted yet, so not included. ' : '') + (waitingUnits ? n(waitingUnits) + ' not saved yet, so not included.' : ''));
    },
    whatsappinvite(b) {
      if (!online()) return;
      share('Join my group ' + esc(M.groupById(s, b.dataset.id).name) + ' on Global Salawat: demo-invite-link', 'The link is not real. Anyone it is forwarded to could join until you revoke it.');
    },
    whatsappgroup(b) {
      const g = M.groupById(s, b.dataset.id);
      const total = g.others.concat(s.entries.filter((e) => e.groupId === g.id)).filter((x) => x.day === s.todayDay).reduce((sum, x) => sum + x.units, 0);
      share(esc(g.name) + ', Salawat today: ' + n(total), '');
    },
    submit() { const u = M.submit(s); render(); say(u + ' submitted'); scheduleSync(); },
    retry() { ui.data = 'normal'; render(); },
    resubmit(b) { M.resubmitPersonal(s, b.dataset.id); render(); scheduleSync(); },
    discard(b) { dialog('Discard this count?', '<p>It will not be counted.</p>', [{ label: 'Keep' }, { label: 'Discard', cls: 'danger', run: () => { M.discard(s, b.dataset.id); render(); } }]); },
    signin(b) {
      keep();
      const i = Number(b.dataset.id || 0), { deletion } = ui.accounts[i];
      if (deletion === 'done') return info('No account', 'That account has been deleted.');
      use(i);
      if (deletion === 'pending') return go('delete');
      ui.signedIn = true; ui.data = 'normal'; arrive(); scheduleSync();
    },
    confirm() { if (!$('#adult').checked) { ui.error = 'Tick the box to continue.'; render(); return; } ui.error = ''; go('profile'); },
    under18() { ui.signedIn = false; go('under18'); },
    profile() {
      const v = $('#dn').value.trim(); if (!v) { ui.error = 'Enter a display name.'; render(); return; }
      const tz = $('#tz').value;
      keep(); ui.accounts.push({ s: M.emptyState(), name: v, tz, deletion: null }); use(ui.accounts.length - 1);
      ui.signedIn = true; ui.data = 'normal'; arrive();
    },
    signintojoin() { ui.invite = true; go('signin'); },
    dropother() { others().forEach((a) => { a.s.queue = []; }); render(); },
    keepzone() { ui.travel = false; render(); },
    zone() { ui.tz = $('#tz').value; ui.travel = false; go('account'); say('Time zone saved in this demo.'); },
    rename() { dialog('Change display name', '<label for="nn">Display name</label><input type="text" id="nn" maxlength="40">', [{ label: 'Cancel' }, { label: 'Save', cls: 'primary', run: () => { const v = $('#nn').value.trim(); if (!v) return false; ui.name = v; render(); } }]); },
    correct(b) {
      const e = s.entries.find((x) => x.id === b.dataset.id);
      if (!s.online) return info('Offline', 'You need to be online to correct an entry. ' + prop('D4'));
      dialog('Correct this entry', '<p>Entry of ' + n(e.units) + ', ' + day(e.day) + '.</p><label for="cu">How many to take away? (1 to ' + e.units + ')</label><input type="text" inputmode="numeric" id="cu"><p id="cerr" class="error" role="alert"></p><p class="muted">This lowers your total' + (e.groupId ? ', the group total' : '') + ' and, at a later update, the shared total. You can only do this before the month is closed.</p>',
        [{ label: 'Cancel' }, { label: 'Take away', cls: 'primary', run: () => { const res = M.correct(s, e.id, /^\d+$/.test($('#cu').value.trim()) ? Number($('#cu').value.trim()) : NaN); if (!res.ok) { $('#cerr').textContent = res.error; return false; } render(); say('Correction saved.'); } }]);
    },
    leave(b) {
      if (!online()) return;
      const g = M.groupById(s, b.dataset.id);
      if (M.deletionBlockers(s).includes(g)) return info('You’re the only owner', 'Appoint another owner or delete the group first.');
      dialog('Leave ' + esc(g.name) + '?', '<p>Your past contributions stay in the group total. Your personal total doesn’t change. ' + (g.public ? 'You can join again from the list.' : 'You can rejoin only with a new invitation.') + '</p>', [{ label: 'Stay' }, { label: 'Leave group', cls: 'danger', run: () => { M.leaveGroup(s, g.id); go('groups'); } }]);
    },
    member(b) {
      if (!online()) return;
      const g = M.groupById(s, b.dataset.id), m = b.dataset.m;
      const owner = (g.coOwners || []).includes(m), inv = g.inviters || (g.inviters = []);
      const done = (t) => { render(); say(t); };
      dialog(esc(m), '<p>Choose an action.</p>', [{ label: 'Cancel' },
        owner ? { label: 'Remove as owner', run: () => { M.revokeOwner(s, g.id, m); done(m + ' is no longer an owner.'); } } : { label: 'Make owner', run: () => { M.makeOwner(s, g.id, m); done(m + ' is now an owner.'); } },
        inv.includes(m) ? { label: 'Stop inviting', run: () => { inv.splice(inv.indexOf(m), 1); done(m + ' can no longer invite.'); } } : { label: 'Allow to invite', run: () => { inv.push(m); done(m + ' can now invite.'); } },
        { label: 'Remove', cls: 'danger', run: () => { M.removeMember(s, g.id, m); done(m + ' was removed.'); } }]);
    },
    invite() { if (online()) info('Invitation link', 'demo-invite-link (not a real link). Share it only with people you want in the group.'); },
    revoke() { if (online()) info('Links revoked', 'Earlier invitation links no longer work. People already in the group stay.'); },
    delgroup(b) { if (!online()) return; const g = M.groupById(s, b.dataset.id); dialog('Delete ' + esc(g.name) + '?', '<p>This can’t be undone.</p><label class="check"><input type="checkbox" id="gsure"><span>Yes, permanently delete this group.</span></label>', [{ label: 'Cancel' }, { label: 'Delete group', cls: 'danger', run: () => { if (!online()) return false; if (!$('#gsure').checked) return false; M.deleteGroup(s, g.id); go('groups'); } }]); },
    report() { if (online()) info('Report noted', 'In this prototype nothing is sent.'); },
    create() { if (!online()) return; const v = $('#gn').value.trim(); if (!v) { ui.error = 'Enter a group name.'; render(); return; } const id = 'c' + (s.made = (s.made || s.groups.filter((x) => !x.public).length) + 1), isPublic = $('#gkind').value === 'public', about = $('#gabout').value.trim();
      s.groups.push({ id, name: v, about, role: 'owner', member: true, canInvite: true, owners: 1, total: 0, noticeAcknowledged: isPublic, members: ['You (owner)'], others: [], ...(isPublic && { public: true, approved: false, people: 1, anonymous: [] }) });
      go('group.' + id); if (!isPublic) setTimeout(() => notice(id)); },
    joinpublic(b) { if (!online()) return; if (!$('#ackp').checked) { ui.error = 'Tick the box to join.'; render(); return; } if (M.joinPublic(s, b.dataset.id)) go('group.' + b.dataset.id); },
    addanon(b) { if (!online()) return; ui.error = M.addAnonymous(s, b.dataset.id, $('#anon').value) ? '' : 'Enter a whole number from 1 to ' + n(M.MAX_PER_ENTRY) + '.'; if (!ui.error) { $('#anon').value = ''; say('Added.'); } render(); },
    takeanon(b) { if (online() && M.takeAnonymous(s, b.dataset.id, Number(b.dataset.m))) { render(); say('Taken off.'); } },
    readnotice(b) { notice(b.dataset.id, () => render()); },
    join() { if (!online()) return; if (!$('#ack').checked) { ui.error = 'Tick the box to join.'; render(); return; } let g = M.groupById(s, 'gj'); if (!g || g.deleted) { s.groups = s.groups.filter((x) => x.id !== 'gj'); g = { id: 'gj', name: 'Demo Neighbours', role: 'member', canInvite: false, owners: 1, total: 900, members: ['Demo Member E (owner)', 'You'], others: [] }; s.groups.push(g); } g.member = true; g.noticeAcknowledged = true; ui.invite = false; go('group.gj'); },
    signout() {
      const out = () => { clearTimeout(timer); ui.sending = false; ui.signedIn = false; ui.notice = ''; go('welcome'); };
      const p = M.pendingUnits(s), rej = M.rejectedUnits(s);
      if (!p && !rej) return out();
      const d = M.draftUnits(s);
      dialog('You have counts not saved', '<p>' + (d ? n(d) + ' not submitted. ' : '') + (p > d ? n(p - d) + ' submitted and waiting. ' : '') + (rej ? n(rej) + ' could not be counted.' : '') + '</p><p id="serr" class="error" role="alert"></p>', [{ label: 'Cancel' },
        { label: 'Submit now', cls: 'primary', run: () => {
          M.submit(s); M.sync(s); render();
          if (M.pendingUnits(s) || M.rejectedUnits(s)) { $('#serr').textContent = !s.online ? 'You are offline, so nothing can be sent.' : M.rejectedUnits(s) ? 'Some could not be counted. Cancel to review them.' : 'A limit was reached. They are still waiting.'; return false; }
          out();
        } },
        { label: 'Keep for this account', run: out }, { label: 'Discard', cls: 'danger', run: () => { s.queue = []; out(); } }]);
    },
    delete() { if (!online()) return; if (!$('#sure').checked) { ui.error = 'Tick the box to continue.'; render(); return; } clearTimeout(timer); ui.sending = false; s.queue = []; ui.deletion = 'pending'; ui.signedIn = false; render(true); },
    finishdelete() { ui.deletion = 'done'; s.queue = []; render(true); },
    reset() { location.hash = 'welcome'; location.reload(); }
  };

  function demo() {
    const radio = (label, id, opts, cur) => '<label for="' + id + '">' + label + '</label><select id="' + id + '">' + opts.map(([v, t]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
    dialog('Demo controls', '<p class="muted">Not part of the product.</p>' +
      radio('Connection', 'd-net', [['on', 'Online'], ['off', 'Offline']], s.online ? 'on' : 'off') +
      radio('Pretend server', 'd-srv', [['accept', 'Accepts counts'], ['limit', 'Limit reached']], s.serverMode) +
      radio('Daily limit in public groups', 'd-lim', [['real', '10,000'], ['low', '100, to try it']], s.dailyMax ? 'low' : 'real') +
      radio('Screen data', 'd-data', [['normal', 'Normal'], ['loading', 'Loading'], ['empty', 'Empty (new person)'], ['error', 'Load error']], ui.data) +
      radio('Device time zone', 'd-tz', [['same', 'Same as account'], ['away', 'Different (travelling)']], ui.travel ? 'away' : 'same') +
      radio('Membership of Demo Family Circle', 'd-mem', [['in', 'Member'], ['out', 'Removed by the owner']], s.groups[0] && !s.groups[0].member ? 'out' : 'in') +
      '<p><a href="#welcome" data-jump="out">Signed-out view</a> · <a href="#states" data-jump>Other messages</a> · <a href="#email" data-jump>Warning email</a></p>',
      [{ label: 'Restart demo', run: () => { location.hash = 'home'; location.reload(); } }, { label: 'Apply', cls: 'primary', run: () => {
        const was = s.online;
        s.online = $('#d-net').value === 'on'; s.dailyMax = $('#d-lim').value === 'low' ? 100 : 0; s.serverMode = $('#d-srv').value; ui.data = $('#d-data').value; ui.travel = $('#d-tz').value === 'away'; const g = s.groups.find((x) => x.id === 'g1');
        if (g && !g.deleted) {
          if ($('#d-mem').value === 'out' && g.member) { M.loseMembership(s, 'g1'); ui.notice = 'You are no longer in ' + g.name + '. New counts are personal only.'; }
          else if ($('#d-mem').value === 'in') { g.member = true; ui.notice = ''; }
        }
        if (!s.online) { clearTimeout(timer); ui.sending = false; }
        render(); if (s.online && (!was || M.pendingUnits(s))) scheduleSync();
      } }]);
    dlg.querySelectorAll('[data-jump]').forEach((a) => a.addEventListener('click', () => { if (a.dataset.jump === 'out') ui.signedIn = false; else ui.signedIn = true; dlg.close(); setTimeout(() => render(true)); }));
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('main [data-act]');
    if (b && acts[b.dataset.act]) acts[b.dataset.act](b);
  });
  // A held-down key must not count repeatedly.
  document.addEventListener('keydown', (e) => { if (e.repeat && e.target.id === 'tap') e.preventDefault(); });
  main.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id !== 'manual') return;
    const res = M.addManual(s, $('#units').value, 'form' + ui.formKey);
    ui.error = res.ok ? '' : res.error;
    if (res.ok) { ui.formKey += 1; $('#units').value = ''; }
    render(); if (res.ok) { say('Submitted.'); scheduleSync(); }
  });
  main.addEventListener('change', (e) => {
    if (e.target.id === 'grp') {
      const id = e.target.value || null;
      ui.notice = '';
      if (!M.selectGroup(s, id)) notice(id, () => { M.selectGroup(s, id); render(); });
      render(); scheduleSync();
    }
    if (e.target.id === 'adult') ui.consent = e.target.checked;
    if (e.target.id === 'theme') {
      if (e.target.value) document.documentElement.dataset.theme = e.target.value;
      else delete document.documentElement.dataset.theme;
    }
  });
  $('#demo-open').addEventListener('click', demo);
  $('#skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  // A link such as #count.g1 chooses that group once, on arrival, so it can still be changed afterwards.
  function arriveFromGroup() {
    const [r, id] = route();
    if (r !== 'count' || !id || !ui.signedIn || ui.deletion) return;
    ui.notice = '';
    if (M.selectGroup(s, id)) return render();
    M.selectGroup(s, null); render();
    const g = M.groupById(s, id);
    if (g && g.member) notice(id, () => { M.selectGroup(s, id); render(); });
  }
  window.addEventListener('hashchange', () => { ui.error = ''; render(true); arriveFromGroup(); });
  render(); arriveFromGroup();
})();
