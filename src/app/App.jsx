import { useCallback, useEffect, useRef, useState } from 'react';
import mark from '../../design/prototype/salawat-mark.jpg';
import { Account } from './Account.jsx';
import { EndedError, agreeConsent, deleteAccount, onLocked, onRefused, readSession } from './api.mjs';
import { Count } from './Count.jsx';
import { Button, Problem, focusHeading, takeAway } from './controls.jsx';
import { DeleteAccount, Ended } from './Delete.jsx';
import { Day, History } from './History.jsx';
import { Home } from './Home.jsx';
import { AGREE_FIRST, CONSENT, SignedOut } from './SignedOut.jsx';
import { dayName } from './days.mjs';
import { clearDevice, keepLast, lastAccount } from './device.mjs';
import { NameForm } from './Name.jsx';
import { Group, ManageGroup } from './Group.jsx';
import { Agree, CreateGroup, Draft, Groups, JoinGroup, useAsk } from './Groups.jsx';
import { Suspended } from './Notices.jsx';
import { Operator } from './Operator.jsx';
import { Report } from './Report.jsx';
import { FindGroups, PublicGroup } from './PublicGroups.jsx';
import { dropInvitation, dropOldInvitation, invitationWaited } from './invitation.mjs';
import { useCorrections } from './useCorrections.mjs';
import { useCounter } from './useCounter.mjs';
import { useScreen } from './useScreen.mjs';
import { useTotals } from './useTotals.mjs';

const SCREENS = {
  home: { title: 'Home', Screen: Home },
  count: { title: 'Count', Screen: Count },
  groups: { title: 'Groups', Screen: Groups },
  history: { title: 'History', Screen: History },
  account: { title: 'Account', Screen: Account },
  create: { title: 'Create a group', Screen: CreateGroup, under: 'groups' },
  join: { title: 'Join a group', Screen: JoinGroup, under: 'groups' },
  find: { title: 'Public groups', Screen: FindGroups, under: 'groups' },
  public: { title: 'Public group', Screen: PublicGroup, under: 'groups' }, // #public.<id>, before joining
  group: { title: 'Group', Screen: Group, under: 'groups' }, // #group.<id>; its name is in no title, which the browser keeps in its history
  manage: { title: 'Manage group', Screen: ManageGroup, under: 'groups' },
  invite: { title: 'Invite', Screen: ManageGroup, under: 'groups' },
  report: { title: 'Report a problem', Screen: Report, under: 'groups' },
  operator: { title: 'Reports', Screen: Operator, under: 'account' }, // no link leads there: an operator opens #operator
  delete: { title: 'Delete account', Screen: DeleteAccount, under: 'account' }, // under: no place of its own in the navigation
};
/** The days are under History: they have a date in their address and no place of their own in the navigation. */
const titleOf = ({ name, date }) => (date ? dayName(date) : SCREENS[name].title);

