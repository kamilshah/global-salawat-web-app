// Every route of the server, with real sign-in, and one rule for all that change something: only from the app's own page.
// Without limits (see createSignIn) nothing here may be exposed to a network.
import { createGroups } from './groups/handler.mjs';
import { isFromTheApp } from './signin/from-the-app.mjs';
import { createOperator } from './operator/handler.mjs';
import { createSignIn } from './signin/handler.mjs';
import { respond } from './submissions/accept.mjs';
import { createCorrectionHandler } from './submissions/correct.mjs';
import { SubmissionError } from './submissions/errors.mjs';
import { createSubmissionHandler } from './submissions/handler.mjs';
import { createEntriesHandler, createHistoryHandler, createTotalsHandler } from './submissions/read.mjs';
import { createPublicTotalHandler } from './total/read.mjs';

/** groupKinds: which kinds of group are open, { private, public }. Only exactly true opens one (#159). countSettings: see submissions/config.mjs. totalSettings: see total/read.mjs. groupSettings: see groups/handler.mjs. operator: see operator/handler.mjs; without it nobody gets in. The rest is as for createSignIn. Gives { routes, principal, clean }, routes as { 'GET /path': handler }. */
export function createRoutes({ countSettings, totalSettings, groupSettings, groupKinds, operator, ...signIn }) {
  const { db, deletion, clock, log, origin } = signIn;
  const { routes, principal, changer, needNotSuspended, consented, clean } = createSignIn(signIn);
  /** Who is suspended only reads and deletes (#165 part 6). A count or a correction is refused by the database instead, as one that is stored already is still answered as such. */
  const unlessSuspended = (who) => async (request) => { const found = await who(request); await needNotSuspended(found.accountId); return found; };
  const services = { db, clock, log, principal, settings: countSettings };
  const change = (event, handle) => {
    const refuse = respond(event, log, async () => { throw new SubmissionError('NOT_FROM_THE_APP'); });
    return async (request) => (isFromTheApp(request, origin) ? handle(request) : refuse(request));
  };
  const groups = createGroups({ db, deletion, clock, log, principal, finder: unlessSuspended(principal), changer: unlessSuspended(changer), consented, settings: groupSettings, kinds: groupKinds });
  const desk = createOperator({ db, deletion, clock, log, principal, changer, operator });
  return {
    principal,
    clean: async () => { await clean(); await groups.clean(); await desk.clean(); },
    routes: {
      ...routes,
      'POST /v1/submissions': change('submission', createSubmissionHandler({ ...services, principal: changer, isClosed: groups.isClosed, consented })),
      'POST /v1/corrections': change('correction', createCorrectionHandler({ ...services, principal: changer })),
      ...groups.reads,
      ...Object.fromEntries(Object.entries(groups.changes).map(([name, handle]) => [`POST /v1/groups/${name}`, change(`group-${name}`, handle)])),
      ...desk.reads,
      ...Object.fromEntries(Object.entries(desk.changes).map(([name, handle]) => [`POST /v1/operator/${name}`, change(`operator-${name}`, handle)])),
      'GET /v1/total': createPublicTotalHandler({ db, log, settings: totalSettings }),
      'GET /v1/me/totals': createTotalsHandler(services),
      'GET /v1/me/history': createHistoryHandler(services),
      'GET /v1/me/entries': createEntriesHandler(services),
    },
  };
}
