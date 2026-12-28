// Asks an OpenID Connect server who somebody is: authorization code with PKCE, state and nonce (#112). oauth4webapi does the
// protocol and checks iss, aud, exp and nonce. The ID token comes straight from the token address over HTTPS, so its signature
// is not checked again, as Google allows for this flow. That rests on the addresses being fixed by whoever calls this.
// https://developers.google.com/identity/openid-connect/openid-connect (checked 28 December 2026)
import * as oauth from 'oauth4webapi';

const PATIENCE = 10_000;
const SUB = /^[\x21-\x7e]{1,255}$/;

/** why: 'cancelled', 'unreachable' or 'failed'. It never carries what Google sent. */
export class NotSignedIn extends Error {
  constructor(why) {
    super(why);
    this.why = why;
  }
}

/**
 * server: { issuer, authorization_endpoint, token_endpoint }. onThisComputer: it has no HTTPS. fetch: asks in place of the network,
 * for a server that is part of this one. Gives null without an id and a secret.
 */
export function createOpenId({ server, clientId, clientSecret, redirectUri, patience = PATIENCE, onThisComputer = false, fetch }) {
  if (!clientId || !clientSecret) return null;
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
          { signal: AbortSignal.timeout(patience), [oauth.allowInsecureRequests]: onThisComputer, ...(fetch && { [oauth.customFetch]: fetch }) }).catch((error) => { throw error instanceof oauth.OperationProcessingError ? error : new NotSignedIn('unreachable'); });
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
