// When a submission counts, and on which local day (ADR-002 TD-04). The device clock is used only for the op's age:
// sent_at minus claimed_occurred_at. The server time decides everything else.
import { SubmissionError } from './errors.mjs';

export function localDate(instant, zone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(instant);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The zone in effect at an instant. history: [{ zone, effectiveFrom }] in any order. Before the first change, creationZone. */
export const zoneIn = (creationZone, history) => (instant) => history.filter((h) => h.effectiveFrom <= instant)
  .reduce((latest, h) => (h.effectiveFrom > latest.effectiveFrom ? h : latest), { zone: creationZone, effectiveFrom: -Infinity }).zone;

/**
 * creationZone, history: see zoneIn.
 * isOpen(month): whether a month still takes submissions. It must answer directly: a promise would count as open.
 * WP2 owns that rule; until then every month is open.
 */
export function attribute({ claimedAt, sentAt, now, creationZone, history, config, isOpen = () => true }) {
  const age = sentAt - claimedAt;
  if (age > config.MAX_OP_AGE) throw new SubmissionError('OP_TOO_OLD');
  if (age < -config.CLOCK_SKEW) throw new SubmissionError('OP_INVALID_TIME');

  const zoneAt = zoneIn(creationZone, history);
  const effectiveAt = now - Math.max(age, 0);
  const occurredLocalDate = localDate(effectiveAt, zoneAt(effectiveAt));
  const lateAttribution = !isOpen(occurredLocalDate.slice(0, 7));
  const attributedLocalDate = lateAttribution ? localDate(now, zoneAt(now)) : occurredLocalDate;
  return { acceptedAt: now, effectiveAt, occurredLocalDate, attributedLocalDate, attributedMonth: attributedLocalDate.slice(0, 7), lateAttribution };
}
