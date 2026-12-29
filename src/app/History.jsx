import { useEffect, useState } from 'react';
import { readEntries } from './api.mjs';
import { Answers, Correct, Unanswered } from './Correct.jsx';
import { Button, focusHeading, number } from './controls.jsx';
import { Name } from './Groups.jsx';
import { dateIn, dayName, monthName, timeIn } from './days.mjs';

const month = (date) => date.slice(0, 7);

function Failed({ what, readAfresh }) {
  return <section className="card"><p role="alert">{what} can’t be loaded. Nothing has been lost.</p><Button onClick={() => { focusHeading(); readAfresh(); }}>Try again</Button></section>;
}

export function History({ person, totals: { state, totals, readAfresh }, corrections }) {
  return (
    <>
      <Answers corrections={corrections} />
      {corrections.items?.map((item) => (
        <Unanswered key={item.opId} item={item} corrections={corrections} where={` an entry of ${dayName(item.date)}`}
          note={totals && month(item.date) !== month(totals.today) ? 'This month’s list can’t show it.' : ''} />
      ))}
      {state === 'loading' && <p aria-busy="true">Loading your history…</p>}
      {state === 'failed' && <Failed what="Your history" readAfresh={readAfresh} />}
      {state === 'ready' && (
        <>
          <section className="card"><h2>Your lifetime total</h2><p className="big">{number(totals.lifetime)}</p></section>
          <section className="card">
            <h2>{monthName(totals.today)}</h2>
            <p className="muted">Days are in {person.zone}. Only the days of this month are shown.</p>
            {totals.days.length ? (
              <ul className="list">
                {[...totals.days].reverse().map(({ date, units }) => <li key={date}><a className="item" href={`#day/${date}`}><span>{dayName(date)}{date === totals.today && ' (today)'}</span> <strong>{number(units)}</strong></a></li>)}
              </ul>
            ) : <p>No saved counts this month yet.</p>}
          </section>
        </>
      )}
    </>
  );
}

/** The entries of a day are read again each time the totals are: when the app is looked at again, and after a correction. */
export function Day({ date, person, totals: { state, totals, readAfresh }, corrections }) {
  const [read, setRead] = useState({ state: 'loading' });
  const [correcting, setCorrecting] = useState(null);
  const held = totals && month(date) === month(totals.today);
  useEffect(() => {
    if (!held) { setRead({ state: 'loading' }); return undefined; }
    let wanted = true;
    readEntries(person.account, date).then((entries) => ({ state: 'ready', entries }), () => ({ state: 'failed' })).then((next) => { if (wanted) setRead(next); });
    return () => { wanted = false; };
  }, [person.account, date, held, totals]);
  const time = timeIn(person.zone);
  const saved = ({ acceptedAt }) => { const day = dateIn(person.zone)(acceptedAt); return `saved at ${time(acceptedAt)}${day === date ? '' : ` on ${dayName(day)}`}`; };
  const now = state !== 'ready' ? state : held ? read.state : 'elsewhere';
  return (
    <>
      <p><a className="back" href="#history">Back to History</a></p>
      <Answers corrections={corrections} />
      {now === 'elsewhere' && <p>Only the days of this month can be shown.</p>}
      {now === 'loading' && <p aria-busy="true">Loading this day…</p>}
      {now === 'failed' && <Failed what="This day" readAfresh={readAfresh} />}
      {now === 'ready' && !read.entries.length && <p>No saved counts on this day.</p>}
      {now === 'ready' && (
        <ul className="list">
          {read.entries.map((entry) => {
            const item = corrections.items?.find((i) => i.submissionId === entry.id);
            return (
              <li key={entry.id} className="card">
                <div className="entry">
                  <p><strong className="units">{number(entry.units)}</strong> <span className="muted">{saved(entry)}{entry.late && ', counted on this day because its own month had closed'}{entry.group && <><br />For {entry.group.name === null ? 'a group you’ve left' : <Name>{entry.group.name}</Name>}</>}</span></p>
                  {!item && (entry.units ? <Button aria-label={`Correct the entry of ${number(entry.units)} ${saved(entry)}`} onClick={() => setCorrecting(entry)}>Correct</Button> : <span className="muted">Nothing left to correct</span>)}
                </div>
                {item && <Unanswered item={item} corrections={corrections} />}
              </li>
            );
          })}
        </ul>
      )}
      {correcting && <Correct entry={correcting} date={date} saved={saved(correcting)} most={person.settings.MAX_UNITS_PER_OP} start={corrections.start} onClose={() => setCorrecting(null)} />}
    </>
  );
}
