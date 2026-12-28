import { useState } from 'react';
import { signOut } from './api.mjs';
import { Button, Problem } from './controls.jsx';

/** onSignOut(done, { everywhere }): looks who is signed in now, after a request to sign out. Gives false if it is still this person. */
export function Account({ person, onSignOut }) {
  const [state, setState] = useState('');
  const leave = async (everywhere) => {
    if (state === 'busy') return;
    setState('busy');
    const answer = await signOut(person.account, everywhere).catch(() => 'UNREACHABLE');
    if (!(await onSignOut(answer === 'DONE', { everywhere }))) setState('failed');
  };
  return (
    <>
      <section className="card">
        <h2>Sign-in</h2>
        <p>With Google. The app keeps only Google’s own number for your Google account, not your name, email address or picture.</p>
      </section>
      <section className="card">
        <h2>Time zone</h2>
        <p>{person.zone.replaceAll('_', ' ')}</p>
        <p className="muted">Your days start and end in this time zone. It can’t be changed in this version.</p>
      </section>
      {state === 'failed' && <Problem>You are still signed in. The app can’t be reached, so it couldn’t sign you out. Please try again.</Problem>}
      <div className="row">
        <Button off={state === 'busy'} once onClick={() => leave(false)}>Sign out</Button>
        <Button off={state === 'busy'} once onClick={() => leave(true)}>Sign out on all devices</Button>
      </div>
      <p className="muted">Counts that aren’t saved yet stay on this device, for this account.</p>
    </>
  );
}
