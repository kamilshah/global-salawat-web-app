// Asks Google who somebody is: OpenID Connect, authorization code with PKCE, state and nonce (#112). oauth4webapi does the
// protocol and checks iss, aud, exp and nonce. The ID token comes straight from the token address over HTTPS, so its signature
// is not checked again, as Google allows for this flow. That rests on the addresses below being fixed.
// https://developers.google.com/identity/openid-connect/openid-connect (checked 28 December 2026)
import * as oauth from 'oauth4webapi';

const GOOGLE = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: 'https://oauth2.googleapis.com/token',
};
const PATIENCE = 10_000;
const SUB = /^[\x21-\x7e]{1,255}$/;

/** why: 'cancelled', 'unreachable' or 'failed'. It never carries what Google sent. */
export class NotSignedIn extends Error {
  constructor(why) {
    super(why);
    this.why = why;
  }
}

/** madeUp: the address of the made-up Google on this computer, for the local start and the tests. Gives null if no Google is set up. */
export function createGoogle({ clientId, clientSecret, redirectUri, madeUp = null, patience = PATIENCE }) {
  if (madeUp !== null && !/^http:\/\/127\.0\.0\.1:\d+$/.test(madeUp)) throw new Error('a made-up Google is allowed only on this computer');
  if (!clientId || !clientSecret) return null;
  const server = madeUp === null ? GOOGLE : { issuer: madeUp, authorization_endpoint: `${madeUp}/auth`, token_endpoint: `${madeUp}/token` };
  const client = { client_id: clientId };

  return {
    /** The address of Google's page, and what must be remembered until the person is back. */
    async start() {
      const attempt = { state: oauth.generateRandomState(), nonce: oauth.generateRandomNonce(), verifier: oauth.generateRandomCodeVerifier() };
      const url = new URL(server.authorization_endpoint);
      // Google wants email or profile next to openid. email gives less, and it is never read (below).
      for (const [name, value] of Object.entries({
        client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email', state: attempt.state, nonce: attempt.nonce,
        code_challenge: await oauth.calculatePKCECodeChallenge(attempt.verifier), code_challenge_method: 'S256', prompt: 'select_account',
      })) url.searchParams.set(name, value);
      return { url: url.href, attempt };
    },

    /** Google's own id for the person. query: what came back with them. Nothing else that Google gives is used or kept. */
    async finish(query, { state, nonce, verifier }) {
      let response;
      try {
        const given = oauth.validateAuthResponse(server, client, query, state);
        response = await oauth.authorizationCodeGrantRequest(server, client, oauth.ClientSecretPost(clientSecret), given, redirectUri, verifier,
          { signal: AbortSignal.timeout(patience), [oauth.allowInsecureRequests]: madeUp !== null }).catch((error) => { throw error instanceof oauth.OperationProcessingError ? error : new NotSignedIn('unreachable'); });
        if (response.status >= 500) throw new NotSignedIn('unreachable');
        const tokens = await oauth.processAuthorizationCodeResponse(server, client, response, { expectedNonce: nonce, requireIdToken: true });
        const { sub } = oauth.getValidatedIdTokenClaims(tokens);
        if (!SUB.test(sub)) throw new NotSignedIn('failed');
        return sub;
      } catch (error) {
        if (error instanceof NotSignedIn) throw error;
        throw new NotSignedIn(error instanceof oauth.AuthorizationResponseError && error.error === 'access_denied' ? 'cancelled' : 'failed');
      }
    },
  };
}
