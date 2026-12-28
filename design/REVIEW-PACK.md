# Owner review pack: first-release UX prototype

Design only. Application implementation has not been authorised or started. The Owner accepted the prototype as the design baseline (decision log G-076 to G-079, effective on merge); the walkthrough and decisions below were written before the Owner's changes, which are listed at the end of [PROPOSAL.md](PROPOSAL.md).

## Where it is

- **Open:** the private "Global Salawat UX prototype" page shared in the chat, or `design/prototype/index.html`.
- **Branch:** `claude/ux-prototype`, draft pull request #85 (not merged, no labels changed).
- **Prototype code revision:** the head of pull request #85.
- **Demo controls** (top of the page): offline, server limit, loading, empty, error, travelling, removal from a group.

## Walkthrough

| Screen | What to look at |
|---|---|
| Welcome, Sign in, 18+, Set up | Public total without signing in; adult tick-box; name and time zone |
| Home | Today's total, lifetime total, shared total, route into counting |
| Count | Tap, then Submit; or type a number, which submits at once; optional group; not submitted, waiting and saved shown separately |
| History and a day | Current-month daily totals; correct your own entry |
| Groups | List, create, join, group page, manage, leave, report a concern |
| Account | Display name, time zone, privacy, inactivity rules, warning email preview, sign out, delete |
| Other messages | States that are hard to trigger by clicking |

## Journeys to try

1. New person: Demo controls, Signed-out view, Sign in, new person, then count and check History.
2. Offline: go offline, tap three times, press Submit, sign out, choose "Keep for this account", sign back in.
3. Group: pick a group on Count, submit, open the group, then correct the entry in History.
4. Join: signed out, open the invitation link and sign in from it.
5. Delete: try to delete the account while you are a group's only owner.

## Requirements represented

The approved-requirements table is in [PROPOSAL.md](PROPOSAL.md): counting (#57), sign-in and public total (G-041), groups (G-043, G-052, G-053, G-075), time zone (G-045), history and correction (G-046, G-047), public total (G-048, G-060), adult-only (G-051), inactivity (G-054, G-058), staying signed in (G-061), display name and report route (G-064).

## Decisions for you

D1 to D17 are listed with proposed defaults in [PROPOSAL.md](PROPOSAL.md). The ones that change the design most:

- **D5, sign-in method.** If it gives us no email address, the inactivity warning cannot be sent.
- **D1, list of own entries.** Correction needs it, and the planned API returns day totals only.
- **D2, daily progress.** Shown as today's total, with no goal.
- **D3, reducing the count before submitting.**
- **D15 to D17**, raised by your submit-by-hand change (see [PROPOSAL.md](PROPOSAL.md)).
- **D4, offline.** Corrections, group and account changes need a connection.

Also open: nobody owns the correction screen (#31), and there is no defined signal for the after-restore notice.

## Checks

- `npm run check`: 174 tests pass; docs check and privacy scan pass.
- Headless Chromium at 320, 360 and 1280 px: no accessibility violations reported by axe.
- Pre-check: two rounds, both FAIL. See [CHECKER-REPORT.md](CHECKER-REPORT.md). **The round 2 fixes and the submit-by-hand and theme changes have not been independently checked.**
- The Owner-named Checker has not run. Task for it: [CHECKER-HANDOVER.md](CHECKER-HANDOVER.md).

## Known limitations

- All behaviour is simulated. It shows nothing about security, privacy, saving, counting integrity, offline or sync.
- The Salawat is your artwork, shown as an image. Screen readers get its English meaning, not the Arabic.
- Terms and privacy notice are placeholders. Limits and time limits are [TBD].
- Draft copy needs your review.
- Not tested: screen readers, real devices, browser zoom, other browsers, and the hosted private page.
- Renaming does not rename "You" in member lists. On a small landscape phone the tap button is mostly below the fold, and on a 320×640 phone Submit needs a scroll.
- The change is over the usual 400-line pull request size, and its tests run as part of `npm test`.

## Readiness

Ready for you to look at, and for the formal Checker. It is not independently verified.
