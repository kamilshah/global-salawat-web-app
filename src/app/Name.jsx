import { useRef, useState } from 'react';
import { LONGEST_NAME, cleanName, madeUpName } from '../signin/display-name.mjs';
import { HeldError, SignedOutError, changeName } from './api.mjs';
import { Button } from './controls.jsx';

/** True unless the app is built for real people, which nothing does yet: until then every name must be made up (#134). */
export const MADE_UP = import.meta.env.VITE_REAL_PEOPLE !== 'yes';
export const firstName = () => (MADE_UP ? madeUpName() : '');
export const NAME_WRONG = `Choose another name: 1 to ${LONGEST_NAME} characters on one line, without a web or email address, a long number, or an emoji joined from several.`;

/** The field for the name that others see. wrong: what is wrong with it, or nothing. */
export function NameField({ value, onChange, wrong }) {
  return (
    <>
      <label htmlFor="name">Display name</label>
      <input id="name" type="text" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? 'name-wrong name-help' : 'name-help'} />
      {wrong && <p id="name-wrong" className="error" role="alert">{wrong}</p>}
      <p id="name-help" className="muted">
        {MADE_UP ? <strong>Use a made-up name. Don’t enter a real one.</strong> : 'It doesn’t have to be your real name.'} Members of private groups you join see it, and so do the owners of public ones. If you own a public group, everybody signed in sees it. You can change it later.
      </p>
    </>
  );
}

/** Changes the name, or gives the first one to somebody who has none yet. onNamed(name): once the server has it. onFail(): the totals can then tell whether the person is signed out. */
export function NameForm({ person, onNamed, onFail, words = 'Save name' }) {
  const [name, setName] = useState(() => person.name ?? firstName());
  const [told, setTold] = useState({});
  const busy = useRef(false);
  const save = async () => {
    if (busy.current) return;
    if (!cleanName(name)) { setTold({ wrong: NAME_WRONG }); return; }
    busy.current = true;
    setTold({});
    const kept = await changeName(person.account, name).catch((error) => error);
    busy.current = false;
    if (kept instanceof Error) {
      setTold({ problem: kept instanceof SignedOutError ? 'Your name was not saved, as you are signed out here.' : kept instanceof HeldError ? 'Your name was replaced after a report, so you can’t change it now.' : 'Your name was not saved. Please try again.' });
      onFail();
      return;
    }
    setName(kept);
    setTold({ saved: true });
    onNamed(kept);
  };
  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
      <NameField value={name} onChange={(value) => { setName(value); setTold({}); }} wrong={told.wrong} />
      {told.problem && <p className="error" role="alert">{told.problem}</p>}
      <div className="row"><Button type="submit" once>{words}</Button></div>
      <p role="status">{told.saved && 'Your name is saved.'}</p>
    </form>
  );
}
