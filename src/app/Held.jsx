import { useRef, useState } from 'react';
import { Ask, Button, number } from './controls.jsx';
import { dayName } from './days.mjs';

const WHY = {
  offline: 'Offline. It’s kept on this device and sent when you’re back online.',
  signIn: 'Sign in again to send it. It’s kept on this device.',
  locked: 'Open the page again to send it. It’s kept on this device.',
  later: 'It couldn’t be sent just now. It’s kept on this device, and the app keeps trying.',
};

/** The server refused it for that, so trying again can't help until then (#165). */
const UNAGREED = 'Not counted yet. It’s kept on this device. Agree at the top of this page to send it.';

/** What each state of src/client/counter.mjs means for the person. month: this month, as the server gave it, or undefined. */
function words({ state, reason, units, localDate, groupId }, month) {
  const from = `${number(units)} from ${dayName(localDate)}`;
  const alone = groupId ? ' It was for a group. Added to today, it counts for you alone.' : '';
  if (state === 'waiting') return [`${number(units)}${groupId ? ' for a group' : ''} waiting to be saved.`, ''];
  if (state === 'checking') return [`${number(units)} being checked.`, 'It may already be counted, so please don’t enter it again.'];
  if (state === 'expired') return [`${from} not counted.`, `It waited too long to be sent.${alone}`];
  if (state === 'unknown' && localDate.slice(0, 7) === month) return [`${from} may already be counted.`, 'Look in History before you enter it again.'];
  if (state === 'unknown') return [`${from} may already be counted.`, `${month ? 'This month’s list can’t show it. ' : ''}Please don’t enter it again unless you are sure it is missing.`];
  if (reason === 'GROUP_MEMBERSHIP_INVALID') return [`${from} not counted.`, 'You’re not in that group any more, or it isn’t taking counts.'];
  if (reason === 'GROUP_DAILY_LIMIT') return [`${from} not counted.`, 'It would go over the daily limit of 10,000 for that public group.'];
  if (reason === 'OP_INVALID_TIME') return [`${from} not counted.`, `Check the date and time of your device.${alone}`];
  return [`${from} not counted.`, 'It couldn’t be saved and won’t be tried again.'];
}

/** Everything submitted that is not saved yet, or was not counted. today: the date the server gave, if known. consented: false if the person is asked to agree first. */
export function Held({ device, today, consented }) {
  const { view, sending, stopped, act, sync } = device;
  const [removing, setRemoving] = useState(null);
  const heading = useRef(null);
  const items = view?.items.filter((i) => i.state !== 'open') ?? [];
  const status = !view ? '' : items.some((i) => i.state === 'waiting' || i.state === 'checking') ? (sending ? 'Sending…' : (stopped === 'later' && consented === false ? UNAGREED : WHY[stopped]) ?? 'Waiting to send.') : items.length ? 'Some counts need your attention.' : 'Everything submitted is saved.';
  // The buttons of an item go with it, so the focus goes to the heading.
  const done = async (work) => { setRemoving(null); if (await act(work)) { heading.current.focus(); sync(); } };
  return (
    <section className="card">
      <h2 ref={heading} tabIndex={-1}>On this device</h2>
      <p role="status">{status}</p>
      <ul className="list">
        {items.map((item) => {
          const [what, why] = words(item, today?.slice(0, 7));
          return (
            <li key={item.opId} className={item.canRemove ? 'note bad' : 'note warn'}>
              <p><strong>{what}</strong> {why}</p>
              {item.canRemove && (
                <div className="row">
                  {item.canAddAgain && <Button once onClick={() => done((c) => c.addAgain(item.opId))}>Add {number(item.units)} to {item.reason?.startsWith('GROUP_') ? 'my own total' : 'today'}</Button>}
                  <Button once onClick={() => setRemoving(item)}>Remove {number(item.units)}</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {removing && (
        <Ask title={`Remove ${number(removing.units)} from this device?`} yes="Remove" no="Keep it" onYes={() => done((c) => c.remove(removing.opId))} onNo={() => setRemoving(null)}>
          <p>{removing.state === 'unknown' ? 'If it was counted, it stays in your totals. If it wasn’t, it’s gone.' : 'It isn’t in your totals, and it can’t be brought back.'}</p>
        </Ask>
      )}
    </section>
  );
}
