import { useEffect, useMemo, useState } from 'react';
import { indexedDbStore } from '../client/indexeddb-store.mjs';
import { Ask, Button, Problem, takeAway } from './controls.jsx';

/** On a shared device: that another account left something here. Never whose it is, or how much (#112 scope 8). */
export function OtherAccounts({ account }) {
  const stores = useMemo(() => [indexedDbStore(), indexedDbStore({ name: 'global-salawat-corrections' })], []);
  const [there, setThere] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let here = true;
    Promise.all(stores.map((s) => s.hasOthers(account))).then((all) => { if (here) setThere(all.includes(true)); }, () => {});
    return () => { here = false; };
  }, [stores, account]);
  const discard = async () => {
    const done = await Promise.all(stores.map((s) => s.clearOthers(account))).then(() => true, () => false);
    takeAway(() => { setAsking(false); setThere(!done); setFailed(!done); });
  };
  if (!there) return null;
  return (
    <section className="note warn">
      <p>Counts of another account are kept on this device. They can’t be sent from yours.</p>
      {failed && <Problem>This device couldn’t discard them.</Problem>}
      <div className="row"><Button once onClick={() => setAsking(true)}>Discard them</Button></div>
      {asking && (
        <Ask title="Discard the counts of another account?" yes="Discard" no="Keep them" onYes={discard} onNo={() => setAsking(false)}>
          <p>If they aren’t yours, please keep them: the other person can still save them by signing in here. Once discarded, they can’t be brought back.</p>
        </Ask>
      )}
    </section>
  );
}
