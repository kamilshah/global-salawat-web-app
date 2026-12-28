import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, focusHeading, number } from './controls.jsx';
import { dayName } from './days.mjs';

const REFUSED = {
  LIMIT_EXCEEDED: 'Less than that is left of it.',
  MONTH_CLOSED: 'That month can no longer be changed.',
  NOT_FOUND: 'That entry can’t be found.',
};
const NOT_STARTED = {
  offline: 'You need to be online to correct an entry. Nothing was changed.',
  notStored: 'This device couldn’t keep the correction, so it wasn’t sent. Nothing was changed.',
  locked: 'Another correction of this entry is still being checked, so this one wasn’t started.',
};

/** Asks how many to take off an entry, then asks to confirm it. most: the most that one correction may take off. */
export function Correct({ entry, date, saved, most, start, onClose }) {
  const limit = Math.min(entry.units, most);
  const dialog = useRef(null);
  const heading = useRef(null);
  const field = useRef(null);
  const [value, setValue] = useState('');
  const [units, setUnits] = useState(null); // the number to confirm
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); field.current.focus(); }, []);
  useEffect(() => { if (units) heading.current.focus(); }, [units]);

  const next = (event) => {
    event.preventDefault();
    const typed = /^\d+$/.test(value.trim()) ? Number(value) : 0;
    const right = typed >= 1 && typed <= limit;
    setError(right ? '' : `Enter a whole number from 1 to ${number(limit)}.`);
    if (right) setUnits(typed);
  };
  const yes = async () => {
    const outcome = await start({ id: entry.id, date }, units, () => { dialog.current.close(); focusHeading(); });
    // A second press finds the first one stored, so it is 'locked'; by then this question is closed.
    if (Object.hasOwn(NOT_STARTED, outcome)) setError(NOT_STARTED[outcome]);
  };
  // The browser gives the focus back to the button that opened this, unless that has gone meanwhile.
  const closed = () => { if (document.activeElement === document.body) focusHeading(); onClose(); };
  return (
    <dialog ref={dialog} aria-labelledby="correct" onClose={closed}>
      <h2 id="correct" ref={heading} tabIndex={-1}>{units ? `Take ${number(units)} off this entry?` : 'Correct this entry'}</h2>
      <p>Entry of {number(entry.units)} for {dayName(date)}, {saved}.</p>
      {units ? (
        <>
          <p>{number(entry.units - units)} will be left, and your totals go down by {number(units)}.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row"><Button key="yes" className="primary" once onClick={yes}>Take {number(units)} off</Button><Button key="no" onClick={() => dialog.current.close()}>Cancel</Button></div>
        </>
      ) : (
        <form noValidate onSubmit={next}>
          <label htmlFor="off">How many to take off?</label>
          <input id="off" ref={field} type="text" inputMode="numeric" autoComplete="off" value={value} onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); }} aria-invalid={error ? true : undefined} aria-describedby={error ? 'off-wrong' : undefined} />
          {error && <p id="off-wrong" className="error" role="alert">{error}</p>}
          <div className="row"><Button key="next" type="submit" className="primary">Continue</Button><Button onClick={() => dialog.current.close()}>Cancel</Button></div>
        </form>
      )}
    </dialog>
  );
}

/** A correction without an answer. where: the words for its entry, if the screen doesn't show that. */
export function Unanswered({ item, where = '', note = '', corrections: { trying, signIn, retry } }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const mine = box.current;
    return () => { if (mine.contains(document.activeElement)) focusHeading(); }; // its button goes with it
  }, []);
  return (
    <div className="note warn" ref={box}>
      <p><strong>{number(item.units)} being taken off{where}.</strong> {note} It’s being checked. Until that’s done, this entry can’t be corrected again. {signIn ? 'Sign in again to finish it.' : 'The app tries again when you come back to it or are back online.'}</p>
      <div className="row"><Button off={trying} onClick={retry}>Check again</Button></div>
    </div>
  );
}

/** What became of corrections, until the person leaves the screen. */
export function Answers({ corrections: { answers, notSaved, retry, clear } }) {
  useEffect(() => clear, [clear]);
  return (
    <>
      <div role="status">
        {answers.map(({ item, outcome, code }) => {
          const of = `off an entry of ${dayName(item.date)}.`;
          return outcome === 'saved' ? <p key={item.opId} className="note">{number(item.units)} taken {of}</p>
            : <p key={item.opId} className="note bad"><strong>{number(item.units)} not taken {of}</strong> {REFUSED[code] ?? 'The correction couldn’t be saved.'}</p>;
        })}
      </div>
      {notSaved && <div className="note bad" role="alert">This device can’t show whether a correction is still being checked.<div className="row"><Button onClick={() => { focusHeading(); retry(); }}>Try again</Button></div></div>}
    </>
  );
}
