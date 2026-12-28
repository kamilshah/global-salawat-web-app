// Proves later that this site wrote a text itself. It holds nothing secret: whoever has the text can read it.
const bytes = (text) => new TextEncoder().encode(text);
const keyOf = (secret) => crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/** purpose: a fixed name, so that a text sealed for one use is worth nothing for another. */
export async function seal(secret, purpose, text) {
  const proof = new Uint8Array(await crypto.subtle.sign('HMAC', await keyOf(secret), bytes(`${purpose}.${text}`)));
  return `${text}.${[...proof].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** The text, or null if this site did not write it for this purpose. It takes the same time whatever is wrong. */
export async function open(secret, purpose, sealed) {
  const [, text, proof] = /^([^.]+)\.([0-9a-f]{64})$/.exec(sealed ?? '') ?? [];
  if (!proof) return null;
  const given = Uint8Array.from(proof.match(/../g), (pair) => parseInt(pair, 16));
  return await crypto.subtle.verify('HMAC', await keyOf(secret), given, bytes(`${purpose}.${text}`)) ? text : null;
}
