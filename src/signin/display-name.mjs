// The one rule for a name that other people see: of a person, and of a group (#134, G-064). The server and the app both use it, so that
// the app can say at once what the server would refuse. It is no filter for abuse: that is still needed before any real person.
export const LONGEST_NAME = 40;

const JOINERS = /[\u200c\u200d]/gu; // some scripts need them inside a word
const JOINER_OUT_OF_PLACE = /(?<![\p{L}\p{M}])[\u200c\u200d]|[\u200c\u200d](?!\p{L})/u;
const UNSEEN = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u;
const SOMETHING_SEEN = /[\p{L}\p{N}\p{P}\p{S}]/u;
const MARKS_IN_A_HEAP = /\p{M}{4}/u; // they would run over the lines above and below
const ADDRESS = /@|:\/\/|www\.|\S\.\p{L}{2}/iu;
const LONG_NUMBER = /(\p{Nd}[\s().+-]*){7}/u;
/** The app says these itself, about a person. */
const WORDS_OF_THE_APP = ['you', 'owner', 'former member'];

/** The name as it is kept, or null if it can't be taken. */
export function cleanName(given) {
  if (typeof given !== 'string' || given.length > 10 * LONGEST_NAME) return null;
  const seen = given.replace(/\ufe0f/gu, ''); // only says that a sign is drawn in colour
  if (UNSEEN.test(seen.replace(JOINERS, '')) || JOINER_OUT_OF_PLACE.test(given)) return null;
  const name = given.normalize('NFC').replace(/\p{Zs}+/gu, ' ').trim();
  const plain = name.normalize('NFKC').replace(JOINERS, '').toLowerCase();
  const right = SOMETHING_SEEN.test(name) && [...name].length <= LONGEST_NAME && !WORDS_OF_THE_APP.includes(plain)
    && !MARKS_IN_A_HEAP.test(name.normalize('NFD')) && !ADDRESS.test(plain) && !LONG_NUMBER.test(plain);
  return right ? name : null;
}

const FIRST = ['Amber', 'Blue', 'Bright', 'Calm', 'Copper', 'Green', 'Quiet', 'Silver', 'Sunny', 'Violet'];
const SECOND = ['Boat', 'Cloud', 'Garden', 'Harbour', 'Kite', 'Lantern', 'Meadow', 'Pebble', 'River', 'Willow'];
const oneOf = (all) => all[Math.floor(Math.random() * all.length)];
/** For the versions with made-up people only. Two people can get the same one, as real ones can. */
export const madeUpName = () => `${oneOf(FIRST)} ${oneOf(SECOND)}`;
