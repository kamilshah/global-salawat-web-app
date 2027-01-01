# ADR-003: Counting without an account

**Status:** Proposed. Only the Owner's merge accepts it. It approves no real person, live value, final wording, deployment or spend.
**Date:** 1 January 2027
**Issue:** #202. **Decision:** G-102.

## Context
Today every count belongs to an account, with its time and date ([ADR-002](ADR-002-core-counting-model.md)). The Owner decided on 1 January 2027 that counting needs no account, that history is not important, and that signing in is for people who join a group (G-102). The pilot starts with groups off.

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
| Phone | Counts not yet sent, today's number, the running total, and the codes that can still be undone |
| Request to add | `code` (a random version 4 UUID), `units`, and `tried_for`: whole minutes since this phone first tried to send it, 0 the first time |
| Request to undo | `code` |
| Server, for each code | The SHA-256 of the code, the units, whether it was undone, and when it expires |
| Server, for good | The counters of ADR-002 TD-07. They say how much, never who |

The request carries no name, account, date, time zone or group, and the app sends no sign-in with it. The server takes no account from it even if there is one. The code is new for each submission, so two submissions can't be linked by it.

### Counted once
1. Adding a number stores its code and moves the counters in one transaction, by a trigger, as for the ledger. The units go to the month's `pool_units`, which already means "of nobody in particular", so invariants I3, I5 and I7 stay as they are. The month is the server's, in UTC.
2. The same code with the same units gives the first answer again and changes nothing. With other units it is refused.
3. The server refuses an add whose `tried_for` is over the longest retry time. A code is kept longer than that time, so a retry either meets its code or is refused. It is never counted as new.
4. The phone notes the first try before it sends. What was never tried can wait for any length of time, as it was surely never counted. What was tried and got no answer in time is shown as "may have been counted", and the person decides.

**What remains:** a phone whose clock goes back, or a changed app, can have a number counted again. G-065 accepts this for self-reported counts, subject to limits.

### Undo
Only the whole submission can be undone, and only by its code. It adds the units to `corrected_units`, once. The code stays until it expires, so that a late copy of the add is not counted after an undo. After that the number can't be taken back. This replaces corrections until the end of the month for counts outside groups.

### Two numbers on the phone
Today's number and the running total change in the same transaction that takes a saved submission out of the queue, and go down with an undo. "Today" is the date of the phone when the number was entered. Numbers of earlier days are not kept. A person can set the running total by hand, such as on a new phone; nothing is sent.

### Limits
- A cap for each submission.
- A ceiling for all additions without an account in 24 hours, worked out from the codes still held. The database enforces it.
- A limit on repeated sending, by internet address. It is used by the host's limiter for the moment and is never stored or logged by the app. People who share an address share the limit, so it must be generous.

What is refused for a limit stays on the phone and is tried later. These limits reduce false counts and can't prevent them.

### The shared total
It is rounded and changes at most once a day. The app can't tell how many people took part, so the rule "enough different people" can't be applied to these counts. In its place, a number of separate submissions must have come in since the last change. One person can reach that number alone. What this can reveal is tested in #180 before real people.

### Clear-out and restore
The timer deletes expired codes in small steps. That moves no counter. Database backups hold a deleted code until they expire. After a restore, what was counted since the copy is missing from the shared total, and phones don't send it again.

### Values
All live values are `[TBD]`. For the test site only: 1,000 for each submission, 24 hours for retries and undo, 26 hours for a code, 50,000 for the 24-hour ceiling, one change a day, a step of 100, and 5 submissions.

### Switch
One setting turns this on, and only the value `on` does. Where it is off, the app works as today.

## Consequences
- A lost phone or cleared browser loses that person's numbers, and nobody can restore them.
- Two devices show two running totals. The shared total counts both.
- History, corrections by day and the display name are not shown to somebody who only counts.
- The app has two ways of counting until groups change too.
- Not anonymous by claim: an internet address still reaches the server with each request. The assessment in #170 decides how that is treated.
- The migration takes the next free number when it is merged. #167, and the pull requests that build on it, hold 0016 to 0021 today, so whichever is merged later is renumbered.

## How it is tested
Each rule above gets a test that fails without it: a repeat, a lost answer, a repeat at, before and after the time limit, a second undo, an add after its undo, two requests at once, the ceiling, the clear-out with unchanged totals, and a request in which anything personal is refused. Invariant I3 is checked after each of them. D1 runs the same tests as local SQLite.
