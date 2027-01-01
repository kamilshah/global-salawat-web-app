// Surah names, how many ayahs each has, and where each juz starts. Made from tanzil/quran-data.xml, the Quran metadata 1.0 of the
// Tanzil project (https://tanzil.net/docs/Quran_Metadata, CC BY), and changed only together with it: a test compares them.
/** [name, ayahs], in order from surah 1. */
export const SURAHS = [
  ['Al-Faatiha', 7], ['Al-Baqara', 286], ['Aal-i-Imraan', 200], ['An-Nisaa', 176], ['Al-Maaida', 120], ["Al-An'aam", 165],
  ["Al-A'raaf", 206], ['Al-Anfaal', 75], ['At-Tawba', 129], ['Yunus', 109], ['Hud', 123], ['Yusuf', 111],
  ["Ar-Ra'd", 43], ['Ibrahim', 52], ['Al-Hijr', 99], ['An-Nahl', 128], ['Al-Israa', 111], ['Al-Kahf', 110],
  ['Maryam', 98], ['Taa-Haa', 135], ['Al-Anbiyaa', 112], ['Al-Hajj', 78], ['Al-Muminoon', 118], ['An-Noor', 64],
  ['Al-Furqaan', 77], ["Ash-Shu'araa", 227], ['An-Naml', 93], ['Al-Qasas', 88], ['Al-Ankaboot', 69], ['Ar-Room', 60],
  ['Luqman', 34], ['As-Sajda', 30], ['Al-Ahzaab', 73], ['Saba', 54], ['Faatir', 45], ['Yaseen', 83],
  ['As-Saaffaat', 182], ['Saad', 88], ['Az-Zumar', 75], ['Al-Ghaafir', 85], ['Fussilat', 54], ['Ash-Shura', 53],
  ['Az-Zukhruf', 89], ['Ad-Dukhaan', 59], ['Al-Jaathiya', 37], ['Al-Ahqaf', 35], ['Muhammad', 38], ['Al-Fath', 29],
  ['Al-Hujuraat', 18], ['Qaaf', 45], ['Adh-Dhaariyat', 60], ['At-Tur', 49], ['An-Najm', 62], ['Al-Qamar', 55],
  ['Ar-Rahmaan', 78], ['Al-Waaqia', 96], ['Al-Hadid', 29], ['Al-Mujaadila', 22], ['Al-Hashr', 24], ['Al-Mumtahana', 13],
  ['As-Saff', 14], ["Al-Jumu'a", 11], ['Al-Munaafiqoon', 11], ['At-Taghaabun', 18], ['At-Talaaq', 12], ['At-Tahrim', 12],
  ['Al-Mulk', 30], ['Al-Qalam', 52], ['Al-Haaqqa', 52], ["Al-Ma'aarij", 44], ['Nooh', 28], ['Al-Jinn', 28],
  ['Al-Muzzammil', 20], ['Al-Muddaththir', 56], ['Al-Qiyaama', 40], ['Al-Insaan', 31], ['Al-Mursalaat', 50], ['An-Naba', 40],
  ["An-Naazi'aat", 46], ['Abasa', 42], ['At-Takwir', 29], ['Al-Infitaar', 19], ['Al-Mutaffifin', 36], ['Al-Inshiqaaq', 25],
  ['Al-Burooj', 22], ['At-Taariq', 17], ["Al-A'laa", 19], ['Al-Ghaashiya', 26], ['Al-Fajr', 30], ['Al-Balad', 20],
  ['Ash-Shams', 15], ['Al-Lail', 21], ['Ad-Dhuhaa', 11], ['Ash-Sharh', 8], ['At-Tin', 8], ['Al-Alaq', 19],
  ['Al-Qadr', 5], ['Al-Bayyina', 8], ['Az-Zalzala', 8], ['Al-Aadiyaat', 11], ["Al-Qaari'a", 11], ['At-Takaathur', 8],
  ['Al-Asr', 3], ['Al-Humaza', 9], ['Al-Fil', 5], ['Quraish', 4], ["Al-Maa'un", 7], ['Al-Kawthar', 3],
  ['Al-Kaafiroon', 6], ['An-Nasr', 3], ['Al-Masad', 5], ['Al-Ikhlaas', 4], ['Al-Falaq', 5], ['An-Naas', 6],
];
/** [surah, ayah] of the first ayah of each juz, in order from juz 1. */
export const JUZ_STARTS = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111], [7, 88], [8, 41],
  [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56],
  [29, 46], [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];

/** Whether the Quran has this place: numbers from 1, and an ayah that the surah has. */
export const isPlace = (place) => Number.isSafeInteger(place?.ayah) && place.ayah >= 1 && place.ayah <= (SURAHS[place.surah - 1]?.[1] ?? 0);
/** The juz that a place is in, from 1. */
export const juzOf = ({ surah, ayah }) => JUZ_STARTS.filter(([s, a]) => s < surah || (s === surah && a <= ayah)).length;

/**
 * The Quran cut where a surah or a juz starts, in order: each part is in one surah and one juz, so marking either off marks the same
 * parts. id is what the device keeps.
 */
export const PARTS = SURAHS.flatMap(([, ayahs], i) => {
  const surah = i + 1;
  const starts = [1, ...JUZ_STARTS.filter(([s, a]) => s === surah && a > 1).map(([, a]) => a)];
  return starts.map((from, n) => ({ id: `${surah}:${from}`, surah, juz: juzOf({ surah, ayah: from }), from, to: (starts[n + 1] ?? ayahs + 1) - 1 }));
});
/** The ids of the parts that are read in full by somebody who has read everything up to this place. */
export const partsUpTo = ({ surah, ayah }) => PARTS.filter((p) => p.surah < surah || (p.surah === surah && p.to <= ayah)).map((p) => p.id);
