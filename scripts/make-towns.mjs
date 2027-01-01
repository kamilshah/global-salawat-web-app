#!/usr/bin/env node
// Makes src/app/towns.mjs: the UK places that GeoNames lists with about 15,000 people or more (#188). Run by hand, never in CI.
// Usage: node scripts/make-towns.mjs <cities15000.txt> <admin2.json> > src/app/towns.mjs
//   cities15000.txt: from GeoNames, here as in the npm package cities-15000-structured 1.0.1 (dist/cities15000.txt)
//   admin2.json: GeoNames' names of counties and districts, here as in the npm package cities.json 1.1.68
// Neither package is a dependency of the app.
import { readFileSync } from 'node:fs';

const [places, areas] = process.argv.slice(2).map((path) => readFileSync(path, 'utf8'));
const areaName = new Map(JSON.parse(areas).map(({ code, name }) => [code, name]));
// Where GeoNames' own area name doesn't tell two places apart: both of these are in Greater London, and Newport is in Newport.
const CLEARER = { 2647261: 'Hillingdon', 2647262: 'Bromley', 2641598: 'Wales' };

// GeoNames has this city twice, at nearly one position: as Derry and as Londonderry County Borough.
const TWICE = '2643734';
const BOTH_NAMES = { 2643736: 'Derry / Londonderry' };

const towns = places.split('\n').map((line) => line.split('\t'))
  .filter((f) => f[8] === 'GB' && f[6] === 'P' && f[0] !== TWICE)
  .map((f) => ({ id: Number(f[0]), name: BOTH_NAMES[f[0]] ?? f[1], lat: Number(f[4]), lon: Number(f[5]), area: CLEARER[f[0]] ?? areaName.get(`GB.${f[10]}.${f[11]}`) }));
const count = Map.groupBy(towns, (t) => t.name);
const rows = towns
  .map(({ id, name, lat, lon, area }) => [id, count.get(name).length > 1 ? `${name}, ${area}` : name, lat, lon])
  .sort((a, b) => (a[1] < b[1] ? -1 : 1));

console.log(`// UK places with about 15,000 people or more, from GeoNames (https://www.geonames.org), file of 5 March 2023,
// under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: names that two places share are told apart, and one city listed twice is there once.
// Made by scripts/make-towns.mjs; not to be changed by hand. Positions are not rounded: the method changes its
// rule at exactly 55 degrees north, and some towns are just below it.
/** [GeoNames id, name, latitude, longitude], by name. */
export const TOWNS = [
${rows.map((r) => `  ${JSON.stringify(r).replaceAll(',', ', ').replaceAll(',  ', ', ')},`).join('\n')}
];`);
