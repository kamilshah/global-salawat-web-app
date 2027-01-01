// A person's own Khatam: the surah and ayah that they have read up to (#187). It shows religious practice, so it stays on this device:
// nothing here is sent, and no other account is told that it is there.
import { useCallback, useEffect, useState } from 'react';
import { khatamStore } from './device.mjs';
import { Ask, Button, Problem, focusHeading, takeAway } from './controls.jsx';
import { SURAHS, isEnd, isPlace, juzOf } from './surahs.mjs';

const store = khatamStore();
const readPlace = (account) => store.update(account, (items) => (isPlace(items[0]) ? items[0] : null));
/** Null clears it. */
const keepPlace = (account, place) => store.update(account, (items) => { items.splice(0, items.length, ...(place ? [place] : [])); });

export function Khatam({ person: { account } }) {
  const [place, setPlace] = useState(); // undefined while it is read, 'failed' if it can't be, null if there is none
  const [cleared, setCleared] = useState(0); // how often, as the fields are then empty again
  const read = useCallback(() => readPlace(account).then(setPlace, () => setPlace('failed')), [account]);
  useEffect(() => { read(); }, [read]);
  const keep = (next) => keepPlace(account, next).then(() => { setPlace(next); return true; }, () => false);
  if (place === undefined) return <p>Loading…</p>;
  if (place === 'failed') return <><Problem>This device can’t read your place.</Problem><Button onClick={() => { focusHeading(); read(); }}>Try again</Button></>;
  return (
    <>
      <Place place={place} onClear={async () => { const done = await keep(null); if (done) setCleared((n) => n + 1); return done; }} />
      <Choose key={cleared} place={place} onSave={keep} />
      <p className="muted">Only on this device. Nobody else can see it, and it is lost if you change phone or clear your browser.</p>
      <p className="muted">Surah names, ayah numbers and juz are from the <a className="back" href="https://tanzil.net/" rel="noreferrer">Tanzil Quran metadata</a> (CC BY).</p>
    </>
  );
}

function Place({ place, onClear }) {
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!place) return <section className="card"><h2>Your place</h2><p>Nothing saved yet.</p></section>;
  const clear = async () => { const done = await onClear(); takeAway(() => { setAsking(false); setFailed(!done); }); };
  return (
    <section className="card">
      <h2>{isEnd(place) ? 'Khatam complete' : 'Your place'}</h2>
      <p><strong>Surah {SURAHS[place.surah - 1][0]}, ayah {place.ayah}</strong></p>
      <p>Juz {juzOf(place)} of 30</p>
      {failed && <Problem>This device couldn’t clear it.</Problem>}
      <div className="row"><Button once onClick={() => { setFailed(false); setAsking(true); }}>Start again</Button></div>
      {asking && <Ask title="Clear your place?" yes="Clear it" no="Keep it" onYes={clear} onNo={() => setAsking(false)}><p>It can’t be brought back.</p></Ask>}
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
          {SURAHS.map(([name], i) => <option key={name} value={i + 1}>{i + 1}. {name}</option>)}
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
