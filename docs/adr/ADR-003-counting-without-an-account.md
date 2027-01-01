# ADR-003: Counting without an account

**Status:** Proposed. Only the Owner's merge accepts it. It approves no real person, live value, final wording, deployment or spend.
**Date:** 1 January 2027
**Issue:** #202. **Decision:** G-102.

## Context
Today every count belongs to an account, with its time and date ([ADR-002](ADR-002-core-counting-model.md)). The Owner decided on 1 January 2027 that counting needs no account, that history is not important, and that signing in is for people who join a group (G-102). The pilot starts with groups off.

Counting outside groups has no account, name, zone or dated history here, so for those counts this ADR replaces ADR-002. Everything else in ADR-002 stays.

This ADR covers counting outside groups. How a group keeps one total a month in place of dated counts, and how sign-in is asked only on joining, need an ADR of their own. Until then counting for a group works as in ADR-002.

## Options considered
| Option | Why not chosen |
|---|---|
| A hidden account for each phone | It is still a record of one person's counts over time |
| A database of its own | A group count and the shared total could no longer be stored in one transaction, so a count could be lost or added twice |
| History by day on the phone | The Owner does not need it, and it is lost with the phone |
| Keeping the codes for ever | A growing record of when something was counted |
| Counting an old retry as new | It could count twice without anybody knowing (hard rule 7) |

## Decision

### What is sent and kept
| Where | What |
|---|---|
| Phone | Counts not yet sent, today's number and its date, the running total, the codes that can still be undone with their units and day, that the person confirmed being 18 or over, and which version of the words they agreed to |
| Request to add | `code` (a random version 4 UUID), `units`, and `tried_for`: whole minutes since the first try that may have arrived, 0 if there is none (see "Counted once", 4) |
| Request to undo | `code` |
| Server, for each code | The SHA-256 of the code, the units, the month it was added to, the number of the running publication period, whether it was undone, and when it expires, rounded up to the hour |
| Server, for good | The counters of ADR-002 TD-07, and how many separate submissions came in since the shared total last changed. They say how much, never who |

The request carries no name, account, date, time zone or group. A browser adds the cookies of the site by itself, such as the access code of the test site or the sign-in of a group member. The server reads no account from them for these requests, and stores and logs nothing of them. The code is new for each submission, so two submissions can't be linked by it. The expiry tells for about a day in which hour a number came in, but not from whom.

### Counted once
1. Adding a number stores its code and moves the counters in one transaction, by a trigger, as for the ledger. The month is the server's when it adds, in UTC, and is kept with the code. In it `accepted_units`, `gross_units` and `pool_units` go up by the units, and `accepted_rows` and `pool_rows` by 1; `gross_added_units` of the global counter goes up too. `pool_*` already means "of nobody in particular", so invariants I3, I5, I6 and I7 stay as they are.
2. The code is looked up first, before the age of the retry. The same code with the same units gives the first answer again and changes nothing, or "undone" if it was undone since. With other units it is refused.
3. If the code is not there, the server refuses an add whose `tried_for` is over the longest retry time. A code is kept longer than that time, so a retry either meets its code or is refused. It is never counted as new.
4. The phone notes the first try before it sends. If the server clearly says that it did not count it, such as for a limit, and no other try of it is unanswered or still under way, also in another tab, the phone takes the note away again. So what was surely never counted can wait for any length of time and is never refused for its age. What was tried and got no answer in time is shown as "may have been counted", and is never sent again. The person either adds it to the two numbers on this phone, or removes it and the numbers stay. Neither sends anything, so the shared total can miss it but never gets it twice.

**What remains:** a phone whose clock goes back, or a changed app, can have a number counted again. G-065 accepts this for self-reported counts, subject to limits.

### Undo
Only the whole submission can be undone, and only by its code. It is taken from the month that it was added to, also when that month is over: `accepted_units` and `pool_units` go down by the units, `corrected_units` goes up in the month and the global counter, and `accepted_rows` and `pool_rows` go up by 1, as for a correction.

- The phone offers it only for a submission that the server confirmed. So an undo can't come before its add.
- A repeat gives the same answer, "undone", and changes nothing.
- A code that the server doesn't have, or that has expired, gets an answer of its own: "can no longer be undone". It is never shown as undone and the numbers on the phone stay. If an earlier undo got no answer, the phone says that it can't tell.
- The code stays until it expires. A late copy of the add that arrives after the undo is answered "undone" and not counted.

