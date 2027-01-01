// Today's prayer times for a UK town, worked out on this device (#188): nothing is asked of any server. The Owner approved the
// method. It has its own rule for the UK summer, when the sky never gets fully dark, so the package's other rules are not used.
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import { dateIn, isDate, timeIn } from './days.mjs';

const UK = 'Europe/London';
const MADHAB = { earlier: Madhab.Shafi, hanafi: Madhab.Hanafi };
const NAMES = [['Fajr', 'fajr'], ['Sunrise', 'sunrise'], ['Dhuhr', 'dhuhr'], ['Asr', 'asr'], ['Maghrib', 'maghrib'], ['Isha', 'isha']];

/** When Asr starts: earlier (Shafi'i, Maliki, Hanbali) or later (Hanafi). */
export const ASR = Object.keys(MADHAB);
/** The date in the UK at an instant, as '2027-02-01'. */
export const todayInUk = dateIn(UK);
const clock = timeIn(UK);

/** [[name, 'hh:mm'], ...] in UK clock time. town: one of TOWNS. asr: one of ASR. Null if they can't be worked out. */
export function timesFor(town, asr, date) {
  if (!Number.isFinite(town?.[2]) || !Number.isFinite(town[3]) || !ASR.includes(asr) || !isDate(date)) return null;
  const method = CalculationMethod.MoonsightingCommittee();
  method.madhab = MADHAB[asr];
  const [year, month, day] = date.split('-').map(Number);
  // The package reads the date in the device's zone, so it is made there too.
  const times = new PrayerTimes(new Coordinates(town[2], town[3]), new Date(year, month - 1, day), method);
  if (NAMES.some(([, key]) => Number.isNaN(times[key].getTime()))) return null;
  return NAMES.map(([name, key]) => [name, clock(times[key])]);
}
