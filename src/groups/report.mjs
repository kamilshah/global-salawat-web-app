// What a report can say (#165 part 5). The server and the app both use this. The words people read are test words, not approved.
export const LONGEST_REPORT = 500; // characters, as for the words of a group

export const SUBJECTS = ['GROUP', 'MEMBER', 'SAFETY'];
export const REASONS = {
  ABUSE: 'Abuse, hate or bullying',
  DANGER: 'Somebody may be in danger',
  SEXUAL: 'Sexual content',
  ILLEGAL: 'Something else that may be against the law',
  PRIVATE: 'Somebody’s private details',
  PRETENDING: 'Pretending to be somebody else',
  UNDER_18: 'Somebody may be under 18',
  OTHER: 'Something else',
};

/** The words as they are kept: null for none, or undefined if they can't be taken. Hidden characters are dropped, as no concern may be turned away for them. */
export function cleanReport(given) {
  if (typeof given !== 'string') return undefined;
  const text = given.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/(?![\n\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}]/gu, '').normalize('NFC').trim();
  return [...text].length > LONGEST_REPORT ? undefined : text || null;
}
