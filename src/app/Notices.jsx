// What an operator has done about a report, told to whom it concerns (#165 part 6). All of its words are test words, not approved.
import { useCallback, useState } from 'react';
import { About } from './About.jsx';
import { changeGroup, readGroups } from './api.mjs';
import { Ask, Button, Problem, focusHeading, takeAway } from './controls.jsx';
import { dayName } from './days.mjs';
import { Draft, Name, useAsk } from './Groups.jsx';
import { Contact } from './Report.jsx';
import { useFresh } from './useGroups.mjs';

/** For each kind: what was done, and what to say once it is lifted. */
const SAID = {
  GROUP_ABOUT: [(group) => <>What people read about {group} was taken away. It can’t be written again until we allow it.</>, (group) => <>You can write again what people read about {group}.</>],
  GROUP_NAME: [(group) => <>{group} was given this neutral name.</>],
  GROUP_HIDDEN: [() => 'A group that you are in is hidden.', (group) => <>{group} is no longer hidden.</>],
  ACCOUNT_NAME: [() => 'Your display name was replaced. You can’t change it until we allow it.', () => 'You can choose your display name again.'],
  ACCOUNT_SUSPENDED: [() => 'Your account is suspended, and you were taken out of your groups.', () => 'Your account is no longer suspended.'],
  ACCOUNT_GROUP_DELETED: [() => 'A group that you were in was deleted.'],
};

/** groups: from readGroups. only: the id of one group that it is about. */
export function Notices({ person, groups, only }) {
  const list = groups.notices.filter((n) => SAID[n.kind] && (!only || n.group === only));
  if (!list.length) return null;
  const nameOf = (id) => groups.find((g) => g.id === id)?.name ?? 'A group';
  return (
    <section className="card">
      <h2>After a report</h2>
      <ul className="list">
        {list.map((n, i) => {
          const [done, lifted] = SAID[n.kind];
          const over = n.liftedDay && lifted;
          const why = over ? n.liftedWhy : n.why;
          return <li key={`${i} ${n.kind}`}><p><strong>{(over ? lifted : done)(<Name>{nameOf(n.group)}</Name>)}</strong></p><p className="muted">{dayName(over ? n.liftedDay : n.day)}</p>{why ? <About words={why} /> : <p>The reason was not kept.</p>}</li>;
        })}
      </ul>
      <Contact person={person}>If you think this is wrong, write to</Contact>
      <p><Draft /></p>
    </section>
  );
}

/** In place of a group that is hidden: why, and the way out. */
export function HiddenGroup({ person, totals, id }) {
  const { state, data, refresh, readAgain } = useFresh(useCallback(() => readGroups(person.account), [person.account]), totals.read);
  const [asking, setAsking] = useState(false);
  const [told, run] = useAsk();
  const group = data?.find((g) => g.id === id);
  const go = () => {
    takeAway(() => setAsking(false));
    return run(async () => {
      const answer = await changeGroup(person.account, group.onlyOwner ? 'delete' : 'leave', { group: id, ...(group.onlyOwner && { agreed: true }) }).catch(() => null);
      if (answer?.done) return { done: group.onlyOwner ? 'The group is deleted.' : 'You have left the group.' };
      await refresh();
      return { problem: 'This wasn’t done, as far as the app can tell. Please try again.' };
    });
  };
  const back = <p><a className="back" href="#groups">Back to Groups</a></p>;
  if (told.done) return <>{back}<p className="note" role="status">{told.done}</p></>;
  return (
    <>
      {back}
      <p role="status"><strong>This group is hidden after a report.</strong> Nobody can open it, join it or count for it.</p>
      {told.problem && <Problem>{told.problem}</Problem>}
      {state === 'loading' && !data && <p>Loading…</p>}
      {state === 'failed' && <Button onClick={() => { focusHeading(); readAgain(); }}>Try again</Button>}
      {data && <Notices person={person} groups={data} only={id} />}
      {group && <div className="row"><Button className="danger" once onClick={() => setAsking(true)}>{group.onlyOwner ? 'Delete group' : 'Leave group'}</Button></div>}
      {asking && (
        <Ask title={group.onlyOwner ? 'Delete this group?' : 'Leave this group?'} yes={group.onlyOwner ? 'Delete' : 'Leave'} no={group.onlyOwner ? 'Keep it' : 'Stay'} onYes={go} onNo={() => setAsking(false)}>
          <p>{group.onlyOwner ? 'It goes for everybody. What was counted stays in everybody’s own total and in the shared one. This can’t be undone.' : 'What you counted stays in your own total and in the group’s.'}</p>
        </Ask>
      )}
    </>
  );
}

/** Above every screen of somebody who is suspended. */
export const Suspended = () => (
  <p className="note warn" role="alert"><strong>Your account is suspended after a report.</strong> Nothing new is counted, and you can’t be in a group. What you count waits on this device. You can still see your counts and delete your account. <a href="#groups">See why</a> <Draft /></p>
);
