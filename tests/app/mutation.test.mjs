// Removes one protection of the app or the local server at a time, and expects the named test to fail. Synthetic data only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../client/lib/chromium.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'vite.config.mjs', 'src', 'migrations', 'design/prototype', 'tests/app', 'tests/client/lib/chromium.mjs', 'tests/db/lib'];
const OTHERS = 'another website open';
const ONLY_HERE = 'it starts only on 127.0.0.1';
const PRESS = 'a double press or a held key';
const STORE = 'when the device cannot store';
const MAYBE = 'it may already be counted';
const UNREAD = 'totals that can’t be read';
const LOST = 'a lost answer locks the entry';
const TOLD = 'what is wrong and what was saved';
const CHANGED = 'a number changed while';
const FAILS = 'when the device fails while sending';
const TRIED = 'it is tried again when';
const NEW = 'a new person signs in';
const LINK = 'a link shows the group’s name';
const MADE = 'a group is made with a made-up name';
const RENAMES = 'a person changes their name';
// test file, source file, then: what is protected, the text to replace (exactly one), the replacement, the test that must notice
const GROUPS = [
  ['server', 'src/local/server.mjs', [
    ['only this computer', 'if (host !== HERE) throw', 'if (false) throw', ONLY_HERE],
    ['never production', "if (env.NODE_ENV === 'production') throw", 'if (false) throw', ONLY_HERE],
    ['a batch at the start', '  await batch();\n', '', 'a batch of the public total'],
    ['a batch that can’t run', ".catch(stopped('public-total'))", '', 'a batch of the public total'],
    ['the Host header', 'asked !== own || ', '', OTHERS],
    ['the Origin header', ' || (origin !== undefined && origin !== `http://${own}`)', '', OTHERS],
  ]],
  ['server', 'src/page-policy.mjs', [['the page policy', "connect-src 'self'", 'connect-src *', 'every answer carries the page policy']]],
  ...(findBrowser() ? [
    ['home', 'src/app/useTotals.mjs', [
      ['a failed read leaves no number', "(error) => ({ state: 'failed', ", "(error) => ({ ...shown, ", UNREAD],
      ['read again when looked at', "if (document.visibilityState === 'visible') readAfresh();", '', 'coming back to the app'],
      ['read again when online', "addEventListener('online', read);", '', 'coming back to the app'],
      ['the day ends', 'setTimeout(readAfresh, untilNextDay(now, zone) + 50)', '0', 'after midnight'],
      ['a device that slept', 'Math.abs((c - clock) - (t - timer)) > SLEPT || ', '', 'a device that slept'],
      ['a frozen page', ' || t - timer > LOOK + SLEPT', '', 'a page that was frozen'],
      ['not while hidden', "slept && document.visibilityState === 'visible'", 'slept', 'a hidden page'],
      ['the newest answer', 'if (turn === latest.current) ', '', 'the old number goes'],
      ['the old number goes', 'setShown(({ signedOut }) => ({ signedOut, ...LOADING })); return read();', 'return read();', 'the old number goes'],
      ['asked again after a failure', "if (document.visibilityState === 'visible') read();", '', 'an answer that never comes'],
      ['shown again by the browser', "addEventListener('pageshow', restored);", '', 'a page that the browser kept'],
    ]],
    ['home', 'src/app/api.mjs', [
      ['the shape of the totals', 'if (!right) throw new Error(\'not totals\')', 'if (false) throw 0', 'totals with a wrong shape'],
      ['no endless wait', 'headers, signal: AbortSignal.timeout(PATIENCE)', 'headers', 'an answer that never comes'],
      ['nobody signed in', "if (response.status === 401 && session.code === 'UNAUTHENTICATED') return null;", '', 'the made-up Google'],
    ]],
    ['home', 'src/app/Home.jsx', [['today is that of the server', 'd.date === today', 'd.date === new Date().toISOString().slice(0, 10)', 'a device clock that is']]],
    ['count', 'src/app/api.mjs', [['the site has locked', 'tellLocked(isLocked(', 'tellLocked(false && isLocked(', 'the site has locked: the count']]],
    ['count', 'src/client/answer.mjs', [['locked is not signed out', "if (isLocked(status, body)) return { kind: 'locked' };", '', 'the site has locked: the count']]],
    ['count', 'src/app/api.mjs', [['no endless wait to send', ', signal: AbortSignal.timeout(SENDING)', '', 'an answer that never comes']]],
    ['count', 'src/app/controls.jsx', [['the focus after removing is not asked for', 'keepFocus(dialog.current); return onNo();', 'return onNo();', 'if the button of the question']]],
    ['history', 'src/app/controls.jsx', [['a double press', '(once && event.detail > 1)', 'false', 'a double press or a held key makes one correction'],
      ['the focus after a question', ' || dialog.contains(at)', '', 'if the button of a question']]],
    ['home', 'src/app/useScreen.mjs', [['the focus moves', 'heading.current?.focus();', '', 'the screens change the title']]],
    ['count', 'src/app/controls.jsx', [
      ['a held key presses once', "if (event.repeat && event.key !== 'Tab') event.preventDefault();", '', PRESS],
      ['off does nothing, with the focus kept', 'if (off || (once', 'if ((once', 'Submit and Remove one do nothing'],
    ]],
    ['count', 'src/app/Count.jsx', [
      ['one form for one number', 'if (form.current?.id !== id) form.current =', 'form.current =', 'a number pressed twice while the device is slow'],
      ['an unsaved number stays in the field', 'if (!(await act(() => mine.form.add(value, id)))) return;', 'await act(() => mine.form.add(value, id));', STORE],
      ['a new form for a changed number', 'form.current = null; ', '', CHANGED],
      ['a number typed meanwhile stays', 'if (form.current !== mine) return;', '', CHANGED],
      ['storing does not end the form', "setValue('');", "form.current = null; setValue('');", 'a number pressed again just after'],
      ['a held key submits once', "if (event.key === 'Enter' && event.repeat) event.preventDefault();", '', PRESS],
      ['what is being checked is not saved', 'view.waiting + view.checking', 'view.waiting', MAYBE],
      ['no number when it is not saved', "{view && <span", '{<span', STORE],
    ]],
    ['count', 'src/app/useCounter.mjs', [
      ['no number when sending can’t store', 'show({ view: null, notSaved: true, sending: false });', 'show({ notSaved: true, sending: false });', FAILS],
      ['sent once it can store again', 'if (failed.current) { failed.current = false; sync(); }', '', FAILS],
      ['the age is looked at each minute', 'setInterval(() => act((c) => c.view()), LOOK_AT_AGE)', '0', 'the reminder comes by itself'],
      ['not saved is told', 'show({ view: null, notSaved: true });\n      return false;', 'return false;', STORE],
      ['sent when back online', "addEventListener('online', online);", '', 'offline: it is kept'],
      ['asked again while it stops', 'const soon = stopped && askedAgain.current;', 'const soon = false;', 'back online just as'],
      ['tried again after the wait', 'soon || wait !== null', 'soon', 'a lost answer'],
      ['totals are read after a save', 'if (saved.length) onSaved();', '', 'a typed number'],
      ['looked at again', "if (document.visibilityState === 'visible') look();", '', 'too old: it says'],
    ]],
    ['count', 'src/app/Held.jsx', [
      ['the words for one that may be counted', "removing.state === 'unknown'", 'false', MAYBE],
      ['only what may be added again', 'item.canAddAgain && ', '', MAYBE],
      ['an entry of an earlier month', ' && localDate.slice(0, 7) === month', '', MAYBE],
      ['removing is asked first', 'onClick={() => setRemoving(item)}', 'onClick={() => done((c) => c.remove(item.opId))}', 'too old: it says'],
      ['the focus is kept', 'heading.current.focus(); ', '', 'too old: it says'],
    ]],
    ['history', 'src/app/History.jsx', [
      ['the month is that of the server', 'month(date) === month(totals.today)', 'true', 'a day that this month'],
      ['read again with the totals', '[person.account, date, held, totals]', '[person.account, date, held]', 'a correction is asked twice'],
      ['an entry that is being corrected', 'corrections.items?.find((i) => i.submissionId === entry.id)', 'null', LOST],
      ['an old answer is not used', 'if (wanted) setRead(next);', 'setRead(next);', 'an old answer of a day'],
      ['the words for a late one', "entry.late && ", "false && ", 'an entry counted in this month'],
      ['nothing left', 'entry.units ? <Button', 'true ? <Button', 'a correction is asked twice'],
      ['the words for last month', 'totals && month(item.date) !== month(totals.today)', 'false', 'an unanswered correction of last month'],
      ['the day it was saved', "day === date ? '' : ", "true ? '' : ", 'an entry saved on a later day'],
    ]],
    ['history', 'src/app/Correct.jsx', [
      ['no more than the limit', 'Math.min(entry.units, most)', 'entry.units', 'one correction takes off no more'],
      ['no more than is left', 'typed <= limit', 'true', 'only a whole number from 1'],
      ['a double press does not confirm', 'className="primary" once', 'className="primary"', 'a double press or a held key makes one correction'],
      ['what was not started is said', 'if (Object.hasOwn(NOT_STARTED, outcome)) setError(NOT_STARTED[outcome]);', '', 'if the device can’t keep it'],
      ['the focus after it has gone', 'if (mine.contains(document.activeElement)) focusHeading();', '', LOST],
      ['answers go with the screen', 'useEffect(() => clear, [clear]);', '', 'a correction is asked twice'],
    ]],
    ['history', 'src/app/useCorrections.mjs', [
      ['totals are read after an answer', 'if (answers.length) onAnswer();', '', 'a correction is asked twice'],
      ['nothing old if it can’t be read', 'show({ items: null, notSaved: true });', 'show({ notSaved: true });', 'if the device can’t be read'],
      ['one answer is shown once', 'old.answers.filter((a) => answers.every((b) => b.item.opId !== a.item.opId))', 'old.answers', 'an answer that comes twice'],
      ['tried again on opening', '    retry();\n    const seen', '    const seen', LOST],
      ['tried again when looked at', "if (document.visibilityState === 'visible') retry();", '', TRIED],
      ['tried again when online', "addEventListener('online', retry);", '', TRIED],
      ['a store of its own', "name: 'global-salawat-corrections'", "name: 'global-salawat'", 'what is held of a correction'],
    ]],
    ['history', 'src/app/api.mjs', [['the shape of the entries', 'if (!right) throw new Error(\'not entries\')', 'if (false) throw 0', 'entries that can’t be read']]],
    ['history', 'src/app/useScreen.mjs', [['only a real day', ' && isDate(date)', ' && date', 'a day that this month']]],
    ['access', 'src/app/app.css', [
      ['text can be read in light', '--muted:#6b5b54', '--muted:#8b7b74', 'every screen in light'],
      ['text can be read in dark', '--muted:#c5b5a7', '--muted:#6b5b54', 'every screen in dark'],
      ['an edge can be seen', '--edge:#8c7a67', '--edge:#c9b9a6', 'every screen in light'],
      ['small links are big enough', '.note a{color:inherit;display:inline-flex;align-items:center;min-height:44px}', '', 'every screen in light'],
      ['buttons go on the next line', '.row{display:flex;gap:.6rem;flex-wrap:wrap;', '.row{display:flex;gap:.6rem;', 'every screen at 200%'],
      ['the end is not covered', 'padding:1rem min(1rem,5vw) 7rem', 'padding:1rem', 'every screen in light'],
      ['the focus can be seen', ':focus-visible{outline:3px solid var(--accent);outline-offset:3px}', ':focus-visible{outline:none}', 'with the keyboard alone'],
      ['the focus is not under the navigation', 'html{scroll-padding-bottom:6rem}', '', 'with the keyboard alone'],
      ['less motion', '@media (prefers-reduced-motion:reduce){.tap:active{transform:none}}', '', 'a person who asks for less motion'],
    ]],
    ['access', 'src/app/Correct.jsx', [
      ['an answer is told', '<div role="status">', '<div>', TOLD],
      ['the reason belongs to the field', " aria-describedby={error ? 'off-wrong' : undefined}", '', TOLD],
      ['the field has the focus', ' field.current.focus();', '', 'with the keyboard alone'],
    ]],
    ['access', 'src/app/Count.jsx', [
      ['a wrong number is told', '<p id="units-wrong" className="error" role="alert">', '<p id="units-wrong" className="error">', TOLD],
      ['the reason belongs to the field', " aria-describedby={wrong ? 'units-wrong' : undefined}", '', TOLD],
      ['the field is marked', 'aria-invalid={wrong || undefined} ', '', TOLD],
    ]],
    ['access', 'src/app/Held.jsx', [['a save is told', '<p role="status">', '<p>', TOLD]]],
    ['history', 'src/app/App.jsx', [
      ['a refusal is told everywhere', "corrections.answers.some((a) => a.outcome === 'refused')", 'false', 'a refusal is told'],
      ['a fresh screen for each day', '<Screen key={date ?? why}', '<Screen', 'an old answer of a day'],
    ]],
    ['home', 'src/app/App.jsx', [['the made-up Google stays out', "import mark from", "import { PEOPLE } from './people.mjs'; globalThis.made = PEOPLE;\nimport mark from", 'the made-up Google']], { 'src/app/people.mjs': "export const PEOPLE = ['Made-up person 1'];" }],
    ['leaving', 'src/app/Account.jsx', [
      ['it asks first', 'if (held.length) setAsking', 'if (false) setAsking', 'signing out with counts asks first'],
      ['not over what is left', 'if (!held.length && !refused)', 'if (!refused)', 'Submit now that can’t send'],
      ['not over a refused correction', 'if (!held.length && !refused)', 'if (!held.length)', 'a correction that is refused'],
      ['Cancel means no', "mine !== turn.current || !document.querySelector('dialog')?.open", 'false', 'Cancel while Submit now'],
      ['no way back once it signs out', "flushSync(() => setUnderWay('Signing you out…'));", '', 'once it signs out'],
      ['only what was asked about is discarded', 'held.join() === asking.held.join()', 'true', 'Discard asks again'],
      ['corrections count too', 'taken.reduce((sum, i) => sum + i.units, 0)', '0', 'the next person can discard'],
      ['corrections are sent again', 'corrections.retry()]);', 'false]);', 'Submit now sends an unanswered'],
      ['corrections are discarded', 'corrections.drop()]);', 'true]);', 'Discard removes a correction too'],
      ['a device that can’t be read', 'view && taken ? inWords(view, taken) : [UNREADABLE]', 'inWords(view ?? {}, taken ?? [])', 'if the device can’t be read'],
      ['Discard asks again', "setAsking({ ...asking, question: 'discard' });", 'run(() => leave(asking.everywhere, discard));', 'Discard asks once more'],
    ]],
    ['leaving', 'src/app/controls.jsx', [
      ['Cancel does nothing then', 'off={Boolean(underWay)} ', '', 'once it signs out'],
      ['closed all the same', 'if (underWay) return dialog.current.showModal();', '', 'once it signs out'],
    ]],
    ['leaving', 'src/app/App.jsx', [
      ['discarded only once signed out', 'if (now === undefined || now?', "if (now === undefined) { await discard(); return false; }\n    if (now?", 'Discard while the server'],
      ['signed out in the middle is told', '{signedOut && <Problem>', '{false && <Problem>', 'signed out in the middle'],
      ['sent after signing in again', 'if (was.current && !signedOut) { sync(); retry(); }', '', 'signed in again in another tab'],
      ['asked at once', 'if (asked) read();', '', 'signed out while sending'],
      ['a device that can’t discard is told', '(await discard()) ? ', '(await discard(), true) ? ', 'if the device can’t discard'],
    ]],
    ['leaving', 'src/app/Home.jsx', [['it doesn’t move under a finger', '<OtherAccounts account={person.account} />\n      <Totals zone={person.zone} {...totals} />', '<Totals zone={person.zone} {...totals} />\n      <OtherAccounts account={person.account} />', 'what another account left']]],
    ['leaving', 'src/app/OtherAccounts.jsx', [
      ['corrections of others too', ", indexedDbStore({ name: 'global-salawat-corrections' })]", ']', 'the next person can discard'],
      ['no silent failure', 'setThere(!done); setFailed(!done);', 'setThere(false);', 'if the device can’t discard'],
    ]],
    ['everybody', 'src/app/SignedOut.jsx', [
      ['the reason belongs to the field', ", 'aria-describedby': `${field}-wrong`", '', 'what is wrong is told'],
      ['a wrong field is told', 'className="error" role="alert"', 'className="error"', 'what is wrong is told'],
      ['a sign-out is told', '<p className="note" role="status">', '<p className="note">', 'what is wrong is told'],
      ['the zone has a name', '<label htmlFor="zone">', '<label>', 'every screen in light'],
    ]],
    ['everybody', 'src/app/controls.jsx', [['a problem is told', '<p className="note warn" role="alert">', '<p className="note warn">', 'what is wrong is told']]],
    ['everybody', 'src/app/app.css', [
      ['the menu wraps', 'right:0;display:flex;flex-wrap:wrap;', 'right:0;display:flex;', 'every screen at 200%'],
      ['the size of the tick-box line', 'font-weight:400;min-height:48px}', 'font-weight:400}', 'every screen on a wide'],
    ]],
    ['everybody', 'src/signin/handler.mjs', [['a count is only for the account it names', 'session && names(request, session) ?', 'session ?', 'two people in two tabs']]],
    ['signin', 'src/app/SignedOut.jsx', [
      ['the box must be ticked', "adult: !adult && 'Tick", "adult: false && 'Tick", NEW],
      ['the box starts empty', 'const [adult, setAdult] = useState(false)', 'const [adult, setAdult] = useState(true)', NEW],
      ['a zone must be chosen', "zone: !zone && 'Choose", "zone: false && 'Choose", 'if the device has no time zone'],
      ['a lost yes is still a yes', "await onSignedIn(answer === 'DONE', await accountOf(started))", "answer === 'DONE' ? await onSignedIn(true) : 'nobody'", 'a lost answer to Continue'],
      ['under 18 is told only once it is true', "return (await stopSignUp(started)) === 'LOCKED' ? 'UNREACHABLE' : 'STOPPED';", "stopSignUp(started).catch(() => {}); return 'STOPPED';", 'someone under 18'],
      ['nor while the site is locked', "=== 'LOCKED' ? 'UNREACHABLE' : 'STOPPED'", "=== 0 ? 'UNREACHABLE' : 'STOPPED'", 'someone under 18'],
      ['pressing again works', 'busy.current = false;', '', 'Continue that reaches nothing'],
      ['only words of the app', "Object.hasOwn(WHY, why ?? '')", 'why', 'each way that signing in'],
    ]],
    ['name', 'src/app/Name.jsx', [
      ['a name that is one', 'if (!cleanName(name)) { setTold({ wrong: NAME_WRONG }); return; }', '', RENAMES],
      ['not saved is told', "'Your name was not saved. Please try again.'", "''", RENAMES],
      ['signed out is told', "kept instanceof SignedOutError ? 'Your name", "false ? 'Your name", 'who is signed out'],
      ['the app looks who is signed in', '      onFail();\n', '', 'who is signed out'],
      ['the name as it is kept', 'setName(kept);', '', RENAMES],
      ['the words for a made-up one', '<strong>Use a made-up name. Don’t enter a real one.</strong>', "''", 'sign-up asks for'],
      ['filled in', "MADE_UP ? madeUpName() : ''", "''", 'sign-up asks for'],
    ]],
    ['withdrawal', 'src/app/App.jsx', [
      ['after a lost answer the server is asked', 'if (!until) return lookAtConsent(account);', 'if (!until) return false;', 'a lost answer is looked up'],
      ['taken back elsewhere is told', ' lookAtConsent(lastAccount());', '', 'a page that was open'],
    ]],
    ['withdrawal', 'src/app/Group.jsx', [['what was done is told although the group has gone', "{told.note && <p className=\"note\" role=\"status\">{told.note}</p>}{other}", '{other}', 'an only owner is told']]],
    ['consent', 'src/app/SignedOut.jsx', [['the second box must be ticked', 'consent: !consent && AGREE_FIRST', 'consent: false', 'sign-up makes no account']]],
    ['consent', 'src/app/api.mjs', [['a refusal for consent is an answer, not a lost connection', " && answer.code !== 'CONSENT_MISSING'", '', 'making, inviting, describing']]],
    ['consent', 'src/app/Groups.jsx', [['the word about it goes with the question', 'if (consented) setTold', 'if (false) setTold', 'making, inviting, describing']]],
    ['consent', 'src/app/About.jsx', [['describing says it too', "if (answer?.code === 'CONSENT_MISSING') return { problem: AGREE_ABOVE };", '', 'making, inviting, describing']]],
    ['consent', 'src/app/Held.jsx', [['a count that waits says for what', "stopped === 'later' && consented === false ? UNAGREED : ", '', 'somebody who signed up']]],
    ['consent', 'src/app/App.jsx', [
      ['asked of who never agreed', 'person.consented === false && name', 'false && name', 'somebody who signed up'],
      ['not above deleting', "&& name !== 'delete' && <Consent", '&& <Consent', 'the question does not stand'],
      ['asked once something is refused for it', 'change({ consented: false }); lookAtConsent(lastAccount()); }), []);', '}), []);', 'a page that was open already'],
      ['no agreeing without the tick', 'if (!agreed) return setTold({ wrong: AGREE_FIRST });', '', 'somebody who signed up'],
    ]],
    ['name', 'src/app/SignedOut.jsx', [['the app looks first', 'name: !cleanName(name) && NAME_WRONG', 'name: false', 'sign-up asks for']]],
    ['name', 'src/app/App.jsx', [
      ['asked if there is none', 'const nameless = !person.name && ', 'const nameless = false && ', 'somebody from before'],
      ['but can leave', " && (SCREENS[name].under ?? name) !== 'account'", '', 'somebody from before'],
      ['the app goes on with the new name', 'const onNamed = (name) => change({ name });', 'const onNamed = () => {};', RENAMES],
      ['the focus after the question', 'takeAway(() => onNamed(name))', 'onNamed(name)', 'somebody from before'],
    ]],
    ['signin', 'src/app/App.jsx', [
      ['a lost sign-out is still one', 'await readSession().catch(() => undefined)', 'undefined', 'a lost answer to Sign out'],
      ['still signed in is told', 'now === undefined || now?.account', 'now?.account', 'signing out while'],
      ['somebody else is not signed out', 'return enter(now, `${now ? ', 'return enter(null, `${now ? ', 'if somebody else has signed in'],
      ['not into the account of another', "if (!done && person.account !== own) { dropInvitation(); return 'other'; }", '', 'Continue never puts'],
      ['other devices are not said to be out', 'everywhere && !done ?', 'false ?', 'Sign out on all devices, when'],
      ['the focus moves', 'pressed.current = true;\n    keepLast', 'keepLast', NEW],
    ]],
    ['signin', 'src/app/App.jsx', [['a fresh start for another person', 'key={session.person.account} ', '', 'if somebody else has signed in']]],
    ['total', 'src/app/PublicTotal.jsx', [
      ['no number is said', 'total === null ? ', 'false ? ', 'two people count'],
      ['the focus is not lost', 'heading.current.focus(); ', '', 'when it can’t be loaded'],
      ['a failure is told', "() => setShown({ state: 'failed' })", '() => {}', 'when it can’t be loaded'],
    ]],
    ['total', 'src/app/api.mjs', [
      ['only a real number', ' || !(total === null || isCount(total))', '', 'an answer that does not come'],
      ['only the answer of the server', '!response.ok || !(total', '!(total', 'an answer that does not come'],
      ['nobody is named', "get('/v1/total')", "get('/v1/total', naming(localStorage.length))", 'it is asked for without'],
    ]],
    ['deleting', 'src/app/api.mjs', [['only the server says that nobody is signed in', "response.status === 401 && session.code === 'UNAUTHENTICATED'", 'response.status === 401 || response.status === 404', 'an answer that does not come']]],
    ['deleting', 'src/app/App.jsx', [['an old tab forgets only its own', ' && lastAccount() === account', '', 'an old tab']]],
    ['deleting', 'src/app/Delete.jsx', [
      ['the tick', "if (!sure) return setWrong('Tick the box if you want to delete your account.');", '', 'the screen says'],
      ['the tick starts empty', 'useState(false);\n  const [wrong', 'useState(true);\n  const [wrong', 'the screen says'],
      ['only online', 'off={busy || offline ||', 'off={busy ||', 'offline it'],
      ['not by an only owner', ' || owned.length > 0}', '}', 'the only owner of a group'],
      ['only the groups without another owner', 'filter((g) => g.onlyOwner)', 'filter(() => true)', 'the only owner of a group'],
      ['the groups are read again', 'if (why) groups.readAgain();', '', 'who becomes the only owner'],
      ['asked before a group goes', 'onClick={() => setAsking(g)}', 'onClick={() => deleteGroup(g)}', 'the only owner can delete a group there'],
      ['the list is read once a group is gone', 'totals.read(); // it tells whether the person is signed out\n    groups.readAgain();', 'totals.read();', 'the only owner can delete a group there'],
    ]],
    ['deleting', 'src/app/App.jsx', [
      ['counts go only once it is deleted', 'const cleared = deleted && await', 'const cleared = await', 'while it can’t be finished'],
      ['counts go', 'const cleared = deleted && await clearDevice(account);', 'const cleared = deleted;', 'a person deletes'],
      ['tried again on a device that failed', 'if (cleared && lastAccount() === account) keepLast(null);', 'keepLast(null);', 'if the device can’t'],
      ['the device knows whose it was', 'const last = lastAccount();', 'const last = null;', 'another device that was closed'],
      ['signing out forgets it', 'keepLast(person?.account);', '', 'counts kept at signing out'],
      ['told while it is open', "useEffect(() => { if (ended) { dropInvitation(); onEnded(person.account, ended === 'deleted'); } }, [ended, onEnded, person.account]);", '', 'another device is told'],
      ['only what the server says', "if (!(error instanceof EndedError)) return", 'if (false) return', 'an answer that does not come'],
      ['still there is told', "if (now?.account === account) return needed ? 'Your account has not been deleted, as a group would be left without an owner.' : 'Your account has not been deleted. Please try again.';", '', 'an answer that does not come'],
    ]],
    ['deleting', 'src/app/api.mjs', [['why the server refused', ".code === 'GROUP_NEEDS_OWNER'", '.code === 0', 'who becomes the only owner']]],
    ['deleting', 'src/client/answer.mjs', [['the code of the server', " && body?.code === 'ACCOUNT_DELETED'", '', 'an answer that does not come']]],
    ['group-count', 'src/app/Count.jsx', [
      ['where both go is said first', '<p className="muted">Tapped and typed numbers both go to the one chosen here, and always to your own total.</p>', '', 'tapping and typing are one card'],
      ['the choice is there before the groups are', '    <div className="choice">', '    data?.length > 0 && <div className="choice">', 'the tap button stays where it is when the groups come'],
      ['trouble is told below the button', '        <GroupTrouble choice={choice} />\n', '', 'a group that can’t be known'],
      ['a space before the name', '<span>Submit {number(open)}{to}</span>', '<>Submit {number(open)}{to}</>', 'on the buttons there is a space'],
      ['the buttons name the group', '(group ? <> to <Name>', '(false ? <> to <Name>', 'tapping and typing are one card'],
      ['nothing is chosen beforehand', 'useState(first || null)', "useState(first || 'x')", 'nothing is chosen'],
      ['the group of the page is chosen', 'useState(first || null)', 'useState(null)', 'from the page of a group'],
      ['the choice goes with a tapped count', 'c.submit(choice.id)', 'c.submit()', 'nothing is chosen'],
      ['the choice goes with a typed number', 'mine.form.add(value, id)', 'mine.form.add(value)', 'nothing is chosen'],
      ['an unknown group stops Submit', 'off={!open || choice.id === undefined}', 'off={!open}', 'a group that can’t be known'],
      ['an unknown group stops a typed number', ' off={choice.id === undefined} once>', ' once>', 'a group that can’t be known'],
      ['who has left it chooses again', 'if (id === undefined && data) return', 'if (false) return', 'who is not in the chosen'],
      ['a failure is told', 'if (chosen === null) return <p', 'return null; if (chosen === null) return <p', 'a group that can’t be known'],
      ['another group is another count', 'form.current?.id !== id', '!form.current', 'the same number for another group'],
      ['read again after a refusal', 'if (refused) refresh();', '', 'a count refused for the group'],
    ]],
    ['group-count', 'src/app/useGroups.mjs', [['what was known stays known', '{ data: old.data, ...next }', 'next', 'a group that can’t be known']]],
    ['group-count', 'src/app/Held.jsx', [
      ['why the limit refused it', "if (reason === 'GROUP_DAILY_LIMIT') return", 'if (false) return', 'a count over the daily limit'],
      ['why it was refused', "if (reason === 'GROUP_MEMBERSHIP_INVALID') return", 'if (false) return', 'a count refused for the group'],
      ['where it goes', "item.reason?.startsWith('GROUP_') ? 'my own total' : 'today'", "'today'", 'a count refused for the group'],
      ['no longer for the group', 'const alone = groupId ?', 'const alone = false ?', 'a count for a group that waited'],
    ]],
    ['group-count', 'src/app/History.jsx', [
      ['the group of an entry', '{entry.group && <>', '{false && <>', 'history says'],
      ['a group that was left has no name', 'entry.group.name === null ?', 'false ?', 'history says'],
    ]],
    ['group-count', 'src/app/Correct.jsx', [['the total of the group goes down too', "{entry.group && ' and the group’s'}", '', 'history says']]],
    ['journey', 'src/app/Group.jsx', [['the lines of everybody', 'group.lines.map((', 'group.lines.slice(1).map((', 'three people']]],
    ['group', 'src/app/Group.jsx', [
      ['the role stays when inviting', "'Let them invite': set(null, true,", "'Let them invite': set(false, true,", 'letting somebody invite who'],
      ['an owner can still invite, and it says so', '(m?.owner ? ', '(false ? ', 'stopping somebody inviting'],
      ['who is no owner any more can’t invite either', 'onYes: set(false, false,', 'onYes: set(false, null,', 'stopping an owner'],
      ['a failure is told', ": read.state === 'failed' ?", ": read.state === 'never' ?", 'a group that can’t be read'],
      ['who isn’t in it is told so', ': !read.data ? <>', ': false ? <>', 'for who isn’t in it'],
      ['the figure of each member', '{number(m.units)}', '{number(0)}', 'members see the total'],
      ['the words about once a day', '<Daily /> They don’t', 'They don’t', 'members see the total'],
      ['the words of the app look different', '<> <span className="tag">{children}</span></>', '<> {children}</>', 'members see the total'],
      ['a question before leaving', 'onClick={() => setLeaving(true)}', 'onClick={leave}', 'a person leaves'],
      ['read again after a lost answer', '      await refresh(); // it', '      // it', 'a failure to leave'],
      ['not told as left', "if (answer?.done) return { done: group.name };\n      await", 'return { done: group.name };\n      await', 'a failure to leave'],
      ['the only owner is told', '{group.onlyOwner && <p', '{false && <p', 'the only owner is told'],
      ['the only owner has no button', '!group.onlyOwner && <Button', '<Button', 'the only owner is told'],
      ['why it was refused', "answer?.code === 'GROUP_NEEDS_OWNER' ?", 'false ?', 'the only owner is told'],
      ['only who may invite', '{(group.mayInvite || group.owner) && <a', '{<a', 'a member who may not invite'],
      ['no form for who may not', ': group.mayInvite ? <Invite', ': true ? <Invite', 'a member who may not invite'],
      ['the tools are for owners', '{group.owner && (', '{group.mayInvite && (', 'a member who may not invite'],
      ['withdrawing is for owners', "onWithdraw={group.owner ?", 'onWithdraw={group.mayInvite ?', 'a member who may not invite'],
      ['seven days', "useState('7')", "useState('30')", 'a link is made for seven'],
      ['the time that was chosen', 'days: Number(days)', 'days: 7', 'a link is made for seven'],
      ['a copy that fails is told', ".catch(() => setCopied('The app couldn’t copy it. Select the link and copy it yourself.'))", '.catch(() => {})', 'if the browser can’t copy'],
      ['too many links are told', "if (answer?.code === 'GROUP_LIMIT') return", 'if (false) return', 'too many links'],
      ['a question before withdrawing', "onWithdraw={group.owner ? () => setAsking({ about: 'links' })", "onWithdraw={group.owner ? () => change('withdraw', {}, '')", 'too many links'],
      ['a link that has ended goes', "if (answer?.done && ['remove', 'withdraw'].includes(what)) setLink(null);", '', 'an owner removes'],
      ['the person is not in their own list', '.filter((m) => !m.you)', '', 'an owner lets'],
      ['links already given are told', '{member.mayInvite && <p>', '{false && <p>', 'an owner lets'],
      ['a question before removing', "() => setAsking({ about: 'remove', member })", "() => change('remove', { member: member.ref }, '')", 'an owner removes'],
      ['no owner any more is told', "if (answer?.code === 'NOT_ALLOWED') return", 'if (false) return', 'who has stopped'],
      ['somebody who has left is told', "if (answer?.code === 'NOT_FOUND') return", 'if (false) return', 'who has stopped'],
      ['the tick before deleting', '(sure ? onDelete() : setWrong(true))', 'onDelete()', 'an owner deletes'],
      ['who lost the right to invite sees it', '    await refresh();\n    return {};', '    return {};', 'who has stopped'],
    ]],
    ['group', 'src/app/api.mjs', [
      ['the group is in no address', "get('/v1/group', { ...naming(account), 'x-group': id })", "get(`/v1/group?g=${id}`, { ...naming(account), 'x-group': id })", 'members see the total'],
    ]],
    ['group', 'src/app/App.jsx', [['another group is another screen', 'key={date ?? why}', 'key={date}', 'a link is made for seven']]],
    ['groups', 'src/app/invitation.mjs', [
      ['out of the address bar', "history.replaceState(null, '', '#join');", '', LINK],
      ['kept while signing in', "sessionStorage.setItem(KEY, JSON.stringify(next))", 'null', 'who comes with a link while signed out'],
      ['forgotten', 'else sessionStorage.removeItem(KEY);', '', LINK],
      ['a new one is told', 'for (const listen of listeners) listen(token);', '', 'a link that has ended'],
      ['another one in an open app', "addEventListener('hashchange', take);", '', 'a link that has ended'],
      ['only once', 'if (waiting) keep({ ...held, waiting: false });', '', 'somebody who has an account'],
    ]],
    ['groups', 'src/app/App.jsx', [
      ['to the invitation after signing up', "invitationWaited() ? '#join' : '#home'", "'#home'", 'who comes with a link while signed out'],
      ['to the invitation after signing in', "      if (person && ['', '#home'].includes(location.hash) && invitationWaited()) history.replaceState(null, '', '#join'); // back from signing in\n", '', 'somebody who has an account'],
      ['not for the next person', 'if (!mine) dropInvitation();', '', 'signing out forgets'],
      ['nor for somebody else signed in', 'if (!mine) dropInvitation();', 'if (!person) dropInvitation();', 'somebody else who has signed in'],
      ['nor after opening the app as another', ' && person.account !== last) dropOldInvitation();', ' && person.account !== last);', 'somebody else who has signed in'],
      ['nor in the middle of signing up', "{ dropInvitation(); return 'other'; }", "return 'other';", 'nor if they have signed in'],
      ['nor after deleting', '      dropInvitation();\n      end(account', '      end(account', 'deleting the account forgets'],
      ['nor after deleting elsewhere', 'if (ended) { dropInvitation();', 'if (ended) {', 'an account deleted on another device while'],
      ['nor after deleting before', '(dropOldInvitation(), end(last', '(end(last', 'an account deleted on another device before'],
    ]],
    ['groups', 'src/app/invitation.mjs', [['a link just opened stays', 'if (!opened) dropInvitation();', 'dropInvitation();', 'a link that opens the app']]],
    ['groups', 'src/app/SignedOut.jsx', [['nor after "I am under 18"', "{ dropInvitation(); location.hash = 'under18'; }", "location.hash = 'under18';", 'somebody under 18']]],
    ['groups', 'src/app/Groups.jsx', [
      ['signed out is told when making one', 'totals.read(); // it tells whether the person is signed out', '', 'who is signed out meanwhile'],
      ['why it was not made', "if (answer?.code === 'UNAUTHENTICATED') return { problem: 'Your", "if (false) return { problem: 'Your", 'who is signed out meanwhile'],
      ['signed out is told when joining', "      onFail();\n      if (answer?.code === 'UNAUTHENTICATED')", "      if (answer?.code === 'UNAUTHENTICATED')", 'who is signed out meanwhile'],
      ['one group after a lost answer', 'key: key.current', 'key: crypto.randomUUID()', MADE],
      ['a name that is one', '!cleanName(name) && { name: NAME_WRONG }', 'false', MADE],
      ['a tick before making one', "!agreed && { agreed: 'Tick the box if you have read what members see.' }", 'false', MADE],
      ['a tick before joining', "if (!agreed) { setTold({ wrong: 'Tick the box if you want to join.' }); return undefined; }", '', LINK],
      ['the words for a made-up one', '<strong>Use a made-up name. Don’t enter a real one. </strong>', "''", MADE],
      ['the limit is told', "if (answer?.code === 'GROUP_LIMIT') return { problem: TOO_MANY };", '', 'nobody can make more'],
      ['the focus is not lost', 'if (next.done) focusHeading();', '', LINK],
      ['forgotten once joined', 'if (answer?.done && answer.name) { dropInvitation();', 'if (answer?.done && answer.name) {', LINK],
      ['forgotten once turned down', "onClick={() => { dropInvitation(); location.hash", 'onClick={() => { location.hash', 'who is in the group already'],
      ['forgotten if already in it', 'if (answer.group) dropInvitation();', '', 'who is in the group already'],
      ['forgotten once ended', "setFound({ state: 'ended' }); dropInvitation(); }\n      else if", "setFound({ state: 'ended' }); }\n      else if", 'a link that has ended'],
      ['a failure is no end', "catch(() => { setFound({ state: 'failed' });", "catch(() => { setFound({ state: 'ended' });", 'a link that can’t be looked at'],
      ['waits for the sign-in', 'if (token) awaitSignIn();', '', 'who comes with a link while signed out'],
      ['a failed list is told', "state === 'failed' && <>", 'false && <>', 'a list that can’t be read'],
    ]],
    ['groups', 'src/app/useGroups.mjs', [['read again when looked at', "if (document.visibilityState === 'visible') look();", '', 'the list shows each group']]],
    ['group', 'src/app/app.css', [['a long name breaks', '.entry>span,label.check span,bdi{min-width:0;overflow-wrap:anywhere}\n', '', 'the page and the tools']]],
    ['signin', 'src/app/api.mjs', [['sign out names the account', "'/v1/sign-out', {}, naming(account)", "'/v1/sign-out', {}", NEW]]],
  ] : []),
];

