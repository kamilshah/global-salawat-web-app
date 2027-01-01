// A person's own Khatam: what they have marked off, and the surah and ayah that they have read up to (#187). It shows religious
// practice, so it stays on this device: nothing here is sent, and no other account is told that it is there.
import { useCallback, useEffect, useState } from 'react';
import { khatamStore } from './device.mjs';
import { Ask, Button, Problem, focusHeading, takeAway } from './controls.jsx';
import { JUZ_STARTS, PARTS, SURAHS, isPlace, juzOf, partsUpTo } from './surahs.mjs';

const store = khatamStore();
const EMPTY = { place: null, done: [] };
/** What the device holds, without anything that is no place or part of the Quran. done: the ids of the parts marked off, in order. */
const clean = (held) => ({ place: isPlace(held?.place) ? held.place : null, done: PARTS.map((p) => p.id).filter((id) => held?.done?.includes(id)) });
const isEmpty = ({ place, done }) => !place && !done.length;
/** change(khatam) is given what the device holds at that moment, as another tab can have changed it. Gives what it holds then. */
const keep = (account, change) => store.update(account, (items) => {
  const next = clean(change(clean(items[0])));
  items.splice(0, items.length, ...(isEmpty(next) ? [] : [next]));
  return next;
});

/** The two ways to mark off. Both mark the same parts, so they always agree. */
const LISTS = {
  juz: { words: 'By juz', names: JUZ_STARTS.map((_, i) => `Juz ${i + 1}`) },
  surah: { words: 'By surah', names: SURAHS.map(([name], i) => `${i + 1}. ${name}`) },
};
const partsIn = (list, number) => PARTS.filter((p) => p[list] === number).map((p) => p.id);
/** For each juz or surah: 'done', 'part' or ''. */
const statesOf = (list, done) => LISTS[list].names.map((_, i) => {
  const parts = partsIn(list, i + 1);
  const count = parts.filter((id) => done.includes(id)).length;
  return count === parts.length ? 'done' : count ? 'part' : '';
});

export function Khatam({ person: { account } }) {
  const [khatam, setKhatam] = useState(); // undefined while it is read, 'failed' if it can't be
  const [cleared, setCleared] = useState(0); // how often, as the fields are then empty again
  const read = useCallback(() => keep(account, (held) => held).then(setKhatam, () => setKhatam('failed')), [account]);
  useEffect(() => { read(); }, [read]);
  /** Gives whether the device kept it. Until then the screen shows what was there before. */
  const change = (how) => keep(account, how).then((next) => { setKhatam(next); return true; }, () => false);
  const clear = async () => { const done = await change(() => EMPTY); if (done) setCleared((n) => n + 1); return done; };
  if (khatam === undefined) return <p>Loading…</p>;
  if (khatam === 'failed') return <><Problem>This device can’t read your Khatam.</Problem><Button onClick={() => { focusHeading(); read(); }}>Try again</Button></>;
  return (
    <>
      <Progress khatam={khatam} onChange={change} onClear={clear} />
      <Choose key={cleared} place={khatam.place} onSave={(place) => change((now) => ({ ...now, place }))} />
      <MarkOff done={khatam.done} onChange={change} />
      <p className="muted">Only on this device. Nobody else can see it, and it is lost if you change phone or clear your browser.</p>
      <p className="muted">Surah names, ayah numbers and juz are from the <a className="back" href="https://tanzil.net/" rel="noreferrer">Tanzil Quran metadata</a> (CC BY).</p>
    </>
  );
}

