// What a group is for, in its owners' words (#145, GR-7): shown as text, and the field for writing it.
import { useRef, useState } from 'react';
import { ABOUT_WRONG, cleanAbout } from '../groups/about.mjs';
import { changeGroup } from './api.mjs';
import { Button, Problem } from './controls.jsx';
import { AGREE_ABOVE, useAsk } from './Groups.jsx';
import { MADE_UP } from './Name.jsx';

/** Its lines as typed, in the writing direction of the words themselves. */
export const About = ({ words }) => (words ? <p className="about" dir="auto">{words}</p> : null);

/** open: the group is public. */
export function AboutField({ value, onChange, wrong, open }) {
  return (
    <>
      <label htmlFor="about">What is this group for? (optional)</label>
      {/* A browser shows only the caret of a field this tall, which can leave the rest under the navigation. */}
      <textarea id="about" rows="4" dir="auto" onFocus={(event) => event.target.scrollIntoView({ block: 'nearest' })} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? 'about-wrong about-help' : 'about-help'} />
      {wrong && <p id="about-wrong" className="error" role="alert">{wrong}</p>}
      <p id="about-help" className="muted">{MADE_UP && <strong>Write made-up text. </strong>}{open ? 'Everybody signed in sees it, also before joining.' : 'Everybody in the group sees it, also people who join later, and anybody who opens a working invitation link, which can be passed on.'} Don’t write anything private about anyone.</p>
    </>
  );
}

/**
 * For owners. Another owner's words are never overwritten unseen, and what was typed stays in the field. onRefused(): the person is not
 * an owner any more, which is told by whoever stays on the screen then.
 */
export function EditAbout({ person, id, about, open, refresh, onRefused }) {
  const [typed, setTyped] = useState(null); // null: not touched, so it follows what the group says
  const [from, setFrom] = useState(''); // the words that the typing started from
  const [told, run, setTold] = useAsk(person.consented);
  const unheard = useRef(new Set()); // words sent without an answer, which may be stored all the same
  const value = typed ?? about;
  const change = (words) => {
    if (typed === null) setFrom(about);
    setTyped(words);
    setTold({});
  };
  const save = () => {
    const { text, wrong } = cleanAbout(value);
    if (wrong) { setTold({ wrong: ABOUT_WRONG[wrong] }); return undefined; }
    return run(async () => {
      const words = text ?? '';
      const send = async (base) => {
        const answer = await changeGroup(person.account, 'about', { group: id, about: words, from: base }).catch(() => null);
        return [answer, await refresh()]; // now is undefined if the group couldn't be read again
      };
      let [answer, now] = await send(typed === null ? about : from);
      // Words of an earlier try of this person are no other owner's.
      if (answer?.code === 'ABOUT_CHANGED' && unheard.current.has(now?.about)) [answer, now] = await send(now.about);
      if (!answer) unheard.current.add(words);
      if (answer?.done) {
        unheard.current.clear();
        setFrom(words);
        setTyped((latest) => (latest === value ? null : latest)); // what was typed meanwhile stays
        return { note: 'Saved.' };
      }
      if (answer?.code === 'ABOUT_CHANGED' && now) {
        setFrom(now.about);
        return { problem: 'Another owner has changed these words. Theirs are shown above, and yours are still in the box. Save again to replace theirs.' };
      }
      if (answer?.code === 'MEASURE_IN_FORCE') return { problem: 'These words were taken away after a report, so you can’t write new ones now.' };
      if (answer?.code === 'CONSENT_MISSING') return { problem: AGREE_ABOVE };
      if (answer?.code !== 'NOT_ALLOWED') return { problem: 'The app couldn’t be reached. Please try again.' };
      onRefused();
      return {};
    });
  };
  return (
    <section className="card">
      <h2>What this group is for</h2>
      <About words={about} />
      <form noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
        <AboutField value={value} onChange={change} wrong={told.wrong} open={open} />
        {told.problem && <Problem>{told.problem}</Problem>}
        <div role="status">{told.note && <p className="note">{told.note}</p>}</div>
        <div className="row"><Button type="submit" once>Save</Button></div>
      </form>
    </section>
  );
}
