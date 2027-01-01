// Every route of the server, with real sign-in, and one rule for all that change something: only from the app's own page.
// Without limits (see createSignIn) nothing here may be exposed to a network.
import { createAdditions } from './additions/handler.mjs';
import { createGroups } from './groups/handler.mjs';
import { isFromTheApp } from './signin/from-the-app.mjs';
import { createSignIn } from './signin/handler.mjs';
import { respond } from './submissions/accept.mjs';
import { createCorrectionHandler } from './submissions/correct.mjs';
import { SubmissionError } from './submissions/errors.mjs';
import { createSubmissionHandler } from './submissions/handler.mjs';
import { createEntriesHandler, createTotalsHandler } from './submissions/read.mjs';
import { createPublicTotalHandler } from './total/read.mjs';

/** groupKinds: which kinds of group are open, { private, public }. Only exactly true opens one (#159). countSettings: see submissions/config.mjs. totalSettings: see total/read.mjs. groupSettings: see groups/handler.mjs. withoutAccount: only exactly true lets people count without an account (#202). additionSettings: see additions/handler.mjs. additionWords: the version of the words that somebody without an account agrees to, which only their phone notes. limits.add(request): true while within the limit. The rest is as for createSignIn. Gives { routes, principal, clean }, routes as { 'GET /path': handler }. */
export function createRoutes({ countSettings, totalSettings, groupSettings, groupKinds, withoutAccount, additionSettings, additionWords, ...signIn }) {
  const { db, deletion, clock, log, origin, about, limits } = signIn;
  const { routes, principal, changer, consented, clean } = createSignIn(signIn);
  const services = { db, clock, log, principal, settings: countSettings };
  const change = (event, handle) => {
    const refuse = respond(event, log, async () => { throw new SubmissionError('NOT_FROM_THE_APP'); });
    return async (request) => (isFromTheApp(request, origin) ? handle(request) : refuse(request));
  };
  const groups = createGroups({ db, deletion, clock, log, principal, changer, consented, settings: groupSettings, kinds: groupKinds });
  const additions = additionSettings && createAdditions({ db, clock, log, settings: additionSettings });
  const open = withoutAccount === true;
  const byAddress = (event, handle) => {
    const refuse = respond(event, log, async () => { throw new SubmissionError('TOO_MANY'); });
    return change(event, async (request) => (await (limits?.add?.(request) ?? true) ? handle(request) : refuse(request)));
  };
  return {
    principal,
    clean: async () => { await clean(); await groups.clean(); await additions?.clean(); },
    routes: {
      ...routes,
      'POST /v1/submissions': change('submission', createSubmissionHandler({ ...services, principal: changer, isClosed: groups.isClosed, consented })),
      'POST /v1/corrections': change('correction', createCorrectionHandler({ ...services, principal: changer })),
      ...(open && { 'POST /v1/additions': byAddress('addition', additions.add), 'POST /v1/additions/undo': byAddress('undo', additions.undo) }),
      // Asked by an app in which nobody is signed in, to know which of the two ways of counting it is.
      'GET /v1/counting': respond('counting', log, async () => ({ status: 200, outcome: 'READ', body: open ? { without_account: true, test: about?.test === true, words: additionWords, settings: { MAX_UNITS: additionSettings.MAX_UNITS, RETRY_FOR: additionSettings.RETRY_FOR, FIRST_WAIT: about?.settings?.FIRST_WAIT, LONGEST_WAIT: about?.settings?.LONGEST_WAIT } } : { without_account: false } })),
      ...groups.reads,
      ...Object.fromEntries(Object.entries(groups.changes).map(([name, handle]) => [`POST /v1/groups/${name}`, change(`group-${name}`, handle)])),
      'GET /v1/total': createPublicTotalHandler({ db, log, settings: totalSettings }),
      'GET /v1/me/totals': createTotalsHandler(services),
      'GET /v1/me/entries': createEntriesHandler(services),
    },
  };
}
