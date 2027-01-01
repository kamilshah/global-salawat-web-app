// Today's prayer times, worked out on the device (#188). Needs no browser and no network.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { ASR, timesFor, todayInUk } from '../../src/app/prayer-times.mjs';
import { TOWNS } from '../../src/app/towns.mjs';

/**
 * Prayer start times published by the Oxford Centre for Islamic Studies (https://www.oxcis.ac.uk/prayer-times), read from its monthly
 * PDFs on 1 January 2027: the 1st, 11th and 21st of each month. November is missing, as only an incomplete one was found.
 * [date, Fajr, sunrise, Zuhr, Asr (Hanafi), Maghrib, Isha], in UK clock time.
 */
const OXFORD = [
  ['2027-01-01', '06:31', '08:12', '12:09', '14:18', '16:06', '17:42'],
  ['2027-01-11', '06:28', '08:08', '12:14', '14:31', '16:19', '17:52'],
  ['2027-01-21', '06:20', '07:59', '12:17', '14:46', '16:35', '18:05'],
  ['2026-02-01', '06:06', '07:44', '12:19', '15:05', '16:55', '18:23'],
  ['2026-02-11', '05:50', '07:27', '12:20', '15:22', '17:13', '18:39'],
  ['2026-02-21', '05:32', '07:08', '12:20', '15:39', '17:31', '18:54'],
  ['2026-03-01', '05:15', '06:51', '12:18', '15:52', '17:46', '19:07'],
  ['2026-03-11', '04:54', '06:28', '12:16', '16:07', '18:03', '19:22'],
  ['2026-03-21', '04:32', '06:06', '12:13', '16:21', '18:21', '19:37'],
  ['2026-04-01', '05:04', '06:40', '13:10', '17:35', '19:39', '20:53'],
  ['2026-04-11', '04:39', '06:18', '13:07', '17:47', '19:56', '21:08'],
  ['2026-04-21', '04:15', '05:56', '13:05', '17:58', '20:13', '21:22'],
  ['2026-05-01', '03:52', '05:36', '13:03', '18:09', '20:30', '21:37'],
  ['2026-05-11', '03:31', '05:18', '13:02', '18:19', '20:46', '21:53'],
  ['2026-05-21', '03:14', '05:04', '13:03', '18:28', '21:01', '22:11'],
  ['2026-06-01', '02:59', '04:52', '13:04', '18:36', '21:15', '22:28'],
  ['2026-06-11', '02:50', '04:47', '13:06', '18:42', '21:24', '22:40'],
  ['2026-06-21', '02:46', '04:46', '13:08', '18:45', '21:28', '22:48'],
  ['2026-07-01', '02:53', '04:51', '13:10', '18:46', '21:28', '22:45'],
  ['2026-07-11', '03:05', '05:00', '13:11', '18:43', '21:22', '22:36'],
  ['2026-07-21', '03:21', '05:12', '13:12', '18:38', '21:11', '22:22'],
  ['2026-08-01', '03:40', '05:28', '13:12', '18:29', '20:55', '22:02'],
  ['2026-08-11', '03:59', '05:43', '13:11', '18:17', '20:37', '21:43'],
  ['2026-08-21', '04:17', '05:59', '13:09', '18:03', '20:17', '21:25'],
  ['2025-09-01', '04:38', '06:17', '13:06', '17:45', '19:52', '21:03'],
  ['2025-09-11', '04:57', '06:34', '13:02', '17:26', '19:29', '20:43'],
  ['2025-09-21', '05:16', '06:50', '12:59', '17:07', '19:06', '20:22'],
  ['2025-10-01', '05:32', '07:06', '12:55', '16:47', '18:43', '20:01'],
  ['2025-10-11', '05:48', '07:23', '12:53', '16:27', '18:21', '19:41'],
  ['2025-10-21', '06:04', '07:40', '12:51', '16:07', '17:59', '19:22'],
  ['2026-12-01', '06:09', '07:49', '11:55', '14:11', '15:59', '17:32'],
  ['2026-12-11', '06:21', '08:01', '11:59', '14:08', '15:56', '17:31'],
  ['2026-12-21', '06:28', '08:09', '12:04', '14:10', '15:58', '17:35'],
];
const town = (name) => TOWNS.find((t) => t[1] === name);
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const at = (name, asr, date) => timesFor(town(name), asr, date).map(([, time]) => minutes(time));

test('the times through the year are those that Oxford publishes, to the minute or nearly', () => {
  // Dhuhr and Maghrib are a little later than Oxford's: the method waits 5 minutes after noon and 3 after sunset, to be safe.
  const LATER = [[-1, 1], [-1, 1], [3, 5], [-1, 1], [2, 3], [-1, 1]];
  for (const [date, ...published] of OXFORD) {
    const ours = at('Oxford', 'hanafi', date);
    published.forEach((time, i) => {
      const later = ours[i] - minutes(time);
      assert.ok(later >= LATER[i][0] && later <= LATER[i][1], `${date}, time ${i + 1}: ${later} minutes from ${time}`);
    });
  }
});

