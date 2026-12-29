// What a group is for, in its owners' own words (#145, GR-7). The server and the app both use this, so that the app can say at once
// what the server would refuse. It is no filter for abuse: that is still needed before any real person.
export const LONGEST_ABOUT = 500; // characters, as for names

const JOINERS = /[\u200c\u200d]/gu; // some scripts need them inside a word
const JOINER_OUT_OF_PLACE = /(?<![\p{L}\p{M}])[\u200c\u200d]|[\u200c\u200d](?!\p{L})/u;
const UNSEEN = /(?!\n)[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u;
const MARKS_IN_A_HEAP = /\p{M}{4}/u;
/** An address for email, a web address, or a full stop before two small Latin letters, as in "example.com". */
const LINK = /\S@\S|:\/\/|[Ww]{3}\.|\S\.[a-z]{2}/u;
// A date that stands alone: a piece of a longer run of digits, such as a telephone number written in pairs, is none.
const DATE = /(?<!\p{Nd}[-./]?)(\p{Nd}{1,2}([-./])\p{Nd}{1,2}\2(\p{Nd}{4}|\p{Nd}{2})|\p{Nd}{4}-\p{Nd}{2}-\p{Nd}{2})(?![-./]?\p{Nd})/gu;
// 9 or more digits that begin with + or a zero, with at most two signs between two of them. A zero after another digit and such a sign is inside a number, not its beginning.
const PHONE = /(\+[ ().-]{0,2}\p{Nd}|(?<!\p{Nd}[ ().-]{0,2})[0٠۰])([ ().-]{0,2}\p{Nd}){8,}/u;

/** What the app says about each thing that is refused. */
export const ABOUT_WRONG = {
  LONG: `Use at most ${LONGEST_ABOUT} characters.`,
  UNSEEN: 'Take out the hidden or unusual characters.',
  BREAKS: 'Leave at most one empty line at a time.',
  MARKS: 'Too many marks are stacked on one letter.',
  LINK: 'Take out links and email addresses. A full stop needs a space after it.',
  PHONE: 'Take out telephone numbers.',
};

/** { text } as it is kept, where empty words are null, or { wrong } with a key of ABOUT_WRONG. Anything but a string gives {}. */
export function cleanAbout(given) {
  if (typeof given !== 'string') return {};
  if (given.length > 4 * LONGEST_ABOUT) return { wrong: 'LONG' };
  const text = given.replace(/\r\n?/g, '\n').normalize('NFC').trim();
  const seen = text.replace(/\ufe0f/gu, ''); // only says that a sign is drawn in colour
  if (UNSEEN.test(seen.replace(JOINERS, '')) || JOINER_OUT_OF_PLACE.test(text)) return { wrong: 'UNSEEN' };
  const plain = text.normalize('NFKC').replace(JOINERS, '');
  if ([...text].length > LONGEST_ABOUT) return { wrong: 'LONG' };
  if (/\n\s*\n\s*\n/.test(text)) return { wrong: 'BREAKS' };
  if (MARKS_IN_A_HEAP.test(text.normalize('NFD'))) return { wrong: 'MARKS' };
  if (LINK.test(plain)) return { wrong: 'LINK' };
  if (PHONE.test(plain.replace(DATE, 'x'))) return { wrong: 'PHONE' };
  return { text: text || null };
}
