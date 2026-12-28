// A correction is taken off once, also when its answer is lost (#106 scope 6, #96 C-1). It is kept on the device from before
// it is sent until the server has answered, and until then its entry takes no other correction. No screen here.
import { isEnding, isLocked, isSaved } from './answer.mjs';

/** The server's own refusals, all final: the same correction would be refused again, and took nothing off. */
const REFUSED = new Set(['400 VALIDATION_FAILED', '404 NOT_FOUND', '409 OP_CONFLICT', '409 MONTH_CLOSED', '422 LIMIT_EXCEEDED']);

const isFinal = ({ outcome }) => outcome === 'saved' || outcome === 'refused';

/** outcome: 'saved'; 'refused' with the code; 'signIn'; or 'unknown', for everything that does not surely come from the server. */
async function readOutcome(response) {
  const body = await response.json().catch(() => null);
  const { status } = response;
  if ((status === 200 || status === 201) && isSaved(body)) return { outcome: 'saved' };
  if ((status === 401 && !isLocked(status, body)) || isEnding(status, body)) return { outcome: 'signIn' };
  if (REFUSED.has(`${status} ${body?.code}`)) return { outcome: 'refused', code: body.code };
  return { outcome: 'unknown' };
}

/**
 * An item: { opId, submissionId, date, units }. store: as for createCounter, but one of its own. send(body): one
 * POST /v1/corrections; gives the Response, or throws. A rejection with NotSavedError means that nothing was sent.
 */
export function createCorrections({ store, account, send, online = () => true, newId = () => crypto.randomUUID() }) {
  if (typeof account !== 'string' || !account) throw new Error('an account is needed');
  const list = () => store.update(account, (items) => items);

  /** One attempt. A final answer takes the item off the device. */
  async function attempt(item) {
    const answer = await Promise.resolve({ op_id: item.opId, submission_id: item.submissionId, units: item.units }).then(send).then(readOutcome).catch(() => ({ outcome: 'unknown' }));
    if (!isFinal(answer)) return { item, ...answer };
    try {
      await store.update(account, (items) => {
        const at = items.findIndex((i) => i.opId === item.opId); // another tab may have had the answer first
        if (at >= 0) items.splice(at, 1);
      });
    } catch {
      return { item, outcome: 'unknown' }; // it is still on the device, so it is still locked and is tried again
    }
    return { item, ...answer };
  }

  return {
    list,
    /** Removes everything this account holds here. The server may have some already. Only for a person who chose that when signing out. */
    clear: () => store.update(account, (items) => { items.length = 0; }),
    /**
     * Takes units off an entry, { id, date }. Gives { item, outcome, code, items }: as above, or only 'offline' or 'locked' if
     * nothing was started. items: what is still unanswered. onStored(items) is called before it is sent.
     */
    async start({ id, date }, units, onStored = () => {}) {
      if (!online()) return { outcome: 'offline' };
      const item = { opId: newId(), submissionId: id, date, units };
      let locked;
      const stored = await store.update(account, (items) => {
        locked = items.some((i) => i.submissionId === id);
        if (!locked) items.push(item);
        return items;
      });
      if (locked) return { outcome: 'locked', items: stored };
      onStored(stored);
      return { ...(await attempt(item)), items: await list().catch(() => stored) };
    },
    /** Tries everything unanswered once more. Gives the final answers, whether signing in is needed, and what is still unanswered. */
    async retry() {
      const held = await list();
      const results = [];
      for (const item of held) if (online()) results.push(await attempt(item));
      return { settled: results.filter(isFinal), signIn: results.some((r) => r.outcome === 'signIn'), items: await list().catch(() => held) };
    },
  };
}
