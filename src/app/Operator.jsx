// The operator's page (#165 part 6): the reports that wait, after a second code. Nothing in the app leads here.
import { useCallback, useState } from 'react';
import { REASONS, cleanReport } from '../groups/report.mjs';
import { About } from './About.jsx';
import { Act, Measures } from './Act.jsx';
import { operate, readReports } from './api.mjs';
import { Button, Problem, focusHeading } from './controls.jsx';
import { dayName } from './days.mjs';
import { Name, useAsk } from './Groups.jsx';
import { useFresh } from './useGroups.mjs';

const AGAIN = 'The app couldn’t be reached. Please try again.';
const SUBJECTS = { GROUP: 'The group’s name or words', MEMBER: 'Somebody in the group', SAFETY: 'A safety concern' };
const GONE = <span className="muted">deleted</span>;

export function Operator({ person, totals }) {
  const [done, setDone] = useState(false);
  const { state, data, refresh, readAgain } = useFresh(useCallback(() => readReports(person.account), [person.account]), totals.read);
  if (state === 'loading') return <p>Loading…</p>;
  if (!data) return <><p role="alert">This can’t be loaded just now.</p><Button onClick={() => { focusHeading(); readAgain(); }}>Try again</Button></>;
  if (data.code === 'NOT_FOUND') return <><p>There is nothing here for this account. Its reference is:</p><p className="link">{person.account}</p></>;
  if (data.code) return <Code person={person} refresh={refresh} />;
  const waiting = data.reports.filter((r) => !r.dealt_day);
  const dealt = data.reports.filter((r) => r.dealt_day);
  return (
    <>
      {state === 'failed' && <Problem>The reports couldn’t be read again, so they may be out of date.</Problem>}
      <p role="status"><strong>{waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'report waits' : 'reports wait'}` : 'No report waits'}</strong></p>
      <div role="status">{done && <p className="note">Done.</p>}</div>
      {waiting.map((r) => <Report key={r.report} report={r} person={person} refresh={refresh} onDone={setDone} />)}
      <Measures measures={data.measures} person={person} refresh={refresh} />
      {dealt.length > 0 && <h2>Dealt with</h2>}
      {dealt.map((r) => <Report key={r.report} report={r} />)}
    </>
  );
}

function Code({ person, refresh }) {
  const [code, setCode] = useState('');
  const [told, run] = useAsk();
  const go = () => run(async () => {
    const answer = await operate(person.account, 'enter', { code }).catch(() => null);
    setCode('');
    if (answer?.code === 'OPERATOR_CODE') return { problem: 'That isn’t the code.' };
    if (answer?.code === 'OPERATOR_LOCKED') return { problem: 'Too many wrong codes. Wait for the next hour.' };
    if (!answer?.done) return { problem: AGAIN };
    await refresh();
    return { done: true };
  });
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
      <label htmlFor="code">Operator code</label>
      <input id="code" type="password" autoComplete="off" value={code} onChange={(event) => setCode(event.target.value)} aria-describedby="code-help" />
      <p id="code-help" className="muted">It is asked at each visit. A visit ends after 30 minutes.</p>
      {told.problem && <Problem>{told.problem}</Problem>}
      <div className="row"><Button type="submit" className="primary" once>Open</Button></div>
    </form>
  );
}

/** person: only for a report that waits. */
function Report({ report: r, person, refresh, onDone }) {
  return (
    <section className="card">
      <h2>{REASONS[r.reason] ?? r.reason}</h2>
      <p className="muted">{dayName(r.day)} · {SUBJECTS[r.subject]}</p>
      <p>Sent by {r.reporter ? <Name>{r.reporter}</Name> : GONE}</p>
      {r.subject === 'MEMBER' && <p>About {r.then.name ? <Name>{r.then.name}</Name> : GONE}{r.then.name && !r.member && ', who has left the group'}</p>}
      {r.words ? <About words={r.words} /> : <p className="muted">No words, or the words have gone.</p>}
      {r.then.group && <><p><strong>The group when it was reported</strong><br /><Name>{r.then.group}</Name></p><About words={r.then.about} /></>}
      {r.now ? (
        <>
          <p><strong>The group now</strong><br /><Name>{r.now.name}</Name></p>
          <About words={r.now.about} />
          <ul className="list">{r.now.members.map((m) => <li key={m.member} className="entry"><span><Name>{m.name}</Name>{m.owner && <> <span className="tag">owner</span></>}{m.member === r.member && <> <span className="tag">reported</span></>}</span></li>)}</ul>
        </>
      ) : <p>The group has been deleted.</p>}
      {r.dealt_day ? <><p><strong>Dealt with on {dayName(r.dealt_day)}</strong></p><About words={r.dealt_why} /></> : (
        <>
          {(r.now || r.then.name) && <Act report={r} person={person} refresh={refresh} onDone={onDone} />}
          <Deal id={r.report} person={person} refresh={refresh} />
        </>
      )}
    </section>
  );
}

function Deal({ id, person, refresh }) {
  const [why, setWhy] = useState('');
  const [told, run, setTold] = useAsk();
  const go = () => {
    const words = cleanReport(why);
    if (!words) { setTold({ wrong: words === null ? 'Say what you did, or why nothing is needed.' : 'Use at most 500 characters.' }); return undefined; }
    return run(async () => {
      const answer = await operate(person.account, 'deal', { report: id, why: words }).catch(() => null);
      if (!answer) return { problem: AGAIN };
      await refresh(); // the visit can have ended, or another operator have dealt with it
      return answer.done ? { done: true } : {};
    });
  };
  const field = `why-${id}`;
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); go(); }}>
      <label htmlFor={field}>What was done, and why</label>
      <textarea id={field} rows="3" dir="auto" value={why} onChange={(event) => setWhy(event.target.value)} aria-invalid={told.wrong ? true : undefined} aria-describedby={told.wrong ? `${field}-wrong ${field}-help` : `${field}-help`} />
      {told.wrong && <p id={`${field}-wrong`} className="error" role="alert">{told.wrong}</p>}
      <p id={`${field}-help`} className="muted">Kept for 90 days with the report. Don’t write anybody’s name.</p>
      {told.problem && <Problem>{told.problem}</Problem>}
      <div className="row"><Button type="submit" once>Mark as dealt with</Button></div>
    </form>
  );
}
