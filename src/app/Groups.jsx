import { useCallback, useEffect, useRef, useState } from 'react';
import { ABOUT_WRONG, cleanAbout } from '../groups/about.mjs';
import { cleanName } from '../signin/display-name.mjs';
import { About, AboutField } from './About.jsx';
import { changeGroup, readGroups } from './api.mjs';
import { Button, Problem, focusHeading, number } from './controls.jsx';
import { awaitSignIn, dropInvitation, useInvitation } from './invitation.mjs';
import { MADE_UP, NAME_WRONG } from './Name.jsx';
import { Contact } from './Report.jsx';
import { Notices } from './Notices.jsx';
import { useFresh } from './useGroups.mjs';

const BOTH = { private: true, public: true }; // until the server has said otherwise
const NO_GROUPS = 'Groups aren’t open yet. Counting works without one.';
const TOO_MANY = 'You are in as many groups as you can be. Leave one first.';
/** The server refused it until the person agrees: the question to agree is then shown above (#165). */
export const AGREE_ABOVE = 'Agree above first, then try again.';
export const Draft = () => <span className="tag">Draft wording</span>;
/** After saying who sees the total of each member for the month: the same on every screen, so that none says more or less (#184). */
export const Daily = () => <>Those totals are updated once a day. Somebody who leaves or is removed isn’t listed any more, but the group’s total keeps what they counted, so others may be able to work it out.</>;
/** What people wrote themselves, in its own writing direction, so that it can't disturb the words around it. */
export const Name = ({ children }) => <bdi>{children}</bdi>;

export function Groups({ person, totals }) {
  const { state, data, readAgain } = useFresh(useCallback(() => readGroups(person.account), [person.account]), totals.read);
  const open = data?.open ?? BOTH;
  const none = !open.private && !open.public;
  return (
    <>
      {none && data?.length > 0 && <p className="note">Groups aren’t open just now. You can still open yours, to leave or delete them.</p>}
      {!none && <p>Private groups are joined by invitation. Anyone signed in can join a public one. <Draft /></p>}
      {state === 'loading' && <p>Loading your groups…</p>}
      {state === 'failed' && <><p role="alert">Your groups can’t be loaded. Nothing has been lost.</p><Button onClick={() => { focusHeading(); readAgain(); }}>Try again</Button></>}
      {state === 'ready' && !data.length && <p>{none ? NO_GROUPS : 'You’re not in a group. Counting works without one.'}</p>}
      {state === 'ready' && data.length > 0 && (
        <ul className="list">
          {data.map((g) => (
            <li key={g.id}><a className="item" href={`#group.${g.id}`}>
              <span><strong><Name>{g.name}</Name></strong><br /><span className="muted">{g.public && 'Public · '}{g.owner ? 'You are an owner' : 'Member'}</span></span>
              {g.hidden ? <span className="muted">Hidden after a report</span> : (g.total ?? g.shown) !== undefined ? <span><strong className="units">{number(g.total ?? g.shown)}</strong> <span className="muted">in total</span></span> : <span className="muted">No total yet</span>}
            </a></li>
          ))}
        </ul>
      )}
      {data && <Notices person={person} groups={data} />}
      {state !== 'loading' && !none && !person.suspended && (
        <div className="row"><a className="button primary" href="#create">Create a group</a>{open.public && <a className="button" href="#find">Find a public group</a>}{open.private && <a className="button" href="#join">Join with an invitation</a>}</div>
      )}
      {state !== 'loading' && (!none || data?.length > 0) && <Contact person={person}>A problem in a group that you have left? Write to</Contact>}
    </>
  );
}

/** Runs one request at a time and keeps what to tell: wrong for the fields, problem for the rest. consented: of the person, where a request can be refused for it. */
export function useAsk(consented) {
  const [told, setTold] = useState({});
  useEffect(() => { if (consented) setTold((now) => (now.problem === AGREE_ABOVE ? {} : now)); }, [consented]); // the question above has gone
  const busy = useRef(false);
  const run = async (work) => {
    if (busy.current) return;
    busy.current = true;
    setTold({});
    const next = await work();
    busy.current = false;
    setTold(next);
    if (next.done) focusHeading(); // the button has gone
  };
  return [told, run, setTold];
}

/** The tick that a person has read what members see, which the server asks for too. */
export function Agree({ agreed, onChange, wrong, children }) {
  return (
    <>
      <label className="check"><input type="checkbox" checked={agreed} onChange={(event) => onChange(event.target.checked)} {...(wrong && { 'aria-invalid': true, 'aria-describedby': 'agree-wrong' })} /><span>{children}</span></label>
      {wrong && <p id="agree-wrong" className="error" role="alert">{wrong}</p>}
    </>
  );
}

