// "Report a problem" (#165 part 5). All of its words are test words, not approved.
import { useRef, useState } from 'react';
import { LONGEST_REPORT, REASONS, cleanReport } from '../groups/report.mjs';
import { changeGroup } from './api.mjs';
import { Button, Problem } from './controls.jsx';
import { useGroup } from './Group.jsx';
import { Draft, Name, useAsk } from './Groups.jsx';

const SUBJECTS = { GROUP: 'The group’s name or what it says it is for', MEMBER: 'Somebody in the group', SAFETY: 'Something else about safety' };
const NEW = { subject: '', member: '', reason: '', words: '' };
/** The address for whoever can't use the form, as the server gives it. */
export const Contact = ({ person, children }) => person.contact && <p className="note">{children} <a href={`mailto:${person.contact}`}>{person.contact}</a></p>;

/** first: what it stands for while nothing else is chosen. */
export function Choice({ id, label, first = 'Choose…', options, value, onChange, wrong }) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? `${id}-wrong` : undefined}>
        <option value="">{first}</option>
        {options.map(([key, words]) => <option key={key} value={key}>{words}</option>)}
      </select>
      {wrong && <p id={`${id}-wrong`} className="error" role="alert">{wrong}</p>}
    </>
  );
}

export function Report({ person, totals, id }) {
  const { group, other, stale, refresh } = useGroup(person, id, totals, true);
  const [given, setGiven] = useState(NEW);
  const [told, run, setTold] = useAsk();
  const key = useRef(crypto.randomUUID()); // the same one for a second try, and another one once anything is changed
  const set = (name) => (value) => { key.current = crypto.randomUUID(); setGiven((now) => ({ ...now, [name]: value })); setTold({}); };
  const back = <p><a className="back" href={`#group.${id}`}>Back to the group</a></p>;
  if (told.done) return <>{back}<p className="note" role="status">Your report is sent. Nobody in the group is told of it.</p></>;
  if (other) return <>{other}{group === null && <Contact person={person}>To report a problem in a group that you are not in any more, write to</Contact>}</>;
  const others = group.members.filter((m) => !m.you && m.ref);
  const member = others.find((m) => m.ref === given.member);
  const go = () => {
    const { subject, reason, words } = given;
    const clean = cleanReport(words);
    const wrong = {
      ...(!subject && { subject: 'Choose what it is about.' }),
      ...(subject === 'MEMBER' && !member && { member: 'Choose who it is about.' }),
      ...(!reason && { reason: 'Choose what is wrong.' }),
      ...(clean === undefined ? { words: `Use at most ${LONGEST_REPORT} characters.` } : reason === 'OTHER' && !clean && { words: 'Say in a few words what is wrong.' }),
    };
    if (Object.keys(wrong).length) { setTold({ wrong }); return undefined; }
    return run(async () => {
      const answer = await changeGroup(person.account, 'report', { group: id, key: key.current, subject, reason, words: clean ?? '', ...(subject === 'MEMBER' && { member: member.ref }) }).catch(() => null);
      if (answer?.done) return { done: true };
      if (answer?.code === 'REPORT_LIMIT') return { limit: true };
      await refresh();
      if (answer?.code === 'NOT_FOUND') return { problem: <><Name>{member.name}</Name> has left the group. You can still send this as “{SUBJECTS.SAFETY}”.</> };
      if (answer?.code === 'UNAUTHENTICATED') return { problem: 'Your report was not sent, as you are signed out here.' };
      return { problem: 'Your report was not sent, as far as the app can tell. Please try again. It won’t be sent twice.' };
    });
  };
  const { wrong = {} } = told;
  return (
    <>
      {back}
      <p><strong><Name>{group.name}</Name></strong></p>
      {stale}
      <p className="note warn"><strong>Nobody reads this at once.</strong> It can take a day or more. If somebody is in danger now, don’t wait for us: call the emergency services, 999 in the UK. <Draft /></p>
      <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
        <Choice id="subject" label="What is it about?" options={Object.entries(SUBJECTS).filter(([of]) => of !== 'MEMBER' || others.length)} value={given.subject} onChange={set('subject')} wrong={wrong.subject} />
        {given.subject === 'MEMBER' && <Choice id="member" label="Who is it about?" options={others.map((m) => [m.ref, m.name])} value={member ? given.member : ''} onChange={set('member')} wrong={wrong.member} />}
        <Choice id="reason" label="What is wrong?" options={Object.entries(REASONS)} value={given.reason} onChange={set('reason')} wrong={wrong.reason} />
        <label htmlFor="words">What happened? (optional)</label>
        <textarea id="words" rows="4" dir="auto" onFocus={(event) => event.target.scrollIntoView({ block: 'nearest' })} value={given.words} onChange={(event) => set('words')(event.target.value)} aria-invalid={wrong.words ? true : undefined} aria-describedby={wrong.words ? 'words-wrong words-help' : 'words-help'} />
        {wrong.words && <p id="words-wrong" className="error" role="alert">{wrong.words}</p>}
        <p id="words-help" className="muted">The people who run the app see who sent it, your words, and the group’s name, what it is for and the name of whoever you report, as they are now. The group’s owners and members are not told. <Draft /></p>
        {told.problem && <Problem>{told.problem}</Problem>}
        {told.limit && <div role="alert"><Contact person={person}>You have sent as many reports as you can today. For anything else, write to</Contact></div>}
        <div className="row"><Button type="submit" className="primary" once>Send report</Button></div>
      </form>
    </>
  );
}
