# Pre-check report: UX prototype

This was a pre-check by a fresh-context agent that the Builder launched. It is **not** the
Owner-named independent Checker (G-068), and it does not verify the prototype.

## Round 1, commit `514708f`: FAIL (3 Blocking, 8 Medium)

| Finding | Problem | Disposition |
|---|---|---|
| B1 | Removed from a group, but new counts still attributed to it | Fixed; re-check PASS |
| B2 | A group could be left with no owner | Fixed; re-check PASS |
| B3 | A new person never saw their saved counts | Fixed; re-check PASS |
| M1 | "All saved" shown with rejected counts | Fixed; re-check PASS |
| M2 | "Keep" at sign-out not honoured | Partly fixed; see round 2 |
| M3 | Deleted group: wrong message, still manageable | Fixed; re-check PASS |
| M4 | Deletion request did not stop account use | Fixed; re-check PASS |
| M5 | Invitation lost when signing in | Fixed; re-check PASS |
| M6 | Escape on group notice left the group unusable | Fixed; re-check PASS |
| M7 | Keyboard focus lost on redraw | Partly fixed; see round 2 |
| M8 | Untested behaviour | Partly fixed; see round 2 |

## Round 2, commit `d89c985`: FAIL (0 Blocking, 3 Medium)

| Finding | Problem | Disposition in `6424563` |
|---|---|---|
| M2 | Counts kept on a newly created account were lost at the next sign-up | Fixed; not re-checked |
| M7 | Focus on a heading or link dropped during a background redraw | Fixed; not re-checked |
| M8 | No test failed if a screen fix was reverted | Screen tests added; not re-checked |

Lows from round 2 (group id collision, long group names, name carried between accounts,
abandoned invitation): addressed, not re-checked.

## Not fixed (Low)

- Renaming yourself does not rename "You" in member lists.
- On a 640×360 landscape phone, most of the tap button is below the fold.
- Late, expired and "checking" states appear only on the "Other messages" screen.

## Not tested by anyone

Screen readers, real devices, browser zoom, browsers other than Chromium.
