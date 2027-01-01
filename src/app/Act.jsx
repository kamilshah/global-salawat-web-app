// What an operator does about a report, and what was done before (#165 part 6). All of its words are test words, not approved.
import { useState } from 'react';
import { cleanReport } from '../groups/report.mjs';
import { About } from './About.jsx';
import { operate } from './api.mjs';
import { Ask, Button, Problem, takeAway } from './controls.jsx';
import { dayName } from './days.mjs';
import { Name, useAsk } from './Groups.jsx';
import { Choice } from './Report.jsx';

const AGAIN = 'The app couldn’t be reached. Please try again. It won’t be done twice.';
/** about: what it is done to. lasts: until it is lifted. name: what it is called once it is done. */
const ACTIONS = {
  GROUP_ABOUT: { words: 'Take away what the group says it is for', about: 'group', lasts: true, name: 'Words taken away' },
  GROUP_NAME: { words: 'Give the group a neutral name', about: 'group', name: 'Group given a neutral name' },
  GROUP_HIDDEN: { words: 'Hide a group', about: 'group', lasts: true, name: 'Group hidden' },
  DELETE: { words: 'Delete a hidden group', about: 'group' },
  ACCOUNT_NAME: { words: 'Give somebody a neutral name', about: 'person', lasts: true, name: 'Person given a neutral name' },
  ACCOUNT_SUSPENDED: { words: 'Suspend somebody’s account', about: 'person', lasts: true, name: 'Account suspended' },
  ACCOUNT_GROUP_DELETED: { name: 'Told that their group was deleted' },
};
const CHOICES = Object.entries(ACTIONS).filter(([, a]) => a.words);
const REFUSED = { GROUP_NOT_HIDDEN: 'Hide the group first.', MEASURE_TAKEN: 'This is done already, with another reason.', NOT_FOUND: 'They have left the group, or it has gone.', VALIDATION_FAILED: 'This can’t be done. You can’t suspend yourself.' };
const NEW = { kind: '', member: '', group: '' };

/** A reason, which the people concerned read too. */
function Why({ id, label, value, onChange, wrong }) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows="2" dir="auto" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? `${id}-wrong` : undefined} />
      {wrong && <p id={`${id}-wrong`} className="error" role="alert">{wrong}</p>}
    </>
  );
}
const wrongWhy = (words) => (words ? null : words === null ? 'Say why. The people concerned will read it.' : 'Use at most 500 characters.');

