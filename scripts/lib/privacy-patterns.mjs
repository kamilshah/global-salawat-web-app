// Privacy guardrail patterns. Add a public contact domain to ALLOWED_EMAIL_DOMAINS only if the project
// has one; otherwise only reserved example domains (RFC 2606) and GitHub's no-reply domain pass.
// The postcode and street patterns are for the UK.

export const ALLOWED_EMAIL_DOMAINS = [
  'example.com',
  'example.org',
  'example.net',
  'users.noreply.github.com',
  // The project's own public contact domain (Owner decision, issue #37 comment 8122279635, Q1).
  'globalsalawat.com',
];

// Full UK postcode (outward + inward code).
export const POSTCODE_RE =
  /(^|[^A-Za-z0-9])([A-PR-UWYZ][0-9]{1,2}|[A-PR-UWYZ][A-HK-Y][0-9]{1,2}|[A-PR-UWYZ][0-9][A-HJKSTUW]|[A-PR-UWYZ][A-HK-Y][0-9][ABEHMNPRVWXY])[ \t]+[0-9][ABD-HJLNP-UW-Z]{2}([^A-Za-z0-9]|$)/;

// A house number, one or two words, then a street type. Requires the number so ordinary words don't match.
export const STREET_RE =
  /\b[0-9]{1,4}[a-z]?[ \t]+([A-Za-z']+[ \t]+){1,2}(street|road|lane|avenue|drive|close|terrace|court|place|crescent|gardens)\b/i;

export const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export function isAllowedEmail(email) {
  const lower = email.toLowerCase();
  return ALLOWED_EMAIL_DOMAINS.some((d) => lower.endsWith(`@${d}`));
}

/** Returns the kinds of finding on one line of text, never the matched text itself. */
export function scanLine(line) {
  const findings = [];
  if (POSTCODE_RE.test(line)) findings.push('postcode');
  if (STREET_RE.test(line)) findings.push('street-address');
  for (const email of line.match(EMAIL_RE) ?? []) {
    if (!isAllowedEmail(email)) {
      findings.push('email');
      break;
    }
  }
  return findings;
}
