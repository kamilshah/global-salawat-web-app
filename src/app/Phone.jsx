// The app for somebody who counts without an account (#202, ADR-003). Everything about them is on their phone only. All words are drafts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import art from '../../design/prototype/salawat.jpg';
import { indexedDbStore } from '../client/indexeddb-store.mjs';
import { createTally } from '../client/tally.mjs';
import { sendAddition, sendUndo } from './api.mjs';
import { Ask, Button, Problem, focusHeading, number, takeAway } from './controls.jsx';
import { dateIn, dayName } from './days.mjs';
import { Agree, Draft } from './Groups.jsx';
import { MEANING } from './Home.jsx';
import { PhoneCount, Undo } from './PhoneCount.jsx';
import { PublicTotal } from './PublicTotal.jsx';
import { AGREE_FIRST } from './SignedOut.jsx';
import { useDevice } from './useCounter.mjs';
import { useScreen } from './useScreen.mjs';

const ONCE_A_DAY = 'once a day';
// Without accounts nobody can tell how many people there were, so the screen promises a number of submissions only (ADR-003).
const ENOUGH = 'numbers have been submitted';
const SCREENS = {
  home: { title: 'Home', Screen: PhoneHome },
  count: { title: 'Count', Screen: PhoneCount },
  about: { title: 'About', Screen: PhoneAbout },
};
const titleOf = ({ name }) => SCREENS[name].title;
const nothing = () => {};
/** The day of the phone, in the zone where it is now. */
const dateHere = (ms) => dateIn(new Intl.DateTimeFormat().resolvedOptions().timeZone)(ms);

/** counting: from readCounting. */
export function PhoneApp({ counting: { settings, words } }) {
  const tally = useMemo(() => createTally({
    store: indexedDbStore({ name: 'global-salawat-phone' }), clock: () => Date.now(), dateOf: dateHere, settings, words, add: sendAddition, undo: sendUndo, online: () => navigator.onLine,
  }), [settings, words]);
  const device = useDevice(tally, nothing);
  const { view, notSaved, act, look } = device;
  // The screen stays as it was when the phone can't store, so that a typed number stays too. And an answer that comes in afterwards doesn't take away
  // the notice of a press that was not kept: only a press made after that, or Try again, does. An undo that began before can end much later.
  const last = useRef(null);
  if (view) last.current = view;
  const seen = last.current;
  const presses = useRef(0);
  const [missed, setMissed] = useState(0); // 0, or how many presses had been made when the last one was lost
  const press = useCallback(async (work) => {
    const number = (presses.current += 1);
    const kept = await act(work);
    setMissed((at) => (kept ? (number > at ? 0 : at) : presses.current));
    return kept;
  }, [act]);
  // The notice is at the top, which may be out of sight, such as after a typed number.
  const notice = useRef(null);
  useEffect(() => { if (missed) notice.current?.scrollIntoView({ block: 'nearest' }); }, [missed]);
  const lost = (notSaved || missed > 0) && (
    <div ref={notice}><Problem>This phone couldn’t keep or read your numbers just now. Your last press may not be counted.</Problem><Button onClick={async () => { focusHeading(); if (await look()) setMissed(0); }}>Try again</Button></div>
  );
  const { screen, heading } = useScreen(SCREENS, titleOf);
  const { Screen } = SCREENS[screen.name];
  if (!seen?.ready) {
    return (
      <main>
        <h1 tabIndex={-1}>{seen ? 'Welcome to Global Salawat' : 'Global Salawat'}</h1>
        {lost}
        {!seen && !notSaved && <p>Loading…</p>}
        {seen && <First onAgree={async () => { if (await press((c) => c.agree())) { focusHeading(); device.sync(); } }} />}
        {seen && <Undo device={{ ...device, view: seen, act: press }} />}
      </main>
    );
  }
  return (
    <div className="shell">
      <nav aria-label="Main">
        {Object.entries(SCREENS).map(([key, { title }]) => <a key={key} href={`#${key}`} aria-current={key === screen.name ? 'page' : undefined}>{title}</a>)}
      </nav>
      <main>
        <h1 ref={heading} tabIndex={-1}>{titleOf(screen)}</h1>
        {lost}
        <Screen device={{ ...device, view: seen, act: press }} most={settings.MAX_UNITS} />
      </main>
    </div>
  );
}