/** onDone(done): true once something is done, and false when the next thing is begun. */
export function Act({ report: r, person, refresh, onDone }) {
  const [given, setGiven] = useState(NEW);
  const [why, setWhy] = useState('');
  const [owned, setOwned] = useState(null); // { member, groups }: what has to go before this person can be suspended
  const [asking, setAsking] = useState(false);
  const [told, run, setTold] = useAsk();
  const { about } = ACTIONS[given.kind] ?? {};
  const set = (name) => (value) => { setGiven((now) => ({ ...now, [name]: value })); setTold({}); onDone(false); };
  const others = (r.now?.members ?? []).filter((m) => m.member !== r.member);
  const reported = r.then.name !== null;
  const send = () => {
    const words = cleanReport(why);
    takeAway(() => setAsking(false));
    return run(async () => {
      const body = { report: r.report, why: words, group: about === 'group' ? given.group : '', member: about === 'person' ? given.member : given.group && owned.member };
      const answer = await (given.kind === 'DELETE' ? operate(person.account, 'delete-group', body) : operate(person.account, 'act', { kind: given.kind, ...body })).catch(() => null);
      if (!answer) return { problem: AGAIN };
      if (answer.groups) { setOwned({ member: given.member, groups: answer.groups }); return { first: true }; }
      if (REFUSED[answer.code]) return { problem: REFUSED[answer.code] };
      if (answer.done) {
        if (given.kind === 'DELETE') setOwned((now) => now && { ...now, groups: now.groups.filter((g) => g.group !== given.group) });
        setGiven(NEW);
        setWhy('');
        onDone(true);
      }
      await refresh(); // the visit can have ended
      return answer.done ? { done: true } : {};
    });
  };
  const go = () => {
    const wrong = { ...(!about && { kind: 'Choose what to do.' }), ...(about === 'person' && !given.member && !reported && { member: 'Choose who.' }), ...(wrongWhy(cleanReport(why)) && { why: wrongWhy(cleanReport(why)) }) };
    if (Object.keys(wrong).length) return setTold({ wrong });
    return given.kind === 'DELETE' ? setAsking(true) : send();
  };
  const { wrong = {} } = told;
  const field = (name) => `${name}-${r.report}`;
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
      <Choice id={field('kind')} label="What to do" options={CHOICES.map(([kind, { words }]) => [kind, words])} value={given.kind} onChange={set('kind')} wrong={wrong.kind} />
      {about === 'person' && <Choice id={field('who')} label="Who" first={reported ? `${r.then.name} (reported)` : undefined} options={others.map((m) => [m.member, m.name])} value={given.member} onChange={set('member')} wrong={wrong.member} />}
      {about === 'group' && owned?.groups.length > 0 && <Choice id={field('group')} label="Which group" first="The reported group" options={owned.groups.map((g) => [g.group, g.name])} value={given.group} onChange={set('group')} />}
      <Why id={field('act')} label="Why" value={why} onChange={setWhy} wrong={wrong.why} />
      <p className="muted">The people concerned read this. Don’t write who reported it, or anybody’s name.</p>
      {told.problem && <Problem>{told.problem}</Problem>}
      {told.first && <div className="note warn" role="alert"><p>They are the only owner of these groups. Hide and delete each first:</p><ul>{owned.groups.map((g) => <li key={g.group}><Name>{g.name}</Name></li>)}</ul></div>}
      <div className="row"><Button type="submit" once>Do this</Button></div>
      {asking && <Ask title="Delete this group?" yes="Delete" no="Keep it" onYes={send} onNo={() => setAsking(false)}><p>It goes for everybody. What was counted stays in everybody’s own total and in the shared one. This can’t be undone.</p></Ask>}
    </form>
  );
}

/** Everything that was done: first what is in force, which can be lifted. */
export function Measures({ measures, person, refresh }) {
  const inForce = (m) => !m.lifted_day && ACTIONS[m.kind]?.lasts;
  const list = (title, some, lift) => some.length > 0 && <><h2>{title}</h2>{some.map((m) => <Measure key={m.measure} measure={m} person={person} refresh={refresh} lift={lift} />)}</>;
  return <>{list('In force', measures.filter(inForce), true)}{list('Done earlier', measures.filter((m) => !inForce(m)), false)}</>;
}

function Measure({ measure: m, person, refresh, lift }) {
  const [why, setWhy] = useState('');
  const [told, run, setTold] = useAsk();
  const go = () => {
    const words = cleanReport(why);
    if (!words) return setTold({ wrong: wrongWhy(words) });
    return run(async () => {
      const answer = await operate(person.account, 'lift', { measure: m.measure, why: words }).catch(() => null);
      if (!answer) return { problem: AGAIN };
      await refresh(); // the visit can have ended, or another operator have lifted it
      return answer.done ? { done: true } : {};
    });
  };
  return (
    <section className="card">
      <p><strong>{ACTIONS[m.kind]?.name ?? m.kind}</strong><br /><Name>{m.name}</Name> · <span className="muted">{dayName(m.day)}</span></p>
      {m.why ? <About words={m.why} /> : <p className="muted">The reason was not kept.</p>}
      {m.lifted_day && <><p><strong>Lifted on {dayName(m.lifted_day)}</strong></p><About words={m.lifted_why} /></>}
      {lift && (
        <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
          <Why id={`lift-${m.measure}`} label="Why it is lifted" value={why} onChange={setWhy} wrong={told.wrong} />
          {told.problem && <Problem>{told.problem}</Problem>}
          <div className="row"><Button type="submit" once>Lift this</Button></div>
        </form>
      )}
    </section>
  );
}