export function App() {
  /** state: 'loading', 'failed', 'nobody', 'ended', or 'ready' with the person. note: what just happened. */
  const [session, setSession] = useState({ state: 'loading' });
  const [locked, setLocked] = useState(false);
  useEffect(() => onLocked(setLocked), []);
  /** The account is being deleted, or gone. Only then does the device lose what it has of it. */
  const end = useCallback(async (account, deleted) => {
    setSession({ state: 'loading' }); // so that nothing is counted for it any more
    const cleared = deleted && await clearDevice(account);
    if (cleared && lastAccount() === account) keepLast(null); // an old tab leaves whoever has signed in since
    setSession({ state: 'ended', deleted, cleared });
  }, []);
  const start = useCallback(() => {
    setSession({ state: 'loading' });
    const last = lastAccount();
    readSession(last).then((person) => {
      if (person) keepLast(person.account);
      if (person && ['', '#home'].includes(location.hash) && invitationWaited()) history.replaceState(null, '', '#join'); // back from signing in
      else if (person && last && person.account !== last) dropOldInvitation();
      setSession({ state: person ? 'ready' : 'nobody', person });
    }, (error) => (error instanceof EndedError ? (dropOldInvitation(), end(last, error.deleted)) : setSession({ state: 'failed' })));
  }, [end]);
  useEffect(start, [start]);
  const pressed = useRef(false);
  useEffect(() => { if (pressed.current) focusHeading(); }, [session.state, session.person?.account]);
  /** Shows the first screen of whoever is signed in now, or of nobody. mine: they are who was here before, and have just signed in. */
  const enter = (person, note, mine = false) => {
    pressed.current = true;
    keepLast(person?.account);
    if (!mine) dropInvitation(); // it was for whoever has just left
    history.replaceState(null, '', !person ? '#welcome' : invitationWaited() ? '#join' : '#home');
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
    if (!done && person.account !== own) { dropInvitation(); return 'other'; }
    enter(person, '', true);
    return 'in';
  };
  /** discard: what to do on the device once this person is surely signed out. It gives whether the device did it. */
  const onSignOut = async (done, { everywhere = false, discard = async () => true } = {}) => {
    const now = done ? null : await readSession().catch(() => undefined); // the answer can be lost after the server signed out
    if (now === undefined || now?.account === session.person.account) return false;
    const kept = (await discard()) ? '' : ' This device couldn’t discard your counts, so they are still on it.';
    return enter(now, `${now ? 'Somebody else has signed in on this browser since. They are still signed in.' : 'You are signed out.'}${!now && everywhere && !done ? ' Your other devices may still be signed in. To be sure, sign in and choose this again.' : ''}${kept}`);
  };

  const change = (more) => setSession((now) => (now.state === 'ready' ? { ...now, person: { ...now.person, ...more } } : now));
  const onNamed = (name) => change({ name });
  const onAgreed = () => change({ consented: true });
  useEffect(() => onRefused((code) => change(code === 'CONSENT_MISSING' ? { consented: false } : { suspended: true })), []);

  /** Gives why the account is still there, or nothing once another screen is shown. */
  const onDelete = async () => {
    const { account } = session.person;
    const needed = await deleteAccount(account).catch(() => false);
    try {
      const now = await readSession(account);
      if (now?.account === account) return needed ? 'Your account has not been deleted, as a group would be left without an owner.' : 'Your account has not been deleted. Please try again.';
      enter(now, now ? 'Somebody else has signed in on this browser since. Your account was not deleted.' : 'You were signed out before, so your account was not deleted. Sign in again to delete it.');
    } catch (error) {
      if (!(error instanceof EndedError)) return 'The app can’t be reached, so it can’t say whether your account is deleted. What is on this device is still there. Please try again.';
      dropInvitation();
      end(account, error.deleted);
    }
    return '';
  };

  return (
    <>
      {session.person?.test && <p className="test"><strong>Test version</strong> · made-up data · all limits are test values</p>}
      <header className="brand"><img src={mark} alt="" width="26" height="34" /><span>Global Salawat</span></header>
      {locked && <Problem><strong>This site has locked.</strong> What you count is kept on this device. <a href="/">Open the page again</a> and enter the code.</Problem>}
      {session.state === 'ready' ? <SignedIn key={session.person.account} person={session.person} note={session.note} onSignOut={onSignOut} onDelete={onDelete} onNamed={onNamed} onAgreed={onAgreed} onEnded={end} />
        : session.state === 'nobody' ? <SignedOut note={session.note} onSignedIn={onSignedIn} />
        : session.state === 'ended' ? <Ended deleted={session.deleted} cleared={session.cleared} onCheck={start} onLeave={() => { pressed.current = true; setSession({ state: 'nobody' }); }} /> : (
        <main>
          <h1 tabIndex={-1}>Global Salawat</h1>
          {session.state === 'loading' && <p>Loading…</p>}
          {session.state === 'failed' && <><p role="alert">The app can’t be reached. Nothing has been lost.</p><Button onClick={() => { pressed.current = true; start(); }}>Try again</Button></>}
        </main>
      )}
    </>
  );
}

