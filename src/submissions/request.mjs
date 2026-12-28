// Reads one submission. parseSubmission does only what the key lookup needs; validateSubmission runs after the lookup, so
// a retry of an accepted op is answered without checking its fields again (ADR-002 TD-03 item 2).
import { SubmissionError } from './errors.mjs';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const INSTANT = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(?:Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/i;
const FIELDS = ['op_id', 'units', 'source', 'group_id', 'claimed_occurred_at', 'sent_at'];
const SOURCES = ['TAP', 'MANUAL']; // never mixed: a typed number is its own submission (G-077)

function need(ok) {
  if (!ok) throw new SubmissionError('VALIDATION_FAILED');
}

/** The body as text, stopping at the limit. Content-Length is not trusted. A body that breaks off is not valid. */
export async function readText(request, maxBytes) {
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of request.body ?? []) {
      size += chunk.byteLength;
      need(size <= maxBytes);
      chunks.push(chunk);
    }
  } catch {
    throw new SubmissionError('VALIDATION_FAILED');
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new SubmissionError('VALIDATION_FAILED');
  }
}

/** An RFC 3339 date and time as UTC milliseconds, or null. Digits beyond milliseconds are dropped. */
export function parseInstant(value) {
  const match = typeof value === 'string' ? INSTANT.exec(value) : null;
  if (!match) return null;
  const [, date, time, fraction = '', sign, hours, minutes] = match;
  const local = `${date}T${time}.${fraction.slice(0, 3).padEnd(3, '0')}Z`;
  const ms = Date.parse(local);
  // Date.parse may roll an impossible date over to a real one.
  if (Number.isNaN(ms) || new Date(ms).toISOString() !== local) return null;
  const offset = sign ? (Number(hours) * 60 + Number(minutes)) * 60_000 : 0;
  return sign === '-' ? ms + offset : ms - offset;
}

/** The op id and the hash of the fields that make an op. sent_at is left out: it changes with every attempt. */
export async function parseSubmission(text) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new SubmissionError('VALIDATION_FAILED');
  }
  need(body !== null && typeof body === 'object' && !Array.isArray(body));
  const { op_id: opId, units, source, group_id: groupId = null, claimed_occurred_at: claimed } = body;
  const claimedAt = parseInstant(claimed);
  need(typeof opId === 'string' && UUID.test(opId));
  need(Number.isFinite(units) && typeof source === 'string' && (groupId === null || typeof groupId === 'string') && claimedAt !== null);
  // Fixed order from TD-03 item 1: op_id, kind, units, source, group_id, claimed_occurred_at, corrected_submission_id, reason_code.
  const canonical = JSON.stringify([opId.toLowerCase(), 'ADD', units, source, groupId, claimedAt, null, null]);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical)));
  const payloadHash = `sha256-1:${[...digest].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  return { opId: opId.toLowerCase(), payloadHash, body, claimedAt };
}

export function validateSubmission({ body, claimedAt }, config) {
  const sentAt = parseInstant(body.sent_at);
  need(Object.keys(body).every((name) => FIELDS.includes(name)));
  need(Number.isInteger(body.units) && body.units >= 1 && body.units <= config.MAX_UNITS_PER_OP);
  need(SOURCES.includes(body.source));
  need((body.group_id ?? null) === null); // groups are #42
  need(sentAt !== null);
  return { units: body.units, source: body.source, claimedAt, sentAt };
}
