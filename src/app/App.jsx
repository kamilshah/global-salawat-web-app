import { useCallback, useEffect, useRef, useState } from 'react';
import mark from '../../design/prototype/salawat-mark.jpg';
import { Account } from './Account.jsx';
import { readSession } from './api.mjs';
import { Count } from './Count.jsx';
import { Button, Problem, focusHeading } from './controls.jsx';
import { Day, History } from './History.jsx';
import { Home } from './Home.jsx';
import { SignedOut } from './SignedOut.jsx';
import { dayName } from './days.mjs';
import { useCorrections } from './useCorrections.mjs';
import { useCounter } from './useCounter.mjs';
import { useScreen } from './useScreen.mjs';
import { useTotals } from './useTotals.mjs';

const SCREENS = {
  home: { title: 'Home', Screen: Home },
  count: { title: 'Count', Screen: Count },
  history: { title: 'History', Screen: History },
  account: { title: 'Account', Screen: Account },
};
/** The days are under History: they have a date in their address and no place of their own in the navigation. */
const titleOf = ({ name, date }) => (date ? dayName(date) : SCREENS[name].title);

export function App() {
  /** state: 'loading', 'failed', 'nobody' or 'ready' with the person. note: what just happened. */
  const [session, setSession] = useState({ state: 'loading' });
  const start = useCallback(() => {
    setSession({ state: 'loading' });
    readSession().then((person) => setSession({ state: person ? 'ready' : 'nobody', person }), () => setSession({ state: 'failed' }));
  }, []);
  useEffect(start, [start]);
  const pressed = useRef(false);
  useEffect(() => { if (pressed.current) focusHeading(); }, [session.state, session.person?.account]);
  /** Shows the first screen of whoever is signed in now, or of nobody. */
  const enter = (person, note) => {
    pressed.current = true;
    history.replaceState(null, '', person ? '#home' : '#welcome');
    setSession({ state: person ? 'ready' : 'nobody', person, note });
    return true;
  };
  /**
   * After Continue. done: the server made or found the account; if not, its answer can have been lost, so own is the account that
   * it would have made. Gives 'in', 'other' if somebody else is signed in here now, or 'nobody'.
   */
  const onSignedIn = async (done, own) => {
    const person = await readSession().catch(() => null);
    if (person === null) return 'nobody';
    if (!done && person.account !== own) return 'other';
    enter(person);
    return 'in';
  };
  /** discard: what to do on the device once this person is surely signed out. It gives whether the device did it. */
  const onSignOut = async (done, { everywhere = false, discard = async () => true } = {}) => {
    const now = done ? null : await readSession().catch(() => undefined); // the answer can be lost after the server signed out
    if (now === undefined || now?.account === session.person.account) return false;
    const kept = (await discard()) ? '' : ' This device couldn’t discard your counts, so they are still on it.';
    return enter(now, `${now ? 'Somebody else has signed in on this browser since. They are still signed in.' : 'You are signed out.'}${!now && everywhere && !done ? ' Your other devices may still be signed in. To be sure, sign in and choose this again.' : ''}${kept}`);
  };

  return (
    <>
      {session.person?.test && <p className="test"><strong>Test version</strong> · made-up data · all limits are test values</p>}
      <header className="brand"><img src={mark} alt="" width="26" height="34" /><span>Global Salawat</span></header>
      {session.state === 'ready' ? <SignedIn key={session.person.account} person={session.person} note={session.note} onSignOut={onSignOut} /> : session.state === 'nobody' ? <SignedOut note={session.note} onSignedIn={onSignedIn} /> : (
        <main>
          <h1 tabIndex={-1}>Global Salawat</h1>
          {session.state === 'loading' && <p>Loading…</p>}
          {session.state === 'failed' && <><p role="alert">The app can’t be reached. Nothing has been lost.</p><Button onClick={() => { pressed.current = true; start(); }}>Try again</Button></>}
        </main>
      )}
    </>
  );
}

function SignedIn({ person, note, onSignOut }) {
  const { screen, heading } = useScreen(SCREENS, titleOf);
  const { name, date } = screen;
  const totals = useTotals(person);
  const device = useCounter(person, totals.read);
  const corrections = useCorrections(person.account, totals.read);
  // The totals tell whether this person is still signed in. If something else says not, they are asked at once.
  const { signedOut, read } = totals;
  const { sync } = device;
  const { retry } = corrections;
  const asked = device.stopped === 'signIn' || corrections.signIn;
  useEffect(() => { if (asked) read(); }, [asked, read]);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !signedOut) { sync(); retry(); } // signed in again, such as in another tab
    was.current = signedOut;
  }, [signedOut, sync, retry]);
  const Screen = date ? Day : SCREENS[name].Screen;
  return (
    <div className="shell">
      <nav aria-label="Main">
        {Object.entries(SCREENS).map(([key, { title }]) => <a key={key} href={`#${key}`} aria-current={key === name ? 'page' : undefined}>{title}</a>)}
      </nav>
      <main>
        <h1 ref={heading} tabIndex={-1}>{titleOf(screen)}</h1>
        {signedOut && <Problem><strong>You are signed out here.</strong> What you count is kept on this device until you sign in again. <a href="/v1/sign-in">Sign in again</a></Problem>}
        {note && name === 'home' && <p className="note warn" role="status">{note}</p>}
        {name !== 'history' && corrections.answers.some((a) => a.outcome === 'refused') && <p className="note bad" role="alert"><strong>A correction was not saved.</strong> <a href="#history">See why</a></p>}
        <Screen key={date} date={date} person={person} totals={totals} device={device} corrections={corrections} onSignOut={onSignOut} />
      </main>
    </div>
  );
}
