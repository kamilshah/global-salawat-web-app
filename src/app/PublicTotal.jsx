import { useCallback, useEffect, useRef, useState } from 'react';
import { readPublicTotal } from './api.mjs';
import { Button, number } from './controls.jsx';

/** The number that everybody sees (#121 scope 5). It is read when a screen opens, and never holds up or hides anything else. */
export function PublicTotal({ often = 'every 15 minutes', after = 'people have contributed' }) {
  const [shown, setShown] = useState({ state: 'loading' });
  const heading = useRef(null);
  const read = useCallback(() => {
    setShown({ state: 'loading' });
    readPublicTotal().then((total) => setShown({ state: 'ready', total }), () => setShown({ state: 'failed' }));
  }, []);
  useEffect(read, [read]);
  const { state, total } = shown;
  return (
    <section className="card shared" aria-busy={state === 'loading'}>
      <h2 ref={heading} tabIndex={-1}>Salawat submitted by participants</h2>
      {state === 'loading' && <p>Loading the public total…</p>}
      {state === 'failed' && <><p>The public total can’t be loaded just now.</p><Button onClick={() => { heading.current.focus(); read(); }}>Try again</Button></>}
      {state === 'ready' && (total === null ? <p>No public figure yet. It appears once enough {after}.</p>
        : <><p className="big">{number(total)}</p><p className="muted">Self-reported. Rounded, and updated at most {often}.</p></>)}
    </section>
  );
}
