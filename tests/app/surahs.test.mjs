// The surah names, ayahs and juz of the Khatam screen are those of the file that the Owner approved (#187). Nothing here is typed from memory.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JUZ_STARTS, PARTS, SURAHS, isPlace, juzOf, partsUpTo } from '../../src/app/surahs.mjs';

const file = readFileSync(new URL('../../src/app/tanzil/quran-data.xml', import.meta.url), 'utf8');
/** Each <tag ...> of the file, as its attributes. */
const all = (tag) => [...file.matchAll(new RegExp(`<${tag} ([^>]*)/>`, 'g'))].map(([, words]) => Object.fromEntries([...words.matchAll(/(\w+)="([^"]*)"/g)].map(([, name, value]) => [name, value])));

test('the file of the source is the one that was downloaded, unchanged', () => {
  assert.equal(createHash('sha256').update(file).digest('hex'), '8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a');
});

test('the app’s copy is the same as the file: every name, number of ayahs and start of a juz, in order', () => {
  const [suras, juzs] = [all('sura'), all('juz')];
  assert.deepEqual([suras.map((s) => Number(s.index)), juzs.map((j) => Number(j.index))], [SURAHS.map((_, i) => i + 1), JUZ_STARTS.map((_, i) => i + 1)]);
  assert.deepEqual(SURAHS, suras.map((s) => [s.tname, Number(s.ayas)]));
  assert.deepEqual(JUZ_STARTS, juzs.map((j) => [Number(j.sura), Number(j.aya)]));
  assert.ok(suras.length > 1 && juzs.length === 30);
});

test('a place is an ayah that the surah has', () => {
  SURAHS.forEach(([name, ayahs], i) => assert.deepEqual([0, 1, ayahs, ayahs + 1].map((ayah) => isPlace({ surah: i + 1, ayah })), [false, true, true, false], name));
  for (const wrong of [null, undefined, {}, { surah: 0, ayah: 1 }, { surah: SURAHS.length + 1, ayah: 1 }, { surah: 1, ayah: 1.5 }, { surah: 1, ayah: '1' }, { surah: 1.5, ayah: 1 }]) assert.equal(isPlace(wrong), false, JSON.stringify(wrong));
});

test('a juz starts at its first ayah, and the ayah before is in the one before', () => {
  JUZ_STARTS.forEach(([surah, ayah], i) => {
    assert.equal(juzOf({ surah, ayah }), i + 1);
    if (i) assert.equal(juzOf(ayah > 1 ? { surah, ayah: ayah - 1 } : { surah: surah - 1, ayah: SURAHS[surah - 2][1] }), i);
  });
});

/** Every ayah, in order. */
const AYAHS = SURAHS.flatMap(([, ayahs], i) => Array.from({ length: ayahs }, (_, n) => ({ surah: i + 1, ayah: n + 1 })));

test('the parts are every ayah once: each part is in one surah and one juz, and has a name of its own', () => {
  const covered = PARTS.flatMap(({ surah, from, to, juz }) => Array.from({ length: to - from + 1 }, (_, n) => ({ surah, ayah: from + n, juz })));
  assert.deepEqual(covered, AYAHS.map((place) => ({ ...place, juz: juzOf(place) })));
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length);
});

test('up to a place are only the parts that end at it or before it', () => {
  for (const place of AYAHS) {
    const isBefore = ({ surah, to }) => surah < place.surah || (surah === place.surah && to <= place.ayah);
    assert.deepEqual(partsUpTo(place), PARTS.filter(isBefore).map((p) => p.id));
  }
  assert.deepEqual([partsUpTo(AYAHS[5]).length, partsUpTo(AYAHS[6]).length, partsUpTo(AYAHS.at(-1)).length], [0, 1, PARTS.length]);
});
