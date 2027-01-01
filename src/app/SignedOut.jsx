import { useRef, useState } from 'react';
import art from '../../design/prototype/salawat.jpg';
import { accountOf } from '../signin/name.mjs';
import { cleanName } from '../signin/display-name.mjs';
import { Draft, JoinFirst } from './Groups.jsx';
import { signUp, stopSignUp } from './api.mjs';
import { Button, Problem } from './controls.jsx';
import { MEANING } from './Home.jsx';
import { dropInvitation } from './invitation.mjs';
import { NAME_WRONG, NameField, firstName } from './Name.jsx';
import { PublicTotal } from './PublicTotal.jsx';
import { useScreen } from './useScreen.mjs';

const SCREENS = {
  welcome: { title: 'Welcome', heading: 'Welcome to Global Salawat', Screen: Welcome },
  signin: { title: 'Sign in', Screen: SignIn },
  confirm: { title: 'Before you start', Screen: Confirm },
  join: { title: 'Join a group', Screen: JoinFirst },
  under18: { title: 'You can’t sign up', Screen: UnderAge },
};
const titleOf = ({ name }) => SCREENS[name].title;
const UNREACHABLE = 'The app can’t be reached. Please try again.';

/** The screens for somebody who is not signed in. note: what just happened. onSignedIn: see App.jsx. */
export function SignedOut({ note, onSignedIn }) {
  const { screen, heading } = useScreen(SCREENS, titleOf);
  const { title, heading: words = title, Screen } = SCREENS[screen.name];
  return (
    <main>
      <h1 ref={heading} tabIndex={-1}>{words}</h1>
      {note && screen.name === 'welcome' && <p className="note" role="status">{note}</p>}
      <Screen why={screen.why} onSignedIn={onSignedIn} />
    </main>
  );
}

function Welcome() {
  return (
    <>
      <p>Record your Salawat and see your own total and the shared total.</p>
      <img className="art" src={art} width="800" height="828" alt={`The green dome and a minaret, with the Salawat in Arabic. Meaning: ${MEANING}`} />
      <PublicTotal />
      <a className="button primary wide" href="#signin">Sign in to count</a>
      <p><a className="back" href="#join">I have a group invitation</a></p>
    </>
  );
}

/** Why the server sent the person back without signing them in (src/signin/handler.mjs). other: from Continue, below. */
const WHY = {
  cancelled: 'You didn’t finish signing in with Google, so you are not signed in.',
  late: 'That took too long. Please sign in again.',
  unreachable: 'Google can’t be reached just now. Please try again later.',
  failed: 'Signing in didn’t work. Please try again.',
  deleting: 'This account is being deleted, so it can’t be opened. Once that is finished, you can sign in again and start from nothing.',
  other: 'Somebody else has signed in on this browser since. Please sign in again to use your own account.',
  busy: 'Too many people are signing in just now. Please wait a minute and try again.',
  unavailable: 'Signing in isn’t available just now.',
};

function SignIn({ why }) {
  return (
    <>
      {Object.hasOwn(WHY, why ?? '') && <Problem key={why}>{WHY[why]}</Problem>}
      <p>Signing in gives you access to your account. It does not check who you are.</p>
      <p>The app keeps only Google’s own number for your Google account. It doesn’t keep your name, email address or picture.</p>
      <a className="button primary wide" href="/v1/sign-in">Sign in with Google</a>
      <p className="muted">You stay signed in until you sign out, or until 90 days without opening the app. On a shared device, sign out when you finish.</p>
    </>
  );
}

/** What a person agrees to, at sign-up and if they never have (#165). The words are not approved. */
export const CONSENT = 'I agree that the app keeps what I record, such as my counts and groups.';
export const AGREE_FIRST = 'Tick the box if you agree to this.';
const zoneOfDevice = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

function Confirm({ why: started = '', onSignedIn }) {
  const [zones] = useState(() => { // the device can use another name for its zone than the list has
    const [all, own] = [Intl.supportedValuesOf('timeZone'), zoneOfDevice()];
    return { own: own && own !== 'Etc/Unknown' ? own : '', all: all.includes(own) || !own || own === 'Etc/Unknown' ? all : [own, ...all] };
  });
  const [name, setName] = useState(firstName);
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const [zone, setZone] = useState(zones.own);
  const [wrong, setWrong] = useState({});
  const busy = useRef(false);

  /** Only one thing at a time, and an answer that never came may still have been a yes: who is signed in tells. */
  const run = async (work) => {
    if (busy.current) return;
    busy.current = true;
    setWrong({});
    const answer = await work().catch(() => 'UNREACHABLE');
    // Never into the account of somebody else, who has signed in in another tab: what is counted there would be theirs.
    const now = answer === 'STOPPED' || answer === 'VALIDATION_FAILED' ? 'nobody' : await onSignedIn(answer === 'DONE', await accountOf(started));
    if (now === 'in') return;
    busy.current = false;
    if (answer === 'STOPPED') { dropInvitation(); location.hash = 'under18'; }
    else if (now === 'other') location.hash = 'signin.other';
    else if (answer === 'SIGN_UP_ENDED') location.hash = 'signin.late';
    else setWrong(answer === 'VALIDATION_FAILED' ? { zone: 'Choose another time zone. If that doesn’t help, choose another name.' } : { all: UNREACHABLE });
  };
  const go = () => {
    const missing = { adult: !adult && 'Tick the box if you are 18 or over.', consent: !consent && AGREE_FIRST, name: !cleanName(name) && NAME_WRONG, zone: !zone && 'Choose your time zone.' };
    if (missing.adult || missing.consent || missing.name || missing.zone) return setWrong(missing);
    return run(() => signUp(started, zone, name));
  };
  const marked = (field) => (wrong[field] ? { 'aria-invalid': true, 'aria-describedby': `${field}-wrong` } : {});
  const told = (field) => wrong[field] && <p id={`${field}-wrong`} className="error" role="alert">{wrong[field]}</p>;
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
      <p>This service is for people aged 18 or over.</p>
      <label className="check"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} {...marked('adult')} /><span>I confirm I am 18 or over and accept the terms.</span></label>
      {told('adult')}
      <p className="muted">We record only that you confirmed, and when. This is your own declaration, not an age check.</p>
      <label className="check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} {...marked('consent')} /><span>{CONSENT} <Draft /></span></label>
      {told('consent')}
      <p className="muted">You can take this back at any time under Account.</p>
      <p className="placeholder">Terms and privacy notice: not yet written</p>
      <NameField value={name} onChange={setName} wrong={wrong.name} />
      <label htmlFor="zone">Time zone</label>
      <select id="zone" value={zone} onChange={(event) => setZone(event.target.value)} {...marked('zone')}>
        {!zones.own && <option value="">Choose</option>}
        {zones.all.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
      </select>
      {told('zone')}
      <p className="muted">Your days start and end in this time zone. It can’t be changed later in this version.</p>
      {told('all')}
      <div className="row"><Button type="submit" className="primary wide" once>Continue</Button></div>
      <div className="row"><Button className="wide" once onClick={() => run(async () => { return (await stopSignUp(started)) === 'LOCKED' ? 'UNREACHABLE' : 'STOPPED'; })}>I am under 18</Button></div>
    </form>
  );
}

function UnderAge() {
  return (
    <>
      <p>This service is for people aged 18 or over. No account has been made.</p>
      <a className="button" href="#welcome">Back to the start</a>
    </>
  );
}