// What a group is for (#145).
const SEEN = 'members see the words';
const INVITED = 'who opens a working link';
const MAKING = 'a group is made with words';
const OTHER = 'making a group again';
const CHANGE = 'an owner changes the words';
const THEIRS = 'another owner';
const OFFLINE = 'coming back to the app with no connection';
const SLOW = 'what is typed while saving';
GROUPS.push(
  ['about', 'src/app/api.mjs', [['the words are read', "about: typeof g.about === 'string' ? g.about : ''", "about: ''", SEEN]]],
  ['about', 'src/app/Group.jsx', [
    ['on the page of the group', '<About words={group.about} />', '', SEEN],
    ['the screen stays with what was typed', 'useGroup(person, id, totals, true)', 'useGroup(person, id, totals)', OFFLINE],
    ['said to be out of date', '      {stale}\n', '', OFFLINE],
    ['not an owner any more is told', 'onRefused={() => setTold({ problem: NOT_OWNER })}', 'onRefused={() => {}}', 'who has stopped'],
  ]],
  ['about', 'src/app/Groups.jsx', [
    ['before joining', '<About words={found.about} />', '', INVITED],
    ['the words of the answer', 'about: answer.about, group: answer.group', 'group: answer.group', INVITED],
    ['sent when making', "about: words.text ?? '', agreed", 'agreed', MAKING],
    ['said at once', '...(words.wrong && { about: ABOUT_WRONG[words.wrong] }), ', '', MAKING],
    ['what was stored is told', 'other: (answer.about ?? null) !== words.text', 'other: false', OTHER],
  ]],
  ['about', 'src/app/About.jsx', [
    ['its own writing direction', 'dir="auto">{words}', '>{words}', 'words in another writing direction'],
    ['made-up text is asked for', '{MADE_UP && <strong>Write made-up text. </strong>}', '', MAKING],
    ['who sees it is told', ', and anybody who opens a working invitation link, which can be passed on.', '.', MAKING],
    ['the whole field comes into view', " onFocus={(event) => event.target.scrollIntoView({ block: 'nearest' })}", '', 'with the keyboard the whole field'],
    ['checked before saving', 'if (wrong) { setTold', 'if (false) { setTold', CHANGE],
    ['from the words the typing started from', 'send(typed === null ? about : from)', 'send(about)', THEIRS],
    ['the start is noted', 'if (typed === null) setFrom(about);', '', CHANGE],
    ['saving again replaces them', 'setFrom(now.about);', '', THEIRS],
    ['words that can’t be read are not said to be shown', "'ABOUT_CHANGED' && now)", "'ABOUT_CHANGED')", 'words that changed meanwhile and can’t be read'],
    ['an earlier try is one’s own', '[answer, now] = await send(now.about);', ';', 'an owner’s own earlier try'],
    ['what was typed meanwhile stays', 'setTyped((latest) => (latest === value ? null : latest));', 'setTyped(null);', SLOW],
    ['the next save starts from what was saved', 'setFrom(words);', '', SLOW],
  ]],
  ['about', 'src/app/app.css', [
    ['the lines as typed', '.about{white-space:pre-wrap;', '.about{', SEEN],
  ]],
);

