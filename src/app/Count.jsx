import { useCallback, useEffect, useRef, useState } from 'react';
import art from '../../design/prototype/salawat-text.jpg';
import { readGroups } from './api.mjs';
import { Button, Problem, focusHeading, number } from './controls.jsx';
import { Name } from './Groups.jsx';
import { Held } from './Held.jsx';
import { MEANING } from './Home.jsx';
import { useFresh } from './useGroups.mjs';

const HOUR = 3_600_000;
const ago = (ms) => { const hours = Math.floor(ms / HOUR); return hours < 1 ? 'less than an hour ago' : hours === 1 ? '1 hour ago' : `${hours} hours ago`; };

/**
 * For which group to count: id, or null for the person alone. id is undefined while the chosen one isn't surely a group of theirs: then nothing can be
 * submitted, as it would go somewhere else than they chose. first: the group that is chosen when the screen opens, or nothing.
 */
function useChoice(person, totals, device, first) {
  const groups = useFresh(useCallback(() => readGroups(person.account), [person.account]), totals.read);
  const { refresh } = groups;
  const refused = device.view?.items.filter((i) => i.reason === 'GROUP_MEMBERSHIP_INVALID').length ?? 0;
  useEffect(() => { if (refused) refresh(); }, [refused, refresh]); // or the next one would be refused too
  const [chosen, choose] = useState(first || null);
  const data = groups.data?.filter((g) => !g.closed); // nothing new is counted into one of a kind that is switched off (#159)
  const group = data?.find((g) => g.id === chosen);
  const closed = Boolean(groups.data?.some((g) => g.id === chosen && g.closed));
  return { ...groups, data, closed, chosen, choose, group, id: chosen === null ? null : group?.id };
}

/**
 * Above the tap button, so it must be as tall before the groups are read as after, whatever comes of that: the button must not move under
 * a finger. What depends on the answer is told in GroupTrouble, below the button.
 */
function GroupChoice({ choice: { state, data, chosen, choose, id } }) {
  return (
    <div className="choice">
      <label htmlFor="group">Everything you count goes into</label>
      <select id="group" value={chosen ?? ''} onChange={(event) => choose(event.target.value || null)}>
        {id === undefined && <option value={chosen}>{!data && state === 'loading' ? 'Loading your groups…' : 'Choose'}</option>}
        <option value="">Personal only</option>
        {data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <p className="muted">Tapped and typed numbers both go to the one chosen here, and always to your own total.</p>
    </div>
  );
}

function GroupTrouble({ choice: { state, data, closed, readAgain, chosen, id } }) {
  if (id === undefined && data) return <Problem>{closed ? 'The group you chose isn’t taking counts just now.' : 'You’re not in the group you chose any more.'} Please choose again.</Problem>;
  if (data || state !== 'failed') return null;
  if (chosen === null) return <p className="muted">Your groups can’t be loaded just now, so what you submit is for your own total only.</p>;
  return <><Problem>Your groups can’t be loaded, so nothing can be submitted for this one yet. Your count is kept.</Problem><Button onClick={() => { focusHeading(); readAgain(); }}>Load them again</Button></>;
}

export function Count({ person, totals, device, id }) {
  const choice = useChoice(person, totals, device, id);
  const { view, notSaved, act, look, sync } = device;
  const open = view?.notSubmitted ?? 0;
  const pending = view ? view.waiting + view.checking : 0;
  const { today, days } = totals.totals ?? {};
  const submit = async () => { if (await act((c) => c.submit(choice.id))) sync(); };
  const to = <To group={choice.group} />;
  return (
    <>
      <section className="card one">
        <GroupChoice choice={choice} />
        <div className="counter"><Button className="primary tap" onClick={() => act((c) => c.tap())}>Tap to count one</Button></div>
        <GroupTrouble choice={choice} />
        {notSaved && <div className="note bad" role="alert"><strong>Not saved. This device couldn’t keep your count.</strong><div className="row"><Button onClick={() => { focusHeading(); look(); }}>Try again</Button></div></div>}
        <img className="art small" src={art} width="760" height="552" alt={`The Salawat in Arabic. Meaning: ${MEANING}`} />
        <p className="tally"><span className="muted">Not submitted</span> {view && <span className="big">{number(open)}</span>}</p>
        <Button className="primary wide" off={!open || choice.id === undefined} once onClick={submit}>{open ? <span>Submit {number(open)}{to}</span> : 'Submit'}</Button>
        {view?.oldest != null && <p className={view.remind ? 'note warn' : 'muted'}>Counted {ago(view.oldest)}.{view.remind && ' Submit it soon: a count held too long can’t be accepted.'}</p>}
        <p className="muted">Kept on this device until you submit it. Clearing this browser’s data loses it.</p>
        <Button off={!open} onClick={() => act((c) => c.takeOff())}>Remove one</Button>
        <hr />
        <TypedNumber device={device} most={person.settings.MAX_UNITS_PER_OP} choice={choice} />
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
      <Held device={device} today={today} consented={person.consented} />
      <p className="muted">Counts are your own and self-reported.</p>
    </>
  );
}

/** On a button, the group that pressing it counts for. Nothing is added for the person's own total. */
const To = ({ group }) => (group ? <> to <Name>{group.name}</Name></> : null);

export function TypedNumber({ device: { newForm, act, sync }, most, choice }) {
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState(false);
  // One form of the counter for each number typed: pressing again sends the same form, which adds nothing. Only typing ends it.
  // Storing must not: the field is drawn empty a moment later, and a press in between would send its number as a new one.
  const form = useRef(null);
  const add = async () => {
    const { id } = choice;
    if (form.current?.id !== id) form.current = { id, form: newForm() }; // for another group it is another count
    const mine = form.current;
    try {
      if (!(await act(() => mine.form.add(value, id)))) return; // not saved: the number stays, to try again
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
    <>
      <h2>Or type a number</h2>
      <p className="muted">For Salawat you recited away from the app.</p>
      <form noValidate onSubmit={(event) => { event.preventDefault(); add(); }}>
        <label htmlFor="units">How many?</label>
        <input id="units" type="text" inputMode="numeric" autoComplete="off" value={value} onChange={(event) => { form.current = null; setValue(event.target.value); }}
          onKeyDown={(event) => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); }} aria-invalid={wrong || undefined} aria-describedby={wrong ? 'units-wrong' : undefined} />
        {wrong && <p id="units-wrong" className="error" role="alert">Enter a whole number from 1 to {number(most)}.</p>}
        {(choice.group || choice.data?.length > 0) && <p className="muted">Goes to: {choice.group ? <Name>{choice.group.name}</Name> : choice.id === null ? 'Personal only' : 'choose above'}</p>}
        <div className="row"><Button type="submit" className="primary" off={choice.id === undefined} once><span>Submit this number<To group={choice.group} /></span></Button></div>
      </form>
    </>
  );
}
