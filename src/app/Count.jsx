import { useRef, useState } from 'react';
import art from '../../design/prototype/salawat-text.jpg';
import { Button, focusHeading, number } from './controls.jsx';
import { Held } from './Held.jsx';
import { MEANING } from './Home.jsx';

const HOUR = 3_600_000;
const ago = (ms) => { const hours = Math.floor(ms / HOUR); return hours < 1 ? 'less than an hour ago' : hours === 1 ? '1 hour ago' : `${hours} hours ago`; };

export function Count({ person, totals, device }) {
  const { view, notSaved, act, look, sync } = device;
  const open = view?.notSubmitted ?? 0;
  const pending = view ? view.waiting + view.checking : 0;
  const { today, days } = totals.totals ?? {};
  const submit = async () => { if (await act((c) => c.submit())) sync(); };
  return (
    <>
      <div className="counter"><Button className="primary tap" onClick={() => act((c) => c.tap())}>Tap to count one</Button></div>
      {notSaved && <div className="note bad" role="alert"><strong>Not saved. This device couldn’t keep your count.</strong><div className="row"><Button onClick={() => { focusHeading(); look(); }}>Try again</Button></div></div>}
      <img className="art small" src={art} width="760" height="552" alt={`The Salawat in Arabic. Meaning: ${MEANING}`} />
      <section className="card">
        <p className="tally"><span className="muted">Not submitted</span> {view && <span className="big">{number(open)}</span>}</p>
        <Button className="primary wide" off={!open} once onClick={submit}>{open ? `Submit ${number(open)}` : 'Submit'}</Button>
        {view?.oldest != null && <p className={view.remind ? 'note warn' : 'muted'}>Counted {ago(view.oldest)}.{view.remind && ' Submit it soon: a count held too long can’t be accepted.'}</p>}
        <p className="muted">Kept on this device until you submit it. Clearing this browser’s data loses it.</p>
        <Button off={!open} onClick={() => act((c) => c.takeOff())}>Remove one</Button>
      </section>
      <div className="pair">
        <section className="card">
          <p className="muted">Saved today</p>
          {totals.state === 'ready' ? <p className="big">{number(days.find((d) => d.date === today)?.units ?? 0)}</p> : <p>{totals.state === 'failed' ? 'Can’t be loaded.' : 'Loading…'}</p>}
        </section>
        <section className="card">
          <p className="muted">Submitted, not saved</p>
          {view && <p className="big">{number(pending)}</p>}
        </section>
      </div>
      <Held device={device} today={today} />
      <TypedNumber device={device} most={person.settings.MAX_UNITS_PER_OP} />
      <p className="muted">Counts are your own and self-reported.</p>
    </>
  );
}

function TypedNumber({ device: { newForm, act, sync }, most }) {
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState(false);
  // One form of the counter for each number typed: pressing again sends the same form, which adds nothing. Only typing ends it.
  // Storing must not: the field is drawn empty a moment later, and a press in between would send its number as a new one.
  const form = useRef(null);
  const add = async () => {
    form.current ??= newForm();
    const mine = form.current;
    try {
      if (!(await act(() => mine.add(value)))) return; // not saved: the number stays, to try again
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      setWrong(true);
      return;
    }
    sync();
    if (form.current !== mine) return; // a number typed meanwhile stays
    setWrong(false);
    setValue('');
  };
  return (
    <section className="card">
      <h2>Submit a number</h2>
      <p className="muted">For Salawat you recited away from the app.</p>
      <form noValidate onSubmit={(event) => { event.preventDefault(); add(); }}>
        <label htmlFor="units">How many?</label>
        <input id="units" type="text" inputMode="numeric" autoComplete="off" value={value} onChange={(event) => { form.current = null; setValue(event.target.value); }}
          onKeyDown={(event) => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); }} aria-invalid={wrong || undefined} aria-describedby={wrong ? 'units-wrong' : undefined} />
        {wrong && <p id="units-wrong" className="error" role="alert">Enter a whole number from 1 to {number(most)}.</p>}
        <div className="row"><Button type="submit" className="primary" once>Submit this number</Button></div>
      </form>
    </section>
  );
}