export function CreateGroup({ person, totals }) {
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const [agreedTo, setAgreedTo] = useState(null); // the kind that the tick was given for
  const [kind, setKind] = useState('private');
  const read = useFresh(useCallback(() => readGroups(person.account), [person.account]), totals.read);
  const opened = read.data?.open ?? BOTH;
  const choice = opened.private && opened.public;
  const open = choice ? kind === 'public' : opened.public;
  const agreed = agreedTo === open; // a tick for one kind is no tick for the other, however the kind came to change
  const setAgreed = (ticked) => setAgreedTo(ticked ? open : null);
  const key = useRef(crypto.randomUUID()); // the same one until it is made, so that a second try after a lost answer makes no second group
  const [told, run, setTold] = useAsk(person.consented);
  const go = () => {
    const words = cleanAbout(about);
    const wrong = { ...(!cleanName(name) && { name: NAME_WRONG }), ...(words.wrong && { about: ABOUT_WRONG[words.wrong] }), ...(!agreed && { agreed: 'Tick the box if you have read what members see.' }) };
    if (Object.keys(wrong).length) { setTold({ wrong }); return undefined; }
    return run(async () => {
      const answer = await changeGroup(person.account, 'create', { key: key.current, name, about: words.text ?? '', agreed: true, ...(open && { public: true }) }).catch(() => null);
      // A group made by an earlier try keeps the words and the kind it got then.
      if (answer?.done && answer.name) return { done: { ...answer, other: (answer.about ?? null) !== words.text, otherKind: (answer.public === true) !== open } };
      if (answer?.code === 'CONSENT_MISSING') return { problem: AGREE_ABOVE };
      if (answer?.code === 'PUBLIC_GROUPS_FULL') return { problem: 'There are as many public groups as there can be. A private group can still be made.' };
      if (answer?.code === 'GROUP_LIMIT') return { problem: TOO_MANY };
      if (answer?.code === 'NOT_ALLOWED') return { problem: 'Groups of this kind aren’t open just now. If yours was made earlier, it is in your list.' };
      totals.read(); // it tells whether the person is signed out
      if (answer?.code === 'UNAUTHENTICATED') return { problem: 'Your group was not made, as you are signed out here.' };
      if (answer?.code === 'GROUP_NOT_FOUND') key.current = crypto.randomUUID(); // it was made, and has gone since
      return { problem: 'Your group was not made, as far as the app can tell. Please try again. You won’t get two.' };
    });
  };
  if (told.done) {
    return (
      <>
        <p className="note" role="status"><strong><Name>{told.done.name}</Name></strong> is ready. You are its owner.</p>
        {told.done.otherKind && <p role="alert">The group was made already, as a {told.done.public ? 'public' : 'private'} group. That can’t be changed. You can delete it under Manage group.</p>}
        {told.done.public && <p>Anyone signed in can join it from the list of public groups.</p>}
        {told.done.other && (
          <>
            <p role="alert">The group was made already, with these words{told.done.about ? ':' : ': none.'} <a href={`#manage.${told.done.group}`}>Change them</a></p>
            <About words={told.done.about} />
          </>
        )}
        <div className="row"><a className="button primary" href={`#${told.done.public ? 'group' : 'manage'}.${told.done.group}`}>{told.done.public ? 'Open the group' : 'Invite people'}</a><a className="button" href="#groups">See your groups</a></div>
      </>
    );
  }
  const { wrong = {} } = told;
  if (!read.data) {
    // No kind is offered before it is known which are switched on.
    return read.state === 'failed'
      ? <><p role="alert">This can’t be loaded just now.</p><Button onClick={() => { focusHeading(); read.readAgain(); }}>Try again</Button></>
      : <p>Loading…</p>;
  }
  if (!opened.private && !opened.public) return <><p><a className="back" href="#groups">Back to Groups</a></p><p role="status">{NO_GROUPS}</p></>;
  return (
    <>
      <p><a className="back" href="#groups">Back to Groups</a></p>
      <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
        <label htmlFor="name">Group name</label>
        <input id="name" type="text" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={wrong.name ? true : undefined} aria-describedby={wrong.name ? 'name-wrong name-help' : 'name-help'} />
        {wrong.name && <p id="name-wrong" className="error" role="alert">{wrong.name}</p>}
        <p id="name-help" className="muted">{MADE_UP && <strong>Use a made-up name. Don’t enter a real one. </strong>}You become its owner.</p>
        {choice && <>
        <label htmlFor="kind">Who can join</label>
        <select id="kind" value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="private">Private: only with your invitation</option>
          <option value="public">Public: anyone signed in</option>
        </select>
        <p className="muted">This can’t be changed later.</p>
        </>}
        <AboutField value={about} onChange={setAbout} wrong={wrong.about} open={open} />
        {open ? (
          <p className="note"><strong>Who sees what</strong><br />Anyone signed in sees the name, what it is for and your display name, as soon as you make it. Nobody checks them first. Anybody you make an owner has their name shown in the same way. Owners see each member’s display name and one total each for the month, without the days. <Daily /> Other members see only the owners’ names and their own contributions. Its total, rounded down to 100, is shown to everybody signed in once 5 people have counted. One of them may have counted most of the first total, and your name is beside it. <Draft /></p>
        ) : <p className="note"><strong>What members see</strong><br />Members see each other’s display names and one total each for what they contributed to this group in the month, without the days. <Daily /> They don’t see lifetime totals or other groups. <Draft /></p>}
        <Agree agreed={agreed} onChange={setAgreed} wrong={wrong.agreed}>{open ? 'I understand who sees what.' : 'I understand what members see.'}</Agree>
        {told.problem && <p className="error" role="alert">{told.problem}</p>}
        <div className="row"><Button type="submit" className="primary wide" once>Create group</Button></div>
      </form>
    </>
  );
}