function Progress({ khatam, onChange, onClear }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const { place, done } = khatam;
  const juzs = statesOf('juz', done);
  const count = (states) => states.filter((s) => s === 'done').length;
  const words = `${count(juzs)} of ${juzs.length} juz`;
  const before = place ? partsUpTo(place) : [];
  const markBefore = async () => {
    const kept = await onChange((now) => ({ ...now, done: [...now.done, ...before] }));
    if (kept) focusHeading(); // the button has gone
    setProblem(kept ? '' : 'Not marked. This device couldn’t keep it.');
  };
  const clear = async () => { const kept = await onClear(); takeAway(() => { setAsking(false); setProblem(kept ? '' : 'This device couldn’t clear it.'); }); };
  return (
    <section className="card">
      <h2>{done.length === PARTS.length ? 'Khatam complete' : 'Progress'}</h2>
      <p><strong>{words}</strong> · {count(statesOf('surah', done))} of {SURAHS.length} surahs</p>
      <div className="bar" role="img" aria-label={`${words} done`}>{juzs.map((state, i) => <span key={i} className={state === 'done' ? 'done' : undefined} />)}</div>
      {place && <p>Read up to: <strong>{SURAHS[place.surah - 1][0]}, ayah {place.ayah}, in juz {juzOf(place)}</strong></p>}
      {isEmpty(khatam) && <p>Nothing saved yet.</p>}
      {problem && <Problem>{problem}</Problem>}
      <div className="row">
        {before.some((id) => !done.includes(id)) && <Button once onClick={markBefore}>Mark off everything up to here</Button>}
        {!isEmpty(khatam) && <Button once onClick={() => { setProblem(''); setAsking(true); }}>Start again</Button>}
      </div>
      {asking && <Ask title="Clear your Khatam?" yes="Clear it" no="Keep it" onYes={clear} onNo={() => setAsking(false)}><p>Your place and everything marked off are cleared. They can’t be brought back.</p></Ask>}
    </section>
  );
}

function MarkOff({ done, onChange }) {
  const [list, setList] = useState('juz');
  const [failed, setFailed] = useState(false);
  const mark = async (number, on) => {
    const parts = partsIn(list, number);
    setFailed(!(await onChange((now) => ({ ...now, done: on ? [...now.done, ...parts] : now.done.filter((id) => !parts.includes(id)) }))));
  };
  const states = statesOf(list, done);
  return (
    <section className="card">
      <h2>Mark off what you have completed</h2>
      <p className="muted">Marking a juz also marks the surahs in it, and the other way round.</p>
      <div className="row">{Object.entries(LISTS).map(([key, { words }]) => <Button key={key} className={key === list ? 'primary' : undefined} aria-pressed={key === list} onClick={() => setList(key)}>{words}</Button>)}</div>
      {failed && <Problem>Not marked. This device couldn’t keep it.</Problem>}
      <div className="ticks">
        {LISTS[list].names.map((name, i) => (
          <label key={name} className="check"><input type="checkbox" checked={states[i] === 'done'} onChange={(event) => mark(i + 1, event.target.checked)} /><span>{name}{states[i] === 'part' && <span className="muted">, part done</span>}</span></label>
        ))}
      </div>
    </section>
  );
}

function Choose({ place, onSave }) {
  const [surah, setSurah] = useState(place?.surah ?? '');
  const [ayah, setAyah] = useState(String(place?.ayah ?? ''));
  const [told, setTold] = useState({}); // wrong: 'surah' or 'ayah'; failed; saved
  const change = (set) => (event) => { set(event.target.value); setTold({}); };
  const save = async () => {
    const typed = ayah.trim();
    const next = { surah: Number(surah), ayah: /^\d+$/.test(typed) ? Number(typed) : 0 };
    if (!surah) { setTold({ wrong: 'surah' }); return; }
    if (!isPlace(next)) { setTold({ wrong: 'ayah' }); return; }
    setTold((await onSave(next)) ? { saved: true } : { failed: true });
  };
  const wrong = (field) => ({ 'aria-invalid': told.wrong === field || undefined, 'aria-describedby': told.wrong === field ? `${field}-wrong` : undefined });
  return (
    <section className="card">
      <h2>I have read up to</h2>
      <form noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
        <label htmlFor="surah">Surah</label>
        <select id="surah" value={surah} onChange={change(setSurah)} {...wrong('surah')}>
          {!surah && <option value="">Choose</option>}
          {LISTS.surah.names.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        {told.wrong === 'surah' && <p id="surah-wrong" className="error" role="alert">Choose a surah.</p>}
        <label htmlFor="ayah">Ayah</label>
        <input id="ayah" type="text" inputMode="numeric" autoComplete="off" value={ayah} onChange={change(setAyah)} {...wrong('ayah')} />
        {told.wrong === 'ayah' && <p id="ayah-wrong" className="error" role="alert">{SURAHS[surah - 1][0]} has ayahs 1 to {SURAHS[surah - 1][1]}.</p>}
        {told.failed && <Problem>Not saved. This device couldn’t keep it.</Problem>}
        <div role="status">{told.saved && <p className="note">Saved.</p>}</div>
        <div className="row"><Button type="submit" className="primary" once>Save</Button></div>
      </form>
    </section>
  );
}