After that the number can't be taken back. This replaces corrections until the end of the month for counts outside groups.

### Two numbers on the phone
Today's number and the running total change in the same transaction that takes a saved submission out of the queue, and go down once an undo is confirmed. "Today" is the date of the phone when the number was entered. The phone keeps that day with each code that can still be undone: an undo lowers today's number only if the submission was of today, and the running total always. Neither goes below 0. Numbers of earlier days are not kept. A person can set the running total by hand, such as on a new phone; nothing is sent.

### Limits
- A cap for each submission. The phone refuses a larger number before it is saved, as it could never be sent.
- A ceiling for all additions without an account in 24 hours, worked out from the codes still held. As ends are rounded up, a number counts towards it for 24 to 25 hours, never less. The database enforces it. What was undone still counts towards it, or adding and undoing would have no limit. Somebody can fill it on purpose, and then nobody's numbers are added until it frees up; they wait on the phones.
- A limit on repeated sending, by internet address. It is used by the host's limiter for the moment and is never stored or logged by the app. People who share an address share the limit, so it must be generous.

What is refused for the ceiling or for repeated sending stays on the phone and is tried later. These limits reduce false counts and can't prevent them.

### The shared total
It is rounded and changes at most once a day. The app can't tell how many people took part, so the rule "enough different people" can't be applied to these counts. In its place, a number of separate submissions that were not undone must have come in since the last change. An undo lowers that number only if its submission came in since the last change too. One person can reach that number alone.

Once groups open, counts with an account go into the same total. If any of them, or a correction of one, came in since the last change, both rules must be met: enough submissions, and enough different accounts as today. So five submissions of one person never publish what one group member counted. Until both are met the total waits.

This weakens the least number of people of G-048 for counts without an account. What it can reveal is tested in #180 before real people; #180 asks for a least number of people today and needs to cover this rule too.

### Clear-out and restore
The timer deletes expired codes in small steps. That moves no counter. Database backups hold a deleted code until they expire. After a restore, what was counted since the copy is missing from the shared total, and phones don't send it again. An undo since the copy is lost too: the number counts again, while the phone shows it as undone.

### Adults only, and agreeing
The app is for people of 18 and over (G-051). Somebody who only counts has no sign-up, so the first screen asks for the confirmation, and only the phone notes it. On the same screen, with a tick of its own, the person agrees to send their counts to the shared total. The phone notes the version of the words, and asks again when they change. Without both ticks nothing can be counted or sent, except an undo, which always works. The server is told of neither. It could check the version of the words with each number without keeping it, which would also stop an old open copy of the app after the words change; #170 should weigh that. Somebody in a group who also counts outside it has two agreements, and taking back one doesn't take back the other. That is for the group ADR.

Taking it back is "Clear this phone": everything there goes, nothing is sent any more, and the first screen comes back. What was counted before stays in the shared total, as nobody can tell which part it is; for about a day a number can still be undone first. G-092, which keeps each agreement on the server, stays as it is for accounts. Whether a note on the phone is enough is for the Owner and the assessment in #170.

### Values
All live values are `[TBD]`. For the test site only: 1,000 for each submission, 24 hours for retries and undo, 26 hours for a code (rounded up to the hour), 50,000 for the 24-hour ceiling, one change a day, a step of 100, and 5 submissions.

### Switch
One setting turns this on, and only the value `on` does. Where it is off, the app works as today.

## Consequences
- A lost phone or cleared browser loses that person's numbers, and nobody can restore them.
- Two devices show two running totals. The shared total counts both.
- History, corrections by day and the display name are not shown to somebody who only counts.
- The app has two ways of counting until groups change too.
- Not anonymous by claim: an internet address still reaches the server with each request. The assessment in #170 decides how that is treated.
- The migration takes the next free number when it is merged. 0016 is taken since #167 was merged, and the pull requests that build on it hold 0017 to 0021 today, so whichever is merged later is renumbered.

## How it is tested
Each rule above gets a test that fails without it: a repeat, a lost answer, a number refused for a limit for longer than the retry time, a repeat at, before and after the time limit, a second undo, an undo in the next month, an undo after midnight, an undo of an unknown code, a late copy of an add that arrives after its undo, a shared total with both kinds of counts, two requests at once, two tabs of which one is refused and one gets no answer, the ceiling, the clear-out with unchanged totals, and a request in which anything personal is refused. Invariants I3 and I6 are checked after each of them. D1 runs the same tests as local SQLite.