// Public groups on the screens (#151).
const PUB_MADE = 'a public group is made';
const PUB_RETRY = 'choosing private after a lost public try';
const PUB_JOIN = 'a public group is found';
const PUB_MEMBER = 'a member sees the owners';
const PUB_LIST = 'the list of a member';
const PUB_OWNER = 'who is made an owner';
const PUB_MANAGE = 'an owner of a public group';
const PUB_BUTTON = 'an owner gets to Manage group';
const PUB_TOLD = 'before a public group is made, its owner';
const PUB_REMOVE = 'an owner can remove somebody';
const PUB_BLOCK = 'an owner can remove and block';
const PUB_FIGURE = 'a member of a public group is shown';
const PUB_FIGURES = 'the total is shown in the list';
GROUPS.push(
  ['public-groups', 'src/app/api.mjs', [['no total for who may not be told', '|| (g.public === true && g.owner !== true && g.total_units === undefined)', '', PUB_LIST]]],
  ['public-groups', 'src/app/Groups.jsx', [
    ['what a first total can show', ' One of them may have counted most of the first total, and your name is beside it.', '', PUB_TOLD],
    ['the total in one’s own list', '(g.total ?? g.shown) !== undefined ?', 'g.total !== undefined ?', PUB_FIGURES],
    ['the kind is sent', '...(open && { public: true })', '', PUB_MADE],
    ['another kind than chosen is told', "otherKind: (answer.public === true) !== open", 'otherKind: false', PUB_RETRY],
    ['asked again for another kind', 'const agreed = agreedTo === open;', 'const agreed = agreedTo !== null;', PUB_RETRY],
    ['the owner’s name is told of', 'Anybody you make an owner has their name shown in the same way. ', '', PUB_MADE],
  ]],
  ['public-groups', 'src/app/About.jsx', [['who sees the words', "{open ? 'Everybody signed in sees it, also before joining.'", "{false ? ''", PUB_MADE]]],
  ['public-groups', 'src/app/PublicGroups.jsx', [
    ['the total is shown', 'export const Published = ({ units }) => (units ? (', 'export const Published = ({ units }) => (false ? (', PUB_FIGURE],
    ['said how old it can be', 'Rounded down to 100, and updated at most every 15 minutes.', '', PUB_FIGURE],
    ['in the list of public groups', '{g.shown && <>', '{false && <>', PUB_FIGURES],
    ['before joining', '      <Published units={group.shown} />\n', '', PUB_FIGURES],
    ['the tick', 'if (!agreed) {', 'if (false) {', PUB_JOIN],
    ['said before joining what a first total can show', 'Everybody signed in sees the group’s total, rounded down to 100. You may have counted most of the first one. You can add', 'You can add', PUB_JOIN],
    ['said before joining that an owner’s name is public', 'If an owner later makes you an owner, your name is shown to everybody signed in. ', '', PUB_JOIN],
  ]],
  ['public-groups', 'src/app/Group.jsx', [
    ['a member is told the limit', '<p className="muted">You can add at most 10,000 a day to this group.</p>', '', PUB_MEMBER],
    ['no total for a member', 'const limited = group.public && !group.owner;', 'const limited = false;', PUB_MEMBER],
    ['a member is told what a first total can show', " Everybody signed in sees the group’s total, rounded down to 100. You may have counted most of the first one.'}", "'}", PUB_MEMBER],
    ['the new owner is told', '{group.public && group.owner && <p', '{false && <p', PUB_OWNER],
    ['how to come back', "{group.closed ? CLOSED_TO_ALL : group.public ? 'You can join again from the list.' : 'To come back you need a new invitation.'}", 'To come back you need a new invitation.', PUB_MEMBER],
    ['no links', ': group.public ? <p>Anyone', ': false ? <p>Anyone', PUB_MANAGE],
    ['told before making an owner', '{group.public && !member.owner && <p>', '{false && <p>', PUB_MANAGE],
    ['owners have the button', '{(group.mayInvite || group.owner) && <a', '{group.mayInvite && <a', PUB_BUTTON],
    ['no word of inviting', "group.public ? 'is not an owner any more.' : ", '', 'who stops being an owner'],
    ['for owners', '{group.public && !group.owner && <p>', '{false && <p>', 'a member who opens Manage group'],
    ['block is offered', "more={group.public ? { 'Remove and block'", "more={false ? { 'Remove and block'", PUB_BLOCK],
    ['block is sent', 'member: member.ref, block: true }', 'member: member.ref }', PUB_BLOCK],
    ['told what each does', 'Removed, they can join again from the list. Blocked, they can’t, and that can’t be undone.', '', PUB_REMOVE],
    ['no right to invite to give', '...(!group.public && !member.owner', '...(!member.owner', PUB_MANAGE],
  ]],
);

