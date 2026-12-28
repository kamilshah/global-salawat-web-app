# Global Salawat: first-release UX design proposal

**Status: proposal for Owner review. Nothing here is approved, and nothing authorises implementation.**
Baseline: `main` @ `e184dab`, #57 (authoritative counting spec), its comments, linked issues, and `docs/governance/DECISIONS.md`.

In the tables, a G-number is an approved decision **[A]**; an issue number (#nn) is specification or issue text **[S]** and not an Owner decision. Tags used: **[A]** approved Owner decision · **[S]** specification or issue text (technical proposal, not an Owner decision) · **[P]** UX proposal made here · **[?]** open, needs the Owner.

## 0. Baseline notes
- Decision rows G-040 to G-075 are worded "Draft", but the log says merging makes each row the Owner's decision. PR #71 merged them, so they are treated as **[A]**, each only to its stated scope.
- #25 is closed and superseded by #57; its requirements are carried in #57 (C2, D, H) and were not used separately.
- #17's text predates the 26–27 Dec decisions; where it differs, the later decisions were used.
- Latest Owner statement (#37/#57, 27 Dec, AI-recorded, no log row yet): an inactivity deletion may reappear after a restore if it can be deleted again. No screen depends on it.
- No approved design assets, product documentation folder or religious text exist on `main`. The retired `claude/small-test` branch was not used.

## 1. Sitemap and navigation [P]
```
Signed out
  Welcome (public total) ── Sign in ── 18+ confirmation and terms ── Display name and time zone
  Invite link ── (sign in) ── Join group
Signed in: bottom bar on phones, side rail on wide screens
  Home      today, lifetime, public total, route to Count
  Count     tap, manual entry, group choice, sync status
  Groups    list ── group ── manage / invite / report / leave / delete
            create group ── join by invite
  History   this month by day ── day entries ── correct
  Account   profile · time zone · privacy and data · inactivity · sign out · delete account
```

## 2. Principal journeys
1. **First visit:** public total → sign in → confirm 18+ and terms → display name and zone → Home.
2. **Count:** Home → Count → tap → "Waiting to send" → "Saved". Totals rise only when saved.
3. **Manual entry:** Count → Add a number → validate → one submission.
4. **Offline:** the count is held on the device → submit → reconnect → sent once → saved, or a plain reason why not.
5. **Correct:** History → day → entry → Correct → units up to the remainder → confirm.
6. **Group:** create, or open invite → read visibility notice → join → count with the group selected.
7. **Delete account:** Account → Delete → hand over or delete any solely-owned group → confirm → pending → deleted.
8. **Inactivity:** warning email at five months → one accepted submission resets the clock.

## 3. Screen inventory
| Screen | What it shows | Basis |
|---|---|---|
| Welcome | Public total "Salawat submitted by participants"; sign in | G-041, G-060, #32 |
| Sign in | Placeholder: no method chosen | #66 [?] |
| 18+ and terms | Tick-box; nothing else about age | G-051 |
| Profile setup | Display name 1–40 characters; account time zone | G-064, G-045 |
| Home | Today, lifetime, public total, Count button, loading / empty / error | #29, #32 |
| Count | Large tap target, pending vs saved, manual entry, optional one group | #28, G-042, G-043 |
| Sync sheet | Held items and outcomes: waiting, sending, checking, rejected, expired, limit | #30, #57 TD-02/14/15 |
| History | Lifetime; current Gregorian month by day in the account zone | G-046, #29 |
| Day entries | Own submissions, remaining units, Correct | G-047; **list itself is [P]**, see D1 |
| Groups | Memberships; create; join | G-052 |
| Group | Group total; members by display name; this month's contributions | G-053, #42 |
| Manage group | Invitations, expiry, revoke, permission, owners, remove, delete | G-053, G-075 |
| Report | Member, content or safety concern | G-064 |
| Account | Profile, zone, privacy, inactivity, sign out, delete | G-045, G-049, G-054, G-061 |
| Warning email | Preview only; no counts in it | G-054, #41 |

## 4. Approved requirements and decisions that shape the design
| Decision | Effect on screens |
|---|---|
| G-040 | One Salawat type; no type picker; public wording exact |
| G-041 | Counting needs sign-in; public total does not |
| G-042, G-043 | Counted once; at most one group per submission; group optional |
| G-045 | Days follow the account zone; the device zone never changes it silently |
| G-046, G-047 | Daily detail for the current month only; correct own entries before month aggregation |
| G-048, G-060 | Public total is rounded and batched, may go down, and shows no freshness time |
| G-049, G-075 | Deletion keeps the Global total; a sole owner hands over or deletes the group first |
| G-051 | Adult only; tick-box; no date of birth |
| G-052, G-053 | Minimal private invite-only groups; no directory, chat, rankings or notifications |
| G-054, G-058 | Only accepted submissions count as activity; email warning at five months; **no in-app warning** |
| G-061 | Stay signed in until sign out |
| G-064 | No real name; in-app report route; owners cannot edit others' entries |
| AGENTS rules 6, 12 | No invented religious text; no leaderboards or streaks |

## 5. UX choices proposed here, and open decisions
Defaults are what the prototype shows. None is approved.

| Id | Question | Default shown |
|---|---|---|
| D1 | Correction needs a list of your own entries, but #29 returns day totals only, #31 has no UI owner, and #57 allows no correction-history view. Add an own-entries list? | Yes: current month, net units, no correction history. Needs a spec and API change |
| D2 | "Daily progress": today's total only, or a personal goal? No goal is approved | Today's total; no goal, no bar |
| D3 | May a person reduce the count before submitting it? Not in #57 | Yes, one at a time, only before submitting |
| D4 | May corrections or group and account changes be made offline? The queue in #57 TD-15 holds only counts | No: online only |
| D5 | Sign-in method. Without an email address the warning cannot be sent | Placeholder |
| D6 | Show the group name before joining on a **valid** invite? #42 forbids it only in error cases | Yes for valid links; nothing for invalid ones |
| D7 | Order of members and contributions without ranking | Members A–Z; contributions newest first |
| D8 | Group pre-selected on Count: none or last used (#28 permits either) | None |
| D9 | Wording: visibility notice, late-attribution, deletion, restore, public-total note, warning email | Marked "draft copy" |
| D10 | Salawat text placeholder | Answered: the Owner-supplied artwork |
| D11 | Hijri date display (G-050 names one calendar; #57 TD-20 excludes display from Epic 1) | Not shown |
| D12 | Accessibility target (#69 proposes WCAG 2.2 AA) | Designed to AA |
| D13 | Correction reason codes: "fixed set" is not defined | No reason field |
| D14 | Should the app open on Home or straight on Count? | Home, with Count one tap away |

**Gaps not designed:** sign-in and recovery screens (E0), final privacy notice and terms (#68), data export or other rights requests (no approved scope; for the privacy assessment), operator tools (suspension, report handling), the group handover mechanism's technical rules (G-075), a server signal for the restore notice (#30).

**All numeric values are `[TBD]`** (limits, offline expiry, batching window, public thresholds). Numbers in the prototype are synthetic.

## Owner change request: submit by hand (2026-12-28)

Requested by the Owner in review. Shown in the prototype; recorded as G-077.

- Taps stay on the device until the person presses **Submit**, so that history is not filled with small entries.
- A typed number is submitted at once, to the group shown, and leaves the tapped count waiting (second Owner change, 2026-12-28).
- One Submit makes one history entry for each day counted, so days stay correct. The group chosen at Submit applies to all of it.
- Only a submitted and accepted count appears in totals, the group total, or keeps an account active (G-054).

It affects later work:

- #28 closes a tap batch after a time window (`COALESCE_WINDOW`). This replaces that rule.
- A count held too long could pass `MAX_OP_AGE` (#57) and be refused. A rule or a reminder is needed (D15).
- An unsubmitted count is lost if browser storage is cleared (D16).

| # | Question | Proposed default |
|---|---|---|
| D15 | What happens to a count not submitted for a long time? | Show its age and remind the person on the Count screen before the limit |
| D16 | Is it acceptable that clearing browser storage loses an unsubmitted count? | Yes, and say so beside the count |
| D17 | Must tapped and added numbers stay separate entries? | Answered: yes, a typed number is submitted on its own |

## Owner change request: Salawat artwork and theme (2026-12-28)

The Owner supplied the artwork and asked for it to be used, with its colours, in light and dark. Recorded as G-078. This answers D10 for the prototype.

- The artwork is shown as an image, cropped and resized only, so the Arabic is never retyped. Full artwork on the welcome and Home screens; the Arabic lines and translation on Count.
- The English meaning in the artwork is repeated as the image's text description.
- Colours come from the artwork: cream, green, gold and brown. Appearance follows the device unless the person chooses Light or Dark; the prototype does not remember the choice.
- Before the product is built: supply the Arabic as approved text as well, so it can be resized and read aloud; confirm the right to use the artwork; decide whether to keep a transliteration.

## Owner change request: count from a group (2026-12-28)

The group page has **Count for this group**, which opens Count with that group selected (`#count.<group>`). The choice can still be changed there. If the group notice has not been accepted, it is shown first.

## Owner change request: branding (2026-12-28)

Every screen has a header with the name **Global Salawat** and a small mark cropped from the mosque in the Owner's artwork. No logo was supplied, so this mark and lettering are a proposal.

## Owner change request: WhatsApp sharing (2026-12-28)

Only daily totals are shared, never a single batch. **Simulated: nothing is sent.**

- Count, **Share my count by WhatsApp**: a message with the person's saved total for today. It submits nothing; a tapped count not yet submitted is left out, and the person is told.
- Group page, **Share today's total on WhatsApp**: a message with the group's name and its total for today, all members together.

Reading "the daily count for groups" as the group's combined total is the Builder's interpretation, to be confirmed. When only one person has counted that day, in a group of any size, the total is that person's count, and two shares can be compared. Sharing takes it outside the group (G-053 boundaries to check). The screens now say so.

Before the product is built, sharing to WhatsApp needs a decision: it is an outside service, and it tells that service and the recipients about a person's recitation (AGENTS rule 8).

## Owner change request: invite by WhatsApp (2026-12-28)

The invitation card has **Invite by WhatsApp**, offered to those who may invite. It previews a message with the group's name and the invitation link. **Simulated: nothing is sent and the link is not real.** A forwarded message lets others join until the link is revoked, so link expiry (#42, G-052) matters more.

## Decision log

The Owner accepted the prototype as the design baseline on 2026-12-28: G-076 to G-079. Text above that calls items proposals still applies to anything those rows leave open.

## Update after the independent check (2026-12-28)

- **Groups:** the Owner moved private groups to the release after the first ([tracker #3](https://github.com/kamilshah/global-salawat-web-app/issues/3#issuecomment-8133703900)). The group screens here, including group sharing and invitations, are design for that following release.
- **Accepted defaults:** the same tracker records the Owner accepting D1, D2, D3, D4, D14, D15, D16 and D17. D15 (age of an unsubmitted count, with a reminder) and D16 (warning that clearing browser data loses it) are now shown. D17 allowed one mixed entry; the later change submits a typed number on its own.
- Journey 2 now reads: tap, Submit, waiting, saved. The Count screen also has WhatsApp sharing.
