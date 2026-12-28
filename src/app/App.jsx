import { useCallback, useEffect, useRef, useState } from 'react';
import mark from '../../design/prototype/salawat-mark.jpg';
import { readSession } from './api.mjs';
import { Count } from './Count.jsx';
import { Button, focusHeading } from './controls.jsx';
import { Day, History } from './History.jsx';
import { Home } from './Home.jsx';
import { dayName } from './days.mjs';
import { useCorrections } from './useCorrections.mjs';
import { useCounter } from './useCounter.mjs';
import { useScreen } from './useScreen.mjs';
import { useTotals } from './useTotals.mjs';

const SCREENS = {
  home: { title: 'Home', Screen: Home },
  count: { title: 'Count', Screen: Count },
  history: { title: 'History', Screen: History },
};
/** The days are under History: they have a date in their address and no place of their own in the navigation. */
const titleOf = ({ name, date }) => (date ? dayName(date) : SCREENS[name].title);

export function App() {
  const [session, setSession] = useState({ state: 'loading' });
  const start = useCallback(() => {
    setSession({ state: 'loading' });
    readSession().then((person) => setSession({ state: person ? 'ready' : 'nobody', person }), () => setSession({ state: 'failed' }));
  }, []);
  useEffect(start, [start]);
  const pressed = useRef(false);
  useEffect(() => { if (pressed.current) focusHeading(); }, [session.state]);

  return (
    <>
      {session.person?.test && <p className="test"><strong>Test version</strong> · made-up data · all limits are test values</p>}
      <header className="brand"><img src={mark} alt="" width="26" height="34" /><span>Global Salawat</span></header>
      {session.state === 'ready' ? <SignedIn key={session.person.account} person={session.person} /> : (
        <main>
          <h1 tabIndex={-1}>Global Salawat</h1>
          {session.state === 'loading' && <p>Loading…</p>}
          {session.state === 'nobody' && <p>Nobody is signed in.</p>}
          {session.state === 'failed' && <><p role="alert">The app can’t be reached. Nothing has been lost.</p><Button onClick={() => { pressed.current = true; start(); }}>Try again</Button></>}
        </main>
      )}
    </>
  );
}

function SignedIn({ person }) {
  const { screen, heading } = useScreen(SCREENS, titleOf);
  const { name, date } = screen;
  const totals = useTotals(person);
  const device = useCounter(person, totals.read);
  const corrections = useCorrections(person.account, totals.read);
  const Screen = date ? Day : SCREENS[name].Screen;
  return (
    <div className="shell">
      <nav aria-label="Main">
        {Object.entries(SCREENS).map(([key, { title }]) => <a key={key} href={`#${key}`} aria-current={key === name ? 'page' : undefined}>{title}</a>)}
      </nav>
      <main>
        <h1 ref={heading} tabIndex={-1}>{titleOf(screen)}</h1>
        {name !== 'history' && corrections.answers.some((a) => a.outcome === 'refused') && <p className="note bad" role="alert"><strong>A correction was not saved.</strong> <a href="#history">See why</a></p>}
        <Screen key={date} date={date} person={person} totals={totals} device={device} corrections={corrections} />
      </main>
    </div>
  );
}