// Reporting a problem (#165 part 5).
const SENDS = 'a member reports somebody';
const TWICE = 'after a lost answer it is sent once';
const LEFT = 'who is not in the group any more';
if (findBrowser()) GROUPS.push(['report', 'src/app/Report.jsx', [
  ['said first that nobody reads it at once', '<strong>Nobody reads this at once.</strong>', '', SENDS],
  ['who it is about', "...(subject === 'MEMBER' && !member && { member: 'Choose who it is about.' }),", '', SENDS],
  ['the same report on a second try', 'key: key.current', 'key: crypto.randomUUID()', TWICE],
  ['another report for other words', 'key.current = crypto.randomUUID(); setGiven', 'setGiven', TWICE],
  ['the limit is told', "if (answer?.code === 'REPORT_LIMIT') return { limit: true };", '', 'at the limit'],
  ['who has left is told', "if (answer?.code === 'NOT_FOUND')", 'if (false)', 'who is reported and has just left'],
  ['the address for who is not in it', '{group === null && <Contact', '{false && <Contact', LEFT],
]], ['report', 'src/app/Groups.jsx', [['the address under Groups', '<Contact person={person}>A problem in a group that you have left? Write to</Contact>', 'null', LEFT]]],
['report', 'src/app/Group.jsx', [['a way to it when managing', '      <div className="row"><ReportLink id={id} /></div>\n', '', 'an owner finds it']]]);

