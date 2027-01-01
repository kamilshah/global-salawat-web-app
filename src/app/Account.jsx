import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { signOut } from './api.mjs';
import { Draft } from './Groups.jsx';
import { NameForm } from './Name.jsx';
import { Ask, Button, Problem, focusHeading, number, takeAway } from './controls.jsx';

export function Account({ person, totals, device, corrections, onSignOut, onNamed, onWithdraw }) {
  return (
    <>
      <section className="card">
        <h2>Your name</h2>
        <NameForm person={person} onFail={totals.read} onNamed={onNamed} />
      </section>
      <section className="card">
        <h2>Sign-in</h2>
        <p>With Google. The app keeps only Google’s own number for your Google account, not your name, email address or picture.</p>
      </section>
      <section className="card">
        <h2>Time zone</h2>
        <p>{person.zone.replaceAll('_', ' ')}</p>
        <p className="muted">Your days start and end in this time zone. It can’t be changed in this version.</p>
      </section>
      {person.can_withdraw && <TakeBack onWithdraw={onWithdraw} />}
      <SignOut account={person.account} device={device} corrections={corrections} onSignOut={onSignOut} />
      <p><a className="button danger" href="#delete">Delete account</a></p>
    </>
  );
}

/** As easy as agreeing was: one press, without a question (#165 Q1). onWithdraw(): gives whether it is surely done. */
function TakeBack({ onWithdraw }) {
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    setProblem('');
    if (await onWithdraw()) return focusHeading(); // the button has gone
    setBusy(false);
    return setProblem('Your consent was not taken back, as far as the app can tell. Please try again.');
  };
  return (
    <section className="card">
      <h2>Your consent</h2>
      <p>You agreed that the app keeps what you record. If you take that back, counting stops and you leave your groups at once. You then have 14 days to copy your history or agree again, before your account is deleted. <Draft /></p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="row"><Button off={busy} once onClick={go}>Take back my consent</Button></div>
    </section>
  );
}

export const UNREADABLE = 'This device can’t say what is waiting on it.';

/** What the device holds of this person, in words. Empty if there is nothing. */
async function lookAt(device, corrections) {
  let view = null;
  await device.act(async (c) => { view = await c.view(); return view; });
  const taken = await corrections.held();
  return view && taken ? inWords(view, taken) : [UNREADABLE];
}
export function inWords(view, taken) {
  const all = [
    [view.notSubmitted, 'not submitted.'],
    [view.waiting + view.checking, 'submitted, not saved yet.'],
    [view.needsAttention, 'could not be counted.'],
    [taken.reduce((sum, i) => sum + i.units, 0), 'being taken off an entry.'],
  ];
  return all.filter(([units]) => units).map(([units, words]) => `${number(units)} ${words}`);
}

/**
 * Signing out, which asks first if something is on the device (#112 scope 8). onSignOut(done, { everywhere, discard }): looks who is signed in
 * now, after a request to sign out, and shows it. Gives false if it is still this person.
 */
function SignOut({ account, device, corrections, onSignOut }) {
  const [asking, setAsking] = useState(null); // { question: 'held' or 'discard', everywhere, held }
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [underWay, setUnderWay] = useState('');
  const turn = useRef(0); // the question that is open: what was started for an earlier one no longer signs out

  /** The person has said no: the browser closes the question a moment before it tells. */
  const over = (mine) => mine !== turn.current || !document.querySelector('dialog')?.open;
  const run = async (work) => { setBusy(true); setProblem(''); await work(); setBusy(false); };
  const close = () => { turn.current += 1; setAsking(null); setProblem(''); setBusy(false); setUnderWay(''); };

  async function leave(everywhere, discard) {
    flushSync(() => setUnderWay('Signing you out…')); // at once: from here on Cancel would promise what it can't do
    const answer = await signOut(account, everywhere).catch(() => 'UNREACHABLE');
    if (await onSignOut(answer === 'DONE', { everywhere, discard })) return;
    takeAway(close);
    setProblem('You are still signed in. The app can’t be reached, so it couldn’t sign you out. What is on this device is still there. Please try again.');
  }
  const start = (everywhere) => run(async () => {
    const held = await lookAt(device, corrections);
    if (held.length) setAsking({ question: 'held', everywhere, held });
    else await leave(everywhere);
  });
  const submit = () => run(async () => {
    const mine = turn.current;
    const stored = await device.act((c) => c.submit());
    const [sent, refused] = await Promise.all([stored && device.sync(), corrections.retry()]);
    const held = await lookAt(device, corrections);
    if (over(mine)) return;
    if (!held.length && !refused) { await leave(asking.everywhere); return; }
    setAsking({ ...asking, held });
    setProblem(refused ? 'A correction was not saved. Cancel to see why.'
      : !navigator.onLine ? 'You are offline, so nothing can be sent.'
        : sent?.stopped === 'signIn' ? 'You are signed out here already. Sign in again to send them.'
          : sent && !sent.stopped && sent.view.needsAttention ? 'Some could not be counted. Cancel, and see them under Count.'
            : 'Not everything could be saved. It is kept on this device.');
  });
  const discard = async () => {
    const [counts, taken] = await Promise.all([device.act((c) => c.clear()), corrections.drop()]);
    return counts && taken;
  };
  /** Only what the question was about: another tab can have counted since. A device that can't be read now can't discard either, and says so. */
  const discardAndLeave = () => run(async () => {
    const mine = turn.current;
    const held = await lookAt(device, corrections);
    if (over(mine)) return;
    if (held[0] === UNREADABLE || held.join() === asking.held.join()) { await leave(asking.everywhere, discard); return; }
    setAsking({ ...asking, question: 'held', held });
    setProblem('What is on this device has changed. Please choose again.');
  });

  return (
    <>
      {!asking && problem && <Problem>{problem}</Problem>}
      <div className="row">
        <Button off={busy} once onClick={() => start(false)}>Sign out</Button>
        <Button off={busy} once onClick={() => start(true)}>Sign out on all devices</Button>
      </div>
      {asking?.question === 'held' && (
        <Ask key="held" title="You have counts not saved" yes="Submit now" no="Cancel" off={busy} underWay={underWay} onYes={submit} onNo={close}
          more={{ 'Keep for this account': () => run(() => leave(asking.everywhere)), Discard: () => { setProblem(''); setAsking({ ...asking, question: 'discard' }); } }}>
          <ul>{asking.held.map((words) => <li key={words}>{words}</li>)}</ul>
          {problem && <p className="error" role="alert">{problem}</p>}
          <p className="muted">If you keep them, they stay on this device until you sign in here again.</p>
        </Ask>
      )}
      {asking?.question === 'discard' && (
        <Ask key="discard" title="Discard them and sign out?" yes="Discard and sign out" no="Cancel" off={busy} underWay={underWay} onYes={discardAndLeave} onNo={close}>
          <p>What is not saved is taken off this device and can’t be brought back. What was sent without an answer may already have been saved, and then it stays in your totals.</p>
        </Ask>
      )}
    </>
  );
}
