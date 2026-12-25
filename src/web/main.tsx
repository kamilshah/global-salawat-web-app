import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api, ApiError, format, type Entry, type Totals } from './api.ts';
import { Consent, GroupCard, NewGroup } from './groups.tsx';
import './style.css';

interface Save { id: string; n: number; group: string | null }

// Kept on the phone until the server confirms, so a lost connection does not lose a count.
const read = <T,>(key: string, fallback: T): T => JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
const LARGE = 1000;

async function signIn() {
  // Come back to the same page, so an invite link survives signing in.
  const { url } = await api<{ url: string }>('/api/auth/sign-in/social', 'POST', { provider: 'google', callbackURL: location.pathname + location.search.replace(/[?&]error=[^&]*/g, '') });
  location.href = url;
}

// Nothing is left on the phone for the next person who uses it.
function forget() {
  localStorage.clear();
  location.href = '/';
}

function Join({ code, onDone }: { code: string; onDone: (id: string | null) => void }) {
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api<{ name: string }>(`/api/invites/${encodeURIComponent(code)}`).then((g) => setName(g.name), (e: Error) => setError(e.message));
  }, [code]);
  return (
    <section>
      {name && <>
        <h2>Join {name}</h2>
        <Consent checked={consent} onChange={setConsent} />
        <button disabled={!consent} onClick={() => api<{ id: string }>(`/api/invites/${encodeURIComponent(code)}`, 'POST', { consent }).then((r) => onDone(r.id), (e: Error) => setError(e.message))}>Join</button>
      </>}
      <p role="alert">{error}</p>
      <button onClick={() => onDone(null)}>Not now</button>
    </section>
  );
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => (new URLSearchParams(location.search).has('error') ? 'Sign-in did not finish. Please try again in Chrome or Safari, not inside another app.' : ''));
  return (
    <>
      <h1>Global Salawat</h1>
      <p>This is a closed test.</p>
      <p role="alert">{error}</p>
      {/* Disabled after a tap: a second tap would start a second sign-in and confuse the first. */}
      <button disabled={busy} onClick={() => { setBusy(true); signIn().catch(() => { setBusy(false); setError('Could not start sign-in. Please try again.'); }); }}>Sign in with Google</button>
    </>
  );
}

function App() {
  const [totals, setTotals] = useState<Totals | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [signedOut, setSignedOut] = useState(false);
  const [count, setCount] = useState<number>(() => read('count', 0));
  const [sending, setSending] = useState<Save | null>(() => read('sending', null));
  const [group, setGroup] = useState<string | null>(() => read('group', null));
  const [join, setJoin] = useState(() => new URLSearchParams(location.search).get('join'));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [showWords, setShowWords] = useState(() => read('showWords', true));

  useEffect(() => localStorage.setItem('showWords', JSON.stringify(showWords)), [showWords]);
  useEffect(() => localStorage.setItem('count', JSON.stringify(count)), [count]);
  useEffect(() => localStorage.setItem('sending', JSON.stringify(sending)), [sending]);
  useEffect(() => localStorage.setItem('group', JSON.stringify(group)), [group]);

  async function refresh() {
    try {
      // Renews the sign-in cookie, so it does not run out while the app is being used.
      await api('/api/auth/get-session');
      const next = await api<Totals>('/api/totals');
      setTotals(next);
      // A group you have left is no longer a choice.
      setGroup((g) => (next.groups.some((x) => x.id === g) ? g : null));
      setEntries(await api<Entry[]>('/api/entries'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setSignedOut(true);
      else setMessage('You seem to be offline.');
    }
  }
  useEffect(() => { refresh(); }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    // A save that failed is sent again first, with the same ID.
    const batch = sending ?? (count > 0 ? { id: crypto.randomUUID(), n: count, group } : null);
    if (!batch || busy) return;
    if (!sending && batch.n > LARGE && !confirm(`Save ${format(batch.n)}?`)) return;
    if (!sending) { setSending(batch); setCount(0); }
    setBusy(true);
    try {
      await api('/api/count', 'POST', batch);
      setSending(null);
      setMessage('Saved.');
      await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setSignedOut(true);
      else if (e instanceof ApiError && e.status === 404) {
        setSending({ ...batch, group: null });
        setMessage('You are no longer in that group. Save again to keep it as personal.');
      } else setMessage('Not saved yet. Your count is kept on this phone.');
    } finally {
      setBusy(false);
    }
  }

  async function removeEntry(entry: Entry) {
    if (!confirm(`Remove ${format(entry.n)} added on ${entry.day}?`)) return;
    await api(`/api/entries/${entry.id}`, 'DELETE').catch((e: Error) => setMessage(e.message));
    await refresh();
  }

  async function signOut() {
    if ((count > 0 || sending) && !confirm('You have a count that is not saved. Sign out and lose it?')) return;
    await api('/api/auth/sign-out', 'POST', {}).then(forget, () => setMessage('Could not sign out. Please try again.'));
  }

  async function deleteAccount() {
    if (!confirm('Delete your account and your records? This cannot be undone. What you added stays in group and overall totals, without your name. A group that only you run passes to another member.')) return;
    await api('/api/account', 'DELETE', { confirm: true }).then(forget, (e: Error) => setMessage(e.message));
  }

  function joined(id: string | null) {
    setJoin(null);
    history.replaceState(null, '', location.pathname);
    if (id) setGroup(id);
    refresh();
  }

  if (signedOut) return <SignIn />;

  return (
    <>
      <h1>Global Salawat</h1>
      {join && <Join code={join} onDone={joined} />}
      {/* The Owner's image, shown as supplied (G-018). The alternative text is its own English wording. */}
      <details open={showWords} onToggle={(e) => setShowWords(e.currentTarget.open)}>
        <summary>Salawat to recite</summary>
        <img src="/salawat.jpg" width={1024} height={1280} alt="The salawat in Arabic, with the translation: O Allah, send prayers and peace upon our Master Muhammad, and upon his Family and his Companions" />
      </details>
      <label>Count for
        <select value={group ?? ''} onChange={(e) => setGroup(e.target.value || null)}>
          <option value="">Just me</option>
          {totals?.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <button className="tap" onClick={() => setCount((c) => Math.min(100000, c + 1))} aria-label={`Add one. Unsaved count ${count}`}>{count}</button>
      <form onSubmit={save}>
        <label>Or type a number
          <input type="number" min={0} max={100000} inputMode="numeric" value={count || ''} onChange={(e) => setCount(Math.min(100000, Math.max(0, Math.floor(Number(e.target.value)))))} />
        </label>
        <button type="submit" disabled={busy || (!sending && count === 0)}>{sending ? `Retry saving ${sending.n}` : 'Save'}</button>
      </form>
      <p role="status">{message}</p>
      {totals && <>
        <p>Your total: {format(totals.mine)}<br />Everyone: {format(totals.global)}</p>
        {totals.groups.map((g) => <GroupCard key={g.id} group={g} onChange={refresh} />)}
        <NewGroup onDone={(id) => { setGroup(id); refresh(); }} />
        {entries.length > 0 && (
          <details>
            <summary>My last month</summary>
            <ul>
              {entries.map((e) => (
                <li key={e.id}>{e.day}: {format(e.n)} ({e.groupName ?? 'just me'}) <button onClick={() => removeEntry(e)}>Remove</button></li>
              ))}
            </ul>
          </details>
        )}
        <details>
          <summary>My account</summary>
          <button onClick={signOut}>Sign out</button>
          <button onClick={deleteAccount}>Delete my account</button>
        </details>
      </>}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