// The operator's page (#165 part 6).
const DEALS = 'the reports are shown after the code';
if (findBrowser()) GROUPS.push(['operator', 'src/app/Operator.jsx', [
  ['a wrong code is told', "if (answer?.code === 'OPERATOR_CODE') return { problem: 'That isn’t the code.' };", '', DEALS],
  ['a locked code is told', "if (answer?.code === 'OPERATOR_LOCKED') return { problem: 'Too many wrong codes. Wait for the next hour.' };", '', 'too many wrong codes'],
  ['a reason first', 'if (!words) { setTold', 'if (false) { setTold', DEALS],
  ['the code is asked again', 'await refresh(); // the visit', '// the visit', 'when a visit has ended'],
  ['a failure is told', 'if (!answer) return { problem: AGAIN };', '', 'a failure to read'],
  ['that the group has gone', '<p>The group has been deleted.</p>', 'null', 'what was deleted'],
  ['nothing for who is not listed', "if (data.code === 'NOT_FOUND')", 'if (false)', 'whoever isn’t listed'],
]]);

// What an operator does (#165 part 6).
const TAKES = 'a description is taken away';
const FIRST_GROUPS = 'suspending an only owner';
if (findBrowser()) GROUPS.push(['operator', 'src/app/Act.jsx', [
  ['a reason before anything is done', '...(wrongWhy(cleanReport(why)) && { why: wrongWhy(cleanReport(why)) })', '', TAKES],
  ['what is in force can be lifted', 'measures.filter(inForce), true', 'measures.filter(inForce), false', TAKES],
  ['the one who was chosen', "about === 'person' ? given.member : ", "about === 'person' ? '' : ", 'a name is given'],
  ['which groups go first', 'if (answer.groups) {', 'if (false) {', FIRST_GROUPS],
  ['the group that was chosen', "about === 'group' ? given.group : ''", "''", FIRST_GROUPS],
  ['a question before deleting', "given.kind === 'DELETE' ? setAsking(true) : send()", 'send()', FIRST_GROUPS],
  ['why it was refused', 'if (REFUSED[answer.code]) return', 'if (false) return', 'what the server refuses'],
]]);

