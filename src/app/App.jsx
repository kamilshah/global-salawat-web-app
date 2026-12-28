import { useCallback, useEffect, useRef, useState } from 'react';
import mark from '../../design/prototype/salawat-mark.jpg';
import { readSession } from './api.mjs';
import { Count } from './Count.jsx';
import { Button, focusHeading } from './controls.jsx';
import { Home } from './Home.jsx';
import { useCounter } from './useCounter.mjs';
import { useScreen } from './useScreen.mjs';
import { useTotals } from './useTotals.mjs';

const Unbuilt = () => <p>This screen is still being built.</p>;
const SCREENS = {
  home: { title: 'Home', Screen: Home },
  count: { title: 'Count', Screen: Count },
  history: { title: 'History', Screen: Unbuilt },
};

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
      {session.state === 'ready' ? <SignedIn person={session.person} /> : (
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
  const { name, heading } = useScreen(SCREENS);
  const totals = useTotals(person.zone);
  const device = useCounter(person, totals.read);
  const { title, Screen } = SCREENS[name];
  return (
    <div className="shell">
      <nav aria-label="Main">
        {Object.entries(SCREENS).map(([key, screen]) => <a key={key} href={`#${key}`} aria-current={key === name ? 'page' : undefined}>{screen.title}</a>)}
      </nav>
      <main>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        <Screen person={person} totals={totals} device={device} />
      </main>
    </div>
  );
}
