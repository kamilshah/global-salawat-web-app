import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { shareUrl } from './share.ts';
import './style.css';

interface Totals { mine: number; global: number }
interface Save { id: string; n: number }

// Kept on the phone until the server confirms, so a lost connection does not lose a count.
const read = <T,>(key: string, fallback: T): T => JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
const LARGE = 1000;

async function signIn() {
  const res = await fetch('/api/auth/sign-in/social', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'google', callbackURL: '/' }) });
  const { url } = (await res.json()) as { url: string };
  location.href = url;
}

function App() {
  const [totals, setTotals] = useState<Totals | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [count, setCount] = useState<number>(() => read('count', 0));
  const [sending, setSending] = useState<Save | null>(() => read('sending', null));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => localStorage.setItem('count', JSON.stringify(count)), [count]);
  useEffect(() => localStorage.setItem('sending', JSON.stringify(sending)), [sending]);

  async function refresh() {
    const res = await fetch('/api/totals');
    if (res.status === 401) return setSignedOut(true);
    if (res.ok) setTotals(await res.json());
  }
  useEffect(() => { refresh().catch(() => setMessage('You seem to be offline.')); }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    // A save that failed is sent again first, with the same ID.
    const batch = sending ?? (count > 0 ? { id: crypto.randomUUID(), n: count } : null);
    if (!batch || busy) return;
    if (batch.n > LARGE && !confirm(`Save ${batch.n.toLocaleString('en-GB')}?`)) return;
    if (!sending) { setSending(batch); setCount(0); }
    setBusy(true);
    try {
      const res = await fetch('/api/count', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch) });
      if (res.status === 401) return setSignedOut(true);
      if (!res.ok) return setMessage('Not saved. Please try again.');
      setSending(null);
      setMessage('Saved.');
      await refresh();
    } catch {
      setMessage('Not saved yet. Your count is kept on this phone.');
    } finally {
      setBusy(false);
    }
  }

  if (signedOut) return <><h1>Global Salawat</h1><p>This is a closed test.</p><button onClick={signIn}>Sign in with Google</button></>;

  return (
    <>
      <h1>Global Salawat</h1>
      <button className="tap" onClick={() => setCount((c) => c + 1)} aria-label={`Add one. Unsaved count ${count}`}>{count}</button>
      <form onSubmit={save}>
        <label>Or type a number
          <input type="number" min={0} max={100000} inputMode="numeric" value={count || ''} onChange={(e) => setCount(Math.min(100000, Math.max(0, Math.floor(Number(e.target.value)))))} />
        </label>
        <button type="submit" disabled={busy || (!sending && count === 0)}>{sending ? `Retry saving ${sending.n}` : 'Save'}</button>
      </form>
      <p role="status">{message}</p>
      {totals && <>
        <p>Your total: {totals.mine.toLocaleString('en-GB')}<br />Everyone: {totals.global.toLocaleString('en-GB')}</p>
        <a className="button" href={shareUrl(totals.global)} target="_blank" rel="noreferrer">Share our total on WhatsApp</a>
      </>}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