// What people are told of what an operator has done (#165 part 6).
const DONE_TO = 'the Groups screen says what was done';
const HIDES = 'a hidden group is listed';
const WAITS = 'a suspended person is told';
const TAKES_BACK = 'a suspended person who takes';
if (findBrowser()) GROUPS.push(['notices', 'src/app/Notices.jsx', [
  ['that it is lifted', 'const over = n.liftedDay && lifted;', 'const over = false;', DONE_TO],
  ['where to object', '<Contact person={person}>If you think this is wrong, write to</Contact>', '', DONE_TO],
  ['a lost reason', '<p>The reason was not kept.</p>', 'null', 'a reason that was lost'],
  ['why it is hidden', '{data && <Notices person={person} groups={data} only={id} />}', '', HIDES],
  ['its only owner deletes it', "group.onlyOwner ? 'delete' : 'leave'", "'leave'", 'its only owner'],
]], ['notices', 'src/app/Groups.jsx', [
  ['no buttons that would be refused', '!none && !person.suspended && (', '!none && (', WAITS],
]], ['notices', 'src/app/App.jsx', [
  ['told on every screen', '{person.suspended && <Suspended />}', '', WAITS],
  ['told once it is refused', "if (code === 'ACCOUNT_SUSPENDED') return change({ suspended: true });", '', 'a page that was open already'],
  ['when the account goes', '(!person.suspended || person.deleted_after) &&', '!person.suspended &&', TAKES_BACK],
]], ['notices', 'src/app/Name.jsx', [['a held name', "kept instanceof HeldError ?", 'false ?', 'a name or words']]],
['notices', 'src/app/About.jsx', [['held words', "answer?.code === 'MEASURE_IN_FORCE'", 'false', 'a name or words']]],
['notices', 'src/app/Group.jsx', [['the way out of a hidden group', 'const other = hidden ?', 'const other = false ?', HIDES]]]);

function failingTests(t, file, target, edit, only = {}, more = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'app-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  for (const [path, text] of Object.entries(more)) writeFileSync(join(dir, path), text);
  writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...inherited } = process.env;
  const env = { ...inherited, ...only };
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', `tests/app/${file}.test.mjs`], { cwd: dir, env, timeout: 90_000, maxBuffer: 1e8 }, (_error, stdout) => {
      if (!only.APP_TEST_ONLY) for (const [why] of stdout.matchAll(/^\s*error: .*\n(?:.*\n){1,20}/gm)) t.diagnostic(why); // here nothing should fail, so say why
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the app and the local server has a test that fails without it', { concurrency: 3 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list, more = {}]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    }, { APP_TEST_ONLY: expected, APP_TEST_PATIENCE: '4000' }, more);
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  assert.deepEqual(await failingTests(t, 'server', 'src/app/app.css', (source) => source), []);
  if (findBrowser()) for (const file of ['home', 'count', 'history', 'access', 'signin', 'leaving', 'everybody', 'deleting', 'total', 'name', 'groups', 'about', 'report', 'operator']) assert.deepEqual(await failingTests(t, file, 'src/app/app.css', (source) => source), []);
});
