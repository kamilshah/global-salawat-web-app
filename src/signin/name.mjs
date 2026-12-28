// What the 18+ screen and the server call a started sign-up. For both of them, so no secret and nothing of the server is here.
import { hashToken } from './cookies.mjs';

/** The start of the hash of its token. It signs nobody in. */
export const nameOf = (hash) => hash.slice(0, 16);
/** The app's reference to the account that Continue makes of it. So the app can tell its own new account from somebody else's. */
export const accountOf = async (name) => (await hashToken(`account of ${name}`)).slice(0, 32);