function First({ onAgree }) {
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [wrong, setWrong] = useState({});
  const go = () => {
    const missing = { adult: !adult && 'Tick the box if you are 18 or over.', agreed: !agreed && AGREE_FIRST };
    setWrong(missing);
    if (!missing.adult && !missing.agreed) onAgree();
  };
  return (
    <>
      <p>Count your Salawat and add them to the total of everybody. You don’t need an account. <Draft /></p>
      <img className="art" src={art} width="800" height="828" alt={`The green dome and a minaret, with the Salawat in Arabic. Meaning: ${MEANING}`} />
      <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
        <p>Your own numbers are kept only on this phone. If you lose it or clear this browser’s data, they are gone.</p>
        <p>Each number you submit goes to our server without your name, and is added to the shared total. You can undo it for about a day.</p>
        <label className="check"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} {...(wrong.adult && { 'aria-invalid': true, 'aria-describedby': 'adult-wrong' })} /><span>I confirm I am 18 or over.</span></label>
        {wrong.adult && <p id="adult-wrong" className="error" role="alert">{wrong.adult}</p>}
        <Agree agreed={agreed} onChange={setAgreed} wrong={wrong.agreed}>I agree that the numbers I submit are sent and added to the shared total.</Agree>
        <p className="muted">This phone notes that you ticked both. Our server is not told.</p>
        <p className="placeholder">Terms and privacy notice: not yet written</p>
        <div className="row"><Button type="submit" className="primary wide" once>Start counting</Button></div>
      </form>
      <PublicTotal often={ONCE_A_DAY} after={ENOUGH} />
    </>
  );
}

function PhoneHome({ device: { view } }) {
  const unsaved = view.waiting + view.checking + view.needsAttention;
  return (
    <>
      <img className="art" src={art} width="800" height="828" alt={`The green dome and a minaret, with the Salawat in Arabic. Meaning: ${MEANING}`} />
      <a className="button primary under-art" href="#count">Count Salawat</a>
      {view.notSubmitted > 0 && <p className="note"><strong>{number(view.notSubmitted)} not submitted.</strong> <a href="#count">Review and submit</a></p>}
      {unsaved > 0 && <p className="note"><strong>{number(unsaved)} submitted, not saved.</strong> <a href="#count">See why</a></p>}
      <section className="card"><h2>Today</h2><p className="big">{number(view.today)}</p><p className="muted">Saved, {dayName(view.date)}</p></section>
      <section className="card"><h2>Your running total</h2><p className="big">{number(view.total)}</p><p className="muted">Only on this phone.</p></section>
      <PublicTotal often={ONCE_A_DAY} after={ENOUGH} />
    </>
  );
}

function PhoneAbout({ device }) {
  const { act } = device;
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const clear = async () => {
    const done = await act((c) => c.clear());
    takeAway(() => { setAsking(false); setFailed(!done); });
  };
  return (
    <>
      <section className="card">
        <h2>Your numbers</h2>
        <p>Today’s number and your running total are only on this phone. Nobody else can see them, and nobody can bring them back if they are lost. <Draft /></p>
        <p>The app sends each number you submit, a random code for it, and how long this phone has tried to send it. It doesn’t send your name or anything that says who you are. Like every website, our server sees an internet address while it answers; the app doesn’t keep it.</p>
        <p className="placeholder">Terms, privacy notice and contact: not yet written</p>
      </section>
      <OldTotal device={device} />
      <section className="card">
        <h2>Stop, or start again</h2>
        <p>Clearing takes your numbers, and anything not sent yet, off this phone. You are asked to agree again before you count. What was added to the shared total stays in it.</p>
        {failed && <Problem>This phone couldn’t clear them. Please try again.</Problem>}
        <div className="row"><Button className="danger" once onClick={() => setAsking(true)}>Clear this phone</Button></div>
      </section>
      {asking && (
        <Ask title="Clear your numbers from this phone?" yes="Clear" no="Keep them" onYes={clear} onNo={() => setAsking(false)}>
          <p>They can’t be brought back, and what you submitted can no longer be undone.</p>
        </Ask>
      )}
    </>
  );
}

/** For a new phone, or a total from before the app. */
function OldTotal({ device: { act, view } }) {
  const [value, setValue] = useState('');
  const [told, setTold] = useState('');
  const save = async () => {
    try {
      if (!(await act((c) => c.setTotal(value)))) return setTold('failed');
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return setTold('wrong');
    }
    setValue('');
    return setTold('saved');
  };
  return (
    <section className="card">
      <h2>Type in an old total</h2>
      <p>For a new phone, or what you counted before. It takes the place of {number(view.total)}, and isn’t sent anywhere.</p>
      <form noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
        <label htmlFor="old-total">Your running total</label>
        <input id="old-total" type="text" inputMode="numeric" autoComplete="off" value={value} onChange={(event) => { setTold(''); setValue(event.target.value); }} aria-invalid={told === 'wrong' || undefined} aria-describedby={told === 'wrong' ? 'old-total-wrong' : undefined} />
        {told === 'wrong' && <p id="old-total-wrong" className="error" role="alert">Enter a whole number, such as 1200.</p>}
        {told === 'failed' && <Problem>This phone couldn’t save it. Please try again.</Problem>}
        <div role="status">{told === 'saved' && <p className="note">Saved on this phone.</p>}</div>
        <div className="row"><Button type="submit" once>Save this total</Button></div>
      </form>
    </section>
  );
}