const NoLink = () => <p>Open the invitation link that you were sent, in this browser. If you don’t have it any more, ask the person who sent it.</p>;

export function JoinGroup({ person, totals }) {
  const token = useInvitation();
  return token ? <Invitation key={token} token={token} account={person.account} consented={person.consented} onFail={totals.read} /> : <NoLink />;
}

function Invitation({ token, account, consented, onFail }) {
  const [found, setFound] = useState({ state: 'loading' });
  const [agreed, setAgreed] = useState(false);
  const [told, run, setTold] = useAsk(consented);
  const look = useCallback(() => {
    setFound({ state: 'loading' });
    return changeGroup(account, 'look', { token }).then((answer) => {
      if (answer.done && answer.name) { setFound({ state: answer.group ? 'member' : 'invited', name: answer.name, about: answer.about, group: answer.group }); if (answer.group) dropInvitation(); }
      else if (answer.code === 'INVITATION_ENDED') { setFound({ state: 'ended' }); dropInvitation(); }
      else if (answer.code === 'NOT_ALLOWED') setFound({ state: 'closed' });
      else throw new Error('not an answer about it');
    }).catch(() => { setFound({ state: 'failed' }); onFail(); });
  }, [account, token, onFail]);
  useEffect(() => { look(); }, [look]);

  const go = () => {
    if (!agreed) { setTold({ wrong: 'Tick the box if you want to join.' }); return undefined; }
    return run(async () => {
      const answer = await changeGroup(account, 'join', { token, agreed: true }).catch(() => null);
      if (answer?.done && answer.name) { dropInvitation(); return { done: answer }; }
      if (answer?.code === 'CONSENT_MISSING') return { problem: AGREE_ABOVE };
      if (answer?.code === 'INVITATION_ENDED') { setFound({ state: 'ended' }); dropInvitation(); return {}; }
      if (answer?.code === 'NOT_ALLOWED') { setFound({ state: 'closed' }); return {}; }
      if (answer?.code === 'GROUP_LIMIT') return { problem: 'You can’t join now. The group is full, or you are in as many groups as you can be.' };
      onFail();
      if (answer?.code === 'UNAUTHENTICATED') return { problem: 'You haven’t joined, as you are signed out here. The invitation is kept in this tab.' };
      return { problem: 'The app couldn’t be reached. Please try again. You can’t join twice.' };
    });
  };
  const next = (group) => <div className="row"><a className="button primary" href={`#group.${group}`}>Open the group</a><a className="button" href="#groups">See your groups</a></div>;
  if (told.done) return <><p className="note" role="status">You are in <strong><Name>{told.done.name}</Name></strong> now.</p>{next(told.done.group)}</>;
  if (found.state === 'loading') return <p>Looking at your invitation…</p>;
  if (found.state === 'failed') return <><Problem>Your invitation can’t be looked at just now. It is kept in this tab.</Problem><Button onClick={() => { focusHeading(); look(); }}>Try again</Button></>;
  if (found.state === 'closed') return <><Problem>Joining by invitation isn’t open just now. Your invitation is kept in this tab.</Problem><a className="button" href="#home">Go home</a></>;
  if (found.state === 'ended') return <><Problem><strong>This invitation doesn’t work.</strong> Ask the person who sent it for a new one.</Problem><a className="button" href="#home">Go home</a></>;
  if (found.state === 'member') return <><p className="note" role="status">You are already in <strong><Name>{found.name}</Name></strong>.</p>{next(found.group)}</>;
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
      <p>You’ve been invited to <strong><Name>{found.name}</Name></strong>.</p>
      <About words={found.about} />
      <p className="note"><strong>What members see</strong><br />Your display name and one total for what you contributed to this group in the month, without the days. <Daily /> Not your lifetime total or other groups. Nothing about you is public. <Draft /></p>
      <Agree agreed={agreed} onChange={setAgreed} wrong={told.wrong}>I understand what members will see.</Agree>
      {told.problem && <p className="error" role="alert">{told.problem}</p>}
      <div className="row"><Button type="submit" className="primary" once>Join group</Button><Button onClick={() => { dropInvitation(); location.hash = 'home'; }}>Not now</Button></div>
    </form>
  );
}

/** For somebody who is not signed in: the server tells nothing about the group before. */
export function JoinFirst() {
  const token = useInvitation();
  useEffect(() => { if (token) awaitSignIn(); }, [token]);
  if (!token) return <><NoLink /><a className="button" href="#welcome">Back to the start</a></>;
  return (
    <>
      <p>You’ve been invited to a private group. Sign in to see which one, and to join. The invitation is kept in this tab until then.</p>
      <a className="button primary wide" href="#signin">Sign in to join</a>
    </>
  );
}
