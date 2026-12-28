// Cookies that only this server can read: no script, no other website and no other address of this one. __Host- makes the
// browser itself insist on Secure, on Path=/ and on no Domain.
const NAME = (name) => `__Host-${name}`;

export function readCookie(request, name) {
  for (const part of (request.headers.get('cookie') ?? '').split('; ')) if (part.startsWith(`${NAME(name)}=`)) return part.slice(NAME(name).length + 1);
  return '';
}
export const setCookie = (name, value, seconds) => `${NAME(name)}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
export const dropCookie = (name) => setCookie(name, '', 0);

/** 32 random bytes, for a cookie. */
export const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
/** What the database holds in place of the token. */
export async function hashToken(token) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}
