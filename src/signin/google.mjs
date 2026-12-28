// Google, as the server that says who somebody is (openid.mjs). Its addresses are fixed here.
import { createOpenId } from './openid.mjs';

export { NotSignedIn } from './openid.mjs';

const GOOGLE = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: 'https://oauth2.googleapis.com/token',
};

/** madeUp: the address of the made-up Google on this computer, for the local start and the tests. Gives null if no Google is set up. */
export function createGoogle({ madeUp = null, ...rest }) {
  if (madeUp !== null && !/^http:\/\/127\.0\.0\.1:\d+$/.test(madeUp)) throw new Error('a made-up Google is allowed only on this computer');
  const server = madeUp === null ? GOOGLE : { issuer: madeUp, authorization_endpoint: `${madeUp}/auth`, token_endpoint: `${madeUp}/token` };
  return createOpenId({ ...rest, server, onThisComputer: madeUp !== null });
}
