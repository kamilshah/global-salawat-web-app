// Reads one submission or correction. parse* does only what the lookups need; validate* runs after them, so
// a retry of an accepted op is answered without checking its fields again (ADR-002 TD-03 item 2).
import { SubmissionError } from './errors.mjs';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const INSTANT = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(?:Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/i;
const FIELDS = ['op_id', 'units', 'source', 'group_id', 'claimed_occurred_at', 'sent_at'];
const CORRECTION_FIELDS = ['op_id', 'submission_id', 'units'];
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

function parseBody(text) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new SubmissionError('VALIDATION_FAILED');
  }
  need(body !== null && typeof body === 'object' && !Array.isArray(body));
  need(typeof body.op_id === 'string' && UUID.test(body.op_id));
  need(Number.isFinite(body.units));
  return { body, opId: body.op_id.toLowerCase() };
}

/** Fixed order from TD-03 item 1: op_id, kind, units, source, group_id, claimed_occurred_at, corrected_submission_id, reason_code. */
async function hash(fields) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(fields))));
  return `sha256-1:${[...digest].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** The op id and the hash of the fields that make an op. sent_at is left out: it changes with every attempt. */
export async function parseSubmission(text) {
  const { body, opId } = parseBody(text);
  const { units, source, group_id: groupId = null, claimed_occurred_at: claimed } = body;
  const claimedAt = parseInstant(claimed);
  need(typeof source === 'string' && (groupId === null || typeof groupId === 'string') && claimedAt !== null);
  return { opId, payloadHash: await hash([opId, 'ADD', units, source, groupId, claimedAt, null, null]), body, claimedAt };
}

export function validateSubmission({ body, claimedAt }, config) {
  const sentAt = parseInstant(body.sent_at);
  need(Object.keys(body).every((name) => FIELDS.includes(name)));
  need(Number.isInteger(body.units) && body.units >= 1 && body.units <= config.MAX_UNITS_PER_OP);
  need(SOURCES.includes(body.source));
  need(sentAt !== null);
  return { units: body.units, source: body.source, groupId: body.group_id ?? null, claimedAt, sentAt }; // the database knows whether they are in it
}

/** originalId is the id the client was given for the submission, in lower case. It need not be a real id yet. */
export async function parseCorrection(text) {
  const { body, opId } = parseBody(text);
  need(typeof body.submission_id === 'string');
  const originalId = body.submission_id.toLowerCase();
  return { opId, payloadHash: await hash([opId, 'CORRECTION', body.units, null, null, null, originalId, null]), body, originalId };
}

/** How many units to take off. */
export function validateCorrection({ body, originalId }, config) {
  need(Object.keys(body).every((name) => CORRECTION_FIELDS.includes(name)));
  need(Number.isInteger(body.units) && body.units >= 1 && body.units <= config.MAX_UNITS_PER_OP);
  need(UUID.test(originalId));
  return body.units;
}
