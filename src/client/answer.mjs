// What the server's answer to one attempt means (#101 scope 4). A status alone is never trusted: public Wi-Fi pages and
// proxies answer too. So only a complete body counts as saved, and only the server's own code as refused.
const REFUSED = { 400: ['VALIDATION_FAILED'], 403: ['GROUP_MEMBERSHIP_INVALID'], 409: ['OP_CONFLICT'], 422: ['OP_INVALID_TIME', 'GROUP_DAILY_LIMIT'] };

/** The server's own word that the account is being deleted or is gone. The device keeps everything: the app then asks how it is. */
export const isEnding = (status, body) => (status === 409 && body?.code === 'ACCOUNT_DELETING') || (status === 410 && body?.code === 'ACCOUNT_DELETED');

/** The whole site is behind a code, and this browser is not let in any more. Whoever is signed in to the app still is. */
export const isLocked = (status, body) => status === 401 && body?.code === 'LOCKED';

export const isSaved = (body) => typeof body?.submission_id === 'string' && !Number.isNaN(Date.parse(body.accepted_at))
  && /^\d{4}-\d{2}-\d{2}$/.test(body.attributed_local_date) && typeof body.late_attribution === 'boolean';

/**
 * kind: 'saved' with the body; 'refused' with the code; 'tooOld'; 'skip' (keep it, go on with the next one); 'signIn', 'locked'
 * or 'later' (keep everything and stop), the last with after: the milliseconds the server asked to wait.
 */
export async function readAnswer(response) {
  const body = await response.json().catch(() => null);
  const { status } = response;
  if ((status === 200 || status === 201) && isSaved(body)) return { kind: 'saved', body };
  if (isLocked(status, body)) return { kind: 'locked' };
  if (status === 401 || isEnding(status, body)) return { kind: 'signIn' };
  if (status === 500 || body?.code === 'LIMIT_EXCEEDED') return { kind: 'skip' };
  if (status === 422 && body?.code === 'OP_TOO_OLD') return { kind: 'tooOld', code: body.code };
  if (REFUSED[status]?.includes(body?.code)) return { kind: 'refused', code: body.code };
  const seconds = response.headers.get('retry-after') ?? '';
  return { kind: 'later', after: /^\d{1,6}$/.test(seconds) ? Number(seconds) * 1000 : 0 };
}