/** For who signed up before names were asked for. They are asked once, and can still sign out or delete their account. */
const NameFirst = ({ person, totals, onNamed }) => (
  <>
    <p>From now on everybody has a display name, for groups. Please choose yours to go on.</p>
    <NameForm person={person} onFail={totals.read} words="Continue" onNamed={(name) => takeAway(() => onNamed(name))} />
  </>
);

/** For who has not agreed to the words asked now. The server counts nothing new until then, and the device keeps what is tapped. */
function Consent({ person, totals, onAgreed }) {
  const [agreed, setAgreed] = useState(false);
  const [told, run, setTold] = useAsk();
  const go = () => {
    if (!agreed) return setTold({ wrong: AGREE_FIRST });
    return run(async () => {
      if (await agreeConsent(person.account).then(() => true, () => false)) { onAgreed(); return { done: true }; }
      totals.read(); // it tells whether the person is signed out
      return { problem: 'This wasn’t saved. Please try again.' };
    });
  };
  return (
    <form className="note warn" noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
      <p><strong>Until you agree, nothing new is counted and you can’t make, join, invite to or describe a group.</strong> What you count waits on this device. You can still see and correct your counts, leave groups and delete your account. To take your agreement back later, delete your account.</p>
      <Agree agreed={agreed} onChange={setAgreed} wrong={told.wrong}>{CONSENT} <Draft /></Agree>
      {told.problem && <p className="error" role="alert">{told.problem}</p>}
      <div className="row"><Button type="submit" className="primary">Agree</Button></div>
    </form>
  );
}

function SignedIn({ person, note, onSignOut, onDelete, onNamed, onAgreed, onEnded }) {
  const { screen, heading } = useScreen(SCREENS, titleOf);
  const { name, date, why } = screen;
  const totals = useTotals(person);
  const device = useCounter(person, totals.read);
  const corrections = useCorrections(person.account, totals.read);
  // The totals tell whether this person is still signed in. If something else says not, they are asked at once.
  const { signedOut, ended, read } = totals;
  const { sync } = device;
  const { retry } = corrections;
  const asked = device.stopped === 'signIn' || corrections.signIn;
  useEffect(() => { if (asked) read(); }, [asked, read]);
  useEffect(() => { if (ended) { dropInvitation(); onEnded(person.account, ended === 'deleted'); } }, [ended, onEnded, person.account]);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !signedOut) { sync(); retry(); } // signed in again, such as in another tab
    was.current = signedOut;
  }, [signedOut, sync, retry]);
  const nameless = !person.name && (SCREENS[name].under ?? name) !== 'account';
  const Screen = nameless ? NameFirst : date ? Day : SCREENS[name].Screen;
  return (
    <div className="shell">
      <nav aria-label="Main">
        {Object.entries(SCREENS).map(([key, { title, under }]) => !under && <a key={key} href={`#${key}`} aria-current={key === (SCREENS[name].under ?? name) ? 'page' : undefined}>{title}</a>)}
      </nav>
      <main>
        <h1 ref={heading} tabIndex={-1}>{nameless ? 'Choose a display name' : titleOf(screen)}</h1>
        {signedOut && <Problem><strong>You are signed out here.</strong> What you count is kept on this device until you sign in again. <a href="/v1/sign-in">Sign in again</a></Problem>}
        {note && name === 'home' && <p className="note warn" role="status">{note}</p>}
        {name !== 'history' && corrections.answers.some((a) => a.outcome === 'refused') && <p className="note bad" role="alert"><strong>A correction was not saved.</strong> <a href="#history">See why</a></p>}
        {person.suspended && <Suspended />}
        {!person.suspended && person.consented === false && name !== 'delete' && <Consent person={person} totals={totals} onAgreed={() => { onAgreed(); sync(); }} />}
        <Screen key={date ?? why} date={date} id={why} person={person} totals={totals} device={device} corrections={corrections} onSignOut={onSignOut} onDelete={onDelete} onNamed={onNamed} />
      </main>
    </div>
  );
}
