// The real #84 handler on local SQLite, reached as the client reaches it. Synthetic data only.
import { service } from '../../submissions/lib/service.mjs';
import { dump } from '../../db/lib/database.mjs';
import { NOW } from './device.mjs';

export function server() {
  const s = service();
  s.clock.now = NOW;
  s.sendAs = (account = 'acct-1') => async (body) => {
    const { status, text, headers } = await s.post(body, { account });
    return new Response(text, { status, headers });
  };
  s.counted = () => dump(s.sqlite).ledger.map((r) => [r.account_id, r.units, r.attributed_local_date]);
  return s;
}
