// Finding a public group and joining it (#151). Anybody signed in may: before joining they see the name, the words and who runs it.
import { useCallback, useState } from 'react';
import { About } from './About.jsx';
import { changeGroup, readPublicGroups } from './api.mjs';
import { Button, Problem, focusHeading, number } from './controls.jsx';
import { AGREE_ABOVE, Agree, Daily, Draft, Name, useAsk } from './Groups.jsx';
import { useFresh } from './useGroups.mjs';

export const Owners = ({ names }) => names.map((name, i) => <span key={i}>{i > 0 && ', '}<Name>{name}</Name></span>);
/** All that anybody but an owner is told of what a public group has counted. units: none until there is one to show. */
export const Published = ({ units }) => (units ? (
  <>
    <p className="muted">Published total</p>
    <p className="big">{number(units)}</p>
    <p className="muted">Self-reported. Rounded down to 100, and updated at most every 15 minutes.</p>
  </>
) : <p className="muted">No total yet. It is shown rounded down to 100, once at least 5 people have counted and it has reached 100.</p>);
const BackToList = () => <p><a className="back" href="#find">Back to Public groups</a></p>;

/** other: what to show while there is no list. */
function usePublicGroups(person, totals) {
  const { state, data, readAgain } = useFresh(useCallback(() => readPublicGroups(person.account), [person.account]), totals.read);
  const other = data ? (data.closed ? <p role="status">Public groups aren’t open yet.</p> : null) : state === 'failed'
    ? <><p role="alert">The public groups can’t be loaded just now.</p><Button onClick={() => { focusHeading(); readAgain(); }}>Try again</Button></>
    : <p>Loading the public groups…</p>;
  return { groups: data, other };
}

export function FindGroups({ person, totals }) {
  const { groups, other } = usePublicGroups(person, totals);
  return (
    <>
      <p><a className="back" href="#groups">Back to Groups</a></p>
      {!groups?.closed && <p>Anyone signed in can join these. Nobody has checked their names or words. <Draft /></p>}
      {other ?? (!groups.length ? <p>There are none yet.</p> : (
        <ul className="list">
          {groups.map((g) => (
            <li key={g.id}><a className="item" href={g.member ? `#group.${g.id}` : `#public.${g.id}`}>
              <span><strong><Name>{g.name}</Name></strong>{g.member && <> <span className="tag">you are in it</span></>}<br /><span className="muted">Run by <Owners names={g.owners} /></span>{g.shown && <><br /><span>Total: {number(g.shown)}</span></>}</span>
            </a><About words={g.about} /></li>
          ))}
        </ul>
      ))}
    </>
  );
}

export function PublicGroup({ person, totals, id }) {
  const { groups, other } = usePublicGroups(person, totals);
  const [agreed, setAgreed] = useState(false);
  const [told, run, setTold] = useAsk(person.consented);
  const group = groups?.find((g) => g.id === id);
  const go = () => {
    if (!agreed) { setTold({ wrong: 'Tick the box if you want to join.' }); return undefined; }
    return run(async () => {
      const answer = await changeGroup(person.account, 'join-public', { group: id, agreed: true }).catch(() => null);
      if (answer?.done && answer.name) return { done: answer };
      if (answer?.code === 'CONSENT_MISSING') return { problem: AGREE_ABOVE };
      if (answer?.code === 'GROUP_LIMIT') return { problem: 'You can’t join now. The group is full, or you are in as many groups as you can be.' };
      if (answer?.code === 'GROUP_NOT_FOUND') return { gone: true };
      totals.read(); // it tells whether the person is signed out
      if (answer?.code === 'UNAUTHENTICATED') return { problem: 'You haven’t joined, as you are signed out here.' };
      return { problem: 'The app couldn’t be reached. Please try again. You can’t join twice.' };
    });
  };
  const next = <div className="row"><a className="button primary" href={`#group.${id}`}>Open the group</a><a className="button" href="#groups">See your groups</a></div>;
  if (told.done) return <><p className="note" role="status">You are in <strong><Name>{told.done.name}</Name></strong> now.</p>{next}</>;
  if (other) return other;
  if (!group || told.gone) return <><BackToList /><p role="status">This group isn’t in the list any more.</p></>;
  if (group.member) return <><p className="note" role="status">You are already in <strong><Name>{group.name}</Name></strong>.</p>{next}</>;
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
      <BackToList />
      <h2><Name>{group.name}</Name></h2>
      <About words={group.about} />
      <p>Run by <Owners names={group.owners} /></p>
      <Published units={group.shown} />
      <p className="note"><strong>Who sees what</strong><br />Owners see your display name and one total for what you contributed to this group in the month, without the days. Other members don’t. <Daily /> Not your lifetime total or other groups. If an owner later makes you an owner, your name is shown to everybody signed in. Everybody signed in sees the group’s total, rounded down to 100. You may have counted most of the first one. You can add at most 10,000 a day to a public group, unless you are one of its owners. <Draft /></p>
      <Agree agreed={agreed} onChange={setAgreed} wrong={told.wrong}>I understand who sees what.</Agree>
      {told.problem && <Problem>{told.problem}</Problem>}
      <div className="row"><Button type="submit" className="primary" once>Join group</Button></div>
    </form>
  );
}
