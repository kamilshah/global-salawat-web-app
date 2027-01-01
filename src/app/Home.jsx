import art from '../../design/prototype/salawat.jpg';
import { Button, focusHeading, number } from './controls.jsx';
import { dayName } from './days.mjs';
import { OtherAccounts } from './OtherAccounts.jsx';
import { PublicTotal } from './PublicTotal.jsx';

export const MEANING = 'O Allah, send prayers and peace upon our Master Muhammad, and upon his Family and his Companions';

export function Home({ person, totals, device: { view } }) {
  const unsaved = view ? view.waiting + view.checking + view.needsAttention : 0;
  return (
    <>
      <img className="art" src={art} width="800" height="828" alt={`The green dome and a minaret, with the Salawat in Arabic. Meaning: ${MEANING}`} />
      <a className="button primary under-art" href="#count">Count Salawat</a>
      <a className="button under-art" href="#khatam">My Khatam</a>
      {view?.notSubmitted > 0 && <p className="note"><strong>{number(view.notSubmitted)} not submitted.</strong> <a href="#count">Review and submit</a></p>}
      {unsaved > 0 && <p className="note"><strong>{number(unsaved)} submitted, not saved.</strong> <a href="#count">See why</a></p>}
      <OtherAccounts account={person.account} />
      <Totals zone={person.zone} {...totals} />
      <PublicTotal />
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
        <Button onClick={() => { focusHeading(); readAfresh(); }}>Try again</Button>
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