test('the names are in the order of the day, and only Asr depends on the choice', () => {
  const [earlier, later] = ['earlier', 'hanafi'].map((asr) => timesFor(town('London'), asr, '2026-06-21'));
  assert.deepEqual(earlier.map(([name]) => name), ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']);
  // City St George's, University of London, prayer timetable of June 2026: 17:25 at one shadow length, 18:40 at two.
  assert.deepEqual([earlier[3][1], later[3][1]], ['17:25', '18:40']);
  assert.deepEqual(earlier.toSpliced(3, 1), later.toSpliced(3, 1));
  assert.deepEqual(ASR, ['earlier', 'hanafi']);
});

test('from 55 degrees north, Fajr and Isha in summer keep to a seventh of the night', () => {
  // The rule as Moonsighting.com publishes it (https://moonsighting.com/how-we.html): the night runs from sunset to sunrise.
  for (const name of ['Glasgow', 'Edinburgh', 'Aberdeen', 'Inverness']) {
    const [fajr, sunrise, , , maghrib, isha] = at(name, 'hanafi', '2027-06-21');
    const sunset = maghrib - 3;
    const seventh = (24 * 60 - sunset + sunrise) / 7;
    assert.ok(Math.abs(fajr - (sunrise - seventh)) <= 1.5, `${name}: Fajr`);
    assert.ok(Math.abs(isha - (sunset + seventh)) <= 1.5, `${name}: Isha`);
  }
});

test('the rule for the north starts at 55 degrees and not just below it, also for towns next to the line', () => {
  // Derry and South Shields are at 54.998 and 54.999 degrees in GeoNames, and Gosforth is at 55. A rounded position once put all three at 55.
  // On this night a seventh is under an hour, and the rule south of the line gives about two hours.
  const between = (name) => { const [fajr, sunrise] = at(name, 'hanafi', '2027-06-21'); return sunrise - fajr; };
  for (const name of ['Derry / Londonderry', 'South Shields', 'Newcastle upon Tyne', 'Belfast']) assert.ok(between(name) > 110, `${name}: ${between(name)}`);
  for (const name of ['Gosforth', 'Whitley Bay', 'Dumfries', 'Glasgow']) assert.ok(between(name) < 65, `${name}: ${between(name)}`);
});

test('every town has six times in order on every day of a year', () => {
  const extremes = [(t) => t[2], (t) => -t[2], (t) => t[3], (t) => -t[3]].map((by) => TOWNS.toSorted((a, b) => by(a) - by(b))[0]);
  const inOrder = (place, date) => {
    const times = timesFor(place, 'hanafi', date).map(([, time]) => minutes(time));
    assert.ok(times.every((time, i) => i === 0 || time > times[i - 1]), `${place[1]}, ${date}: ${times}`);
  };
  for (const place of [...extremes, town('Belfast'), town('London')]) {
    for (let day = Date.UTC(2027, 0, 1); day < Date.UTC(2028, 0, 1); day += 86_400_000) inOrder(place, new Date(day).toISOString().slice(0, 10));
  }
  for (const place of TOWNS) for (const date of ['2027-06-21', '2027-12-21']) inOrder(place, date);
});

test('the times are UK clock times of the date asked for, wherever the phone thinks it is', (t) => {
  const before = process.env.TZ;
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
  const all = ['Europe/London', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Sao_Paulo'].map((zone) => {
    process.env.TZ = zone;
    return ['2027-03-27', '2027-03-28', '2027-10-30', '2027-10-31'].map((date) => timesFor(town('Leeds'), 'earlier', date));
  });
  for (const other of all.slice(1)) assert.deepEqual(other, all[0]);
  const sunrise = all[0].map((times) => minutes(times[1][1]));
  assert.ok(sunrise[1] - sunrise[0] > 50, 'the clocks go forward on 28 March 2027');
  assert.ok(sunrise[2] - sunrise[3] > 50, 'the clocks go back on 31 October 2027');
});

test('today is the date in the UK', () => {
  assert.equal(todayInUk(Date.parse('2027-06-20T23:30:00Z')), '2027-06-21');
  assert.equal(todayInUk(Date.parse('2027-01-20T23:30:00Z')), '2027-01-20');
});

test('without a town, a known way to work out Asr, or a real date there are no times', () => {
  for (const [place, asr, date] of [[undefined, 'hanafi', '2027-01-01'], [town('Leeds'), undefined, '2027-01-01'], [town('Leeds'), 'other', '2027-01-01'],
    [town('Leeds'), 'hanafi', '2027-02-30'], [[1, 'Nowhere', NaN, 0], 'hanafi', '2027-01-01'],
    [[1, 'Nowhere', null, null], 'hanafi', '2027-01-01'], [[1, 'Where the sun doesn’t set', 80, 0], 'hanafi', '2027-06-21']]) assert.equal(timesFor(place, asr, date), null);
});

test('the towns are in the UK, each with a name and a number of its own', () => {
  assert.equal(TOWNS.length, 827);
  for (const field of [0, 1]) assert.equal(new Set(TOWNS.map((t) => t[field])).size, TOWNS.length);
  for (const [id, name, lat, lon] of TOWNS) assert.ok(Number.isSafeInteger(id) && name && lat > 49.8 && lat < 60.9 && lon > -8.2 && lon < 1.8, name);
});

test('the list of towns is as scripts/make-towns.mjs made it from GeoNames', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(TOWNS)).digest('hex'), '334b4b2d3c250b0f152cf3b2926fbcdeb4d4c241b10a82645a39129b8d2b0c7c', 'no position is changed by hand; after making the list again, change this too');
});
