// Count, for somebody without an account (#202): as Count.jsx, with what this phone keeps in place of the server's totals, and undo.
import { useRef, useState } from 'react';
import art from '../../design/prototype/salawat-text.jpg';
import { Ask, Button, number } from './controls.jsx';
import { TypedNumber } from './Count.jsx';
import { dayName } from './days.mjs';
import { MEANING } from './Home.jsx';

const ALONE = { id: null };
const WHY = {
  offline: 'Offline. It’s kept on this phone and sent when you’re back online.',
  locked: 'Open the page again to send it. It’s kept on this phone.',
  full: 'The limit for today is reached for everybody together. It’s kept on this phone, and the app keeps trying.',
  later: 'It couldn’t be sent just now. It’s kept on this phone, and the app keeps trying.',
};

export function PhoneCount({ device, most }) {
  const { view, act, sync } = device;
  const open = view.notSubmitted;
  const submit = async () => { if (await act((c) => c.submit())) sync(); };
  return (
    <>
      <section className="card one">
        <div className="counter"><Button className="primary tap" onClick={() => act((c) => c.tap())}>Tap to count one</Button></div>
        <img className="art small" src={art} width="760" height="552" alt={`The Salawat in Arabic. Meaning: ${MEANING}`} />
        <p className="tally"><span className="muted">Not submitted</span> <span className="big">{number(open)}</span></p>
        <Button className="primary wide" off={!open} once onClick={submit}>{open ? `Submit ${number(open)}` : 'Submit'}</Button>
        <p className="muted">Kept on this phone until you submit it. Clearing this browser’s data loses it.</p>
        <Button off={!open} onClick={() => act((c) => c.takeOff())}>Remove one</Button>
        <hr />
        <TypedNumber device={device} most={most} choice={ALONE} />
      </section>
      <div className="pair">
        <section className="card"><p className="muted">Saved today</p><p className="big">{number(view.today)}</p></section>
        <section className="card"><p className="muted">Submitted, not saved</p><p className="big">{number(view.waiting + view.checking)}</p></section>
      </div>
      <Waiting device={device} />
      <Undo device={device} />
      <p className="muted">Counts are your own and self-reported.</p>
    </>
  );
}

/** What each state of src/client/tally.mjs means for the person. */
function words({ state, units, date }) {
  if (state === 'waiting') return [`${number(units)} waiting to be saved.`, ''];
  if (state === 'checking') return [`${number(units)} being checked.`, 'It may already be counted, so please don’t enter it again.'];
  if (state === 'unknown') return [`${number(units)} from ${dayName(date)} may already be counted.`, 'No answer came in time, so nobody can tell. You can add it to your own total. It isn’t sent again, so the shared total can’t get it twice.'];
  return [`${number(units)} from ${dayName(date)} not counted.`, 'It couldn’t be saved and won’t be tried again.'];
}

function Waiting({ device: { view, sending, stopped, act } }) {
  const [removing, setRemoving] = useState(null);
  const heading = useRef(null);
  const items = view.items.filter((i) => i.state !== 'open');
  const status = items.some((i) => ['waiting', 'checking'].includes(i.state)) ? (sending ? 'Sending…' : WHY[stopped] ?? 'Waiting to send.') : items.length ? 'Some counts need your attention.' : 'Everything submitted is saved.';
  // The buttons of an item go with it, so the focus goes to the heading.
  const done = async (work) => { setRemoving(null); if (await act(work)) heading.current?.focus(); };
  return (
    <section className="card">
      <h2 ref={heading} tabIndex={-1}>On this phone</h2>
      <p role="status">{status}</p>
      <ul className="list">
        {items.map((item) => {
          const [what, why] = words(item);
          const ended = ['refused', 'unknown'].includes(item.state);
          return (
            <li key={item.code} className={ended ? 'note bad' : 'note warn'}>
              <p><strong>{what}</strong> {why}</p>
              {ended && (
                <div className="row">
                  {item.state === 'unknown' && <Button once onClick={() => done((c) => c.keep(item.code))}>Add {number(item.units)} to my total only</Button>}
                  <Button once onClick={() => setRemoving(item)}>Remove {number(item.units)}</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {removing && (
        <Ask title={`Remove ${number(removing.units)} from this phone?`} yes="Remove" no="Keep it" onYes={() => done((c) => c.remove(removing.code))} onNo={() => setRemoving(null)}>
          <p>{removing.state === 'unknown' ? 'It isn’t in your own total. If it was counted, it stays in the shared total.' : 'It isn’t in any total, and it can’t be brought back.'}</p>
        </Ask>
      )}
    </section>
  );
}

const TOLD = {
  undone: (n) => `${n} taken back.`,
  later: (n) => `${n} couldn’t be taken back just now. Nothing has changed. Please try again.`,
  unheard: (n) => `No answer came, so the app can’t tell yet whether ${n} was taken back. Please try again.`,
  ended: (n) => `${n} can no longer be undone. It stays in your total and in the shared total.`,
  unsure: (n) => `${n} can no longer be undone, and the app can’t tell whether it was taken back before. It stays in your total on this phone.`,
  gone: (n) => `${n} isn’t here any more. It may have been taken back in another tab.`,
  failed: () => 'This phone couldn’t save that. Please look at the list again.',
};

/** What can still be taken back: for about a day, the whole number, once. */
export function Undo({ device: { view, act } }) {
  const [asking, setAsking] = useState(null);
  const [told, setTold] = useState('');
  const busy = useRef(false);
  const [under, setUnder] = useState(null); // the number that is being taken back
  const heading = useRef(null);
  const undo = async ({ code, units }) => {
    setAsking(null);
    if (busy.current) return;
    busy.current = true;
    setTold('');
    setUnder(number(units));
    let outcome = 'failed';
    await act(async (c) => { const done = await c.undo(code); outcome = done.outcome; return done.view; });
    busy.current = false;
    setUnder(null);
    setTold(TOLD[outcome](number(units)));
    heading.current?.focus();
  };
  if (!view.saved.length && !told && !under) return null;
  return (
    <section className="card">
      <h2 ref={heading} tabIndex={-1}>Undo a number</h2>
      <p className="muted">For about a day after it was saved.</p>
      <div role="status">{under && <p className="muted">Taking back {under}…</p>}{told && <p className="note">{told}</p>}</div>
      <ul className="list">
        {view.saved.map((s) => (
          <li key={s.code} className="entry">
            <span><strong className="units">{number(s.units)}</strong> {s.date === view.date ? 'today' : dayName(s.date)}{s.unheard && ', not sure if taken back'}</span>
            <Button off={under !== null} once onClick={() => setAsking(s)}>Undo {number(s.units)}</Button>
          </li>
        ))}
      </ul>
      {asking && (
        <Ask title={`Undo ${number(asking.units)}?`} yes="Undo it" no="Keep it" onYes={() => undo(asking)} onNo={() => setAsking(null)}>
          <p>It is taken off your numbers on this phone and out of the shared total.</p>
        </Ask>
      )}
    </section>
  );
}
