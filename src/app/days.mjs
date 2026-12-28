// Dates as the account sees them. No function here reads the clock of the device.
/** dateIn(zone)(instant): the date there, as '2027-02-01'. */
export const dateIn = (zone) => {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit' });
  return (instant) => {
    const part = Object.fromEntries(format.formatToParts(instant).map((p) => [p.type, p.value]));
    return `${part.year}-${part.month}-${part.day}`;
  };
};

/** Milliseconds from an instant until its date in the zone ends. A day is never longer than 26 hours. */
export function untilNextDay(instant, zone) {
  const date = dateIn(zone);
  const today = date(instant);
  let [same, next] = [0, 26 * 3_600_000];
  while (next - same > 1) {
    const middle = Math.floor((same + next) / 2);
    if (date(instant + middle) === today) same = middle; else next = middle;
  }
  return next;
}

/** '2027-02-01' as '1 February 2027'. */
export const dayName = (date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(Date.parse(date));

/** '2027-02-01' as 'February 2027'. */
export const monthName = (date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(Date.parse(date));

/** timeIn(zone)(instant): the time there, as '09:05'. */
export const timeIn = (zone) => {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  return (instant) => format.format(instant);
};

/** Whether text is a real date, as '2027-02-01'. */
export const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);
