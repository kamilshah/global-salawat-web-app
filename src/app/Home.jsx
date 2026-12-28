import art from '../../design/prototype/salawat.jpg';
import { dayName } from './days.mjs';

const MEANING = 'O Allah, send prayers and peace upon our Master Muhammad, and upon his Family and his Companions';
const number = (n) => n.toLocaleString('en-GB');

export function Home({ person, totals }) {
  return (
    <>
      <img className="art" src={art} width="800" height="828" alt={`The green dome and a minaret, with the Salawat in Arabic. Meaning: ${MEANING}`} />
      <a className="button primary under-art" href="#count">Count Salawat</a>
      <Totals zone={person.zone} {...totals} />
    </>
  );
}

function Totals({ zone, state, totals, readAfresh }) {
  if (state === 'loading') return <section className="card" aria-busy="true"><h2>Your totals</h2><p>Loading your totals…</p></section>;
  if (state === 'failed') {
    return (
      <section className="card">
        <h2>Your totals</h2>
        <p role="alert">Your totals can’t be loaded. Nothing has been lost.</p>
        <button type="button" onClick={readAfresh}>Try again</button>
      </section>
    );
  }
  const { today, lifetime, days } = totals;
  const units = days.find((d) => d.date === today)?.units ?? 0;
  if (!lifetime && !days.length) {
    return <section className="card"><h2>Today</h2><p className="big">0</p><p>You haven’t counted yet. Your totals appear here after your first saved count.</p></section>;
  }
  return (
    <>
      <section className="card"><h2>Today</h2><p className="big">{number(units)}</p><p className="muted">Saved, {dayName(today)} ({zone})</p></section>
      <section className="card"><h2>Your lifetime total</h2><p className="big">{number(lifetime)}</p><p className="muted">Only you can see this.</p></section>
    </>
  );
}
