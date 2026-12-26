# Cost and scale assessment

**Phase 1 restart baseline, document 5 of 7.** Labels are defined in PROJECT_HISTORY.md.

**Read this first.** Figures are labelled as measured facts, **[Assumption]** or Owner decision (see section 4 for how). Every volume below is an **[Assumption]**: the project has no users, no usage data and no target. Provider prices and limits are taken from ADR-001 and the reviews in this repository, plus the reviewer's recollection, and are all **[unverified]** because the provider documentation host was not reachable from this session. Verify each against a primary source before any decision (issue 11). The model is a planning aid, not a forecast. No paid service is proposed for adoption here; where a paid plan is mentioned, it is a trigger for an Owner decision.

## 1. Provider limits used

| Item | Value used | Source |
|---|---|---|
| Workers Free: requests a day | 100,000 | ADR-001 |
| Workers Free: CPU per request | 10 ms | ADR-001 |
| D1 Free: rows written a day | 100,000 | ADR review item 7 (cites D1 pricing) |
| D1 Free: rows read a day | 5,000,000 | Recollection by the Builder, **[unverified]** by the Builder. A Checker session reports (26 December, not re-read by the Builder) that Cloudflare's official documentation source on GitHub (`cloudflare/cloudflare-docs`, production branch) gives Free: 5 million rows read and 100,000 written a day and 500 MB a database; Paid: 25 billion read and 50 million written a month, $1.00 per million written, 10 GB a database; Time Travel 7 days (Free) and 30 days (Paid). Record the page and date from a primary read before any decision rests on it (issue 11) |
| D1 Free: database size | 500 MB | ADR-001 (36 MB for 5,000 saves a day over 31 days, 234 bytes an entry) |
| Workers Paid | $5 a month base; 10 million requests and 30 million CPU ms included; overage $0.30 per million requests, $0.02 per million CPU ms | ADR-001 gives the $5; the rest is recollection **[unverified]** |
| D1 Paid | 50 million rows written and 25 billion read a month included; writes $1 per million beyond; 10 GB per database | Recollection **[unverified]** |
| Email, Resend Free | 100 a day, 3,000 a month | Issue 2 comment (cites Resend) |
| Email, next tier | About $20 a month for 50,000 | Recollection **[unverified]** |
| Domain | About £10 a year | ADR-001 |

**Measured in the prototype (local, synthetic):** rows written per save: 6 personal, 8 with a group, 0 for a retry; rows read to load totals: 8. The model's 27 rows read per active user a day (section 2) is **not** derived from these measurements and has not been reconciled with them; treat it as an assumption to re-derive (the Checker's counts for a listing also differed between two runs, 155 and 187). Source: ADR review item 7 (`2290d75`). Measured on Cloudflare: save 3 ms CPU, totals 3 ms, Google callback 23 ms (single readings, ADR-001).

## 2. Three different populations

Do not mix these. Costs follow **requests and writes**, which follow **active users and saves**, not registrations.

| Term | Definition used |
|---|---|
| Registered users | Accounts created. Affects storage and the email bill only |
| Daily active users (DAU) | Opened the app that day. Base case **10 per cent** of registered; Ramadan peak case **25 per cent** |
| Contribution volume | Saves (batched submissions) and units (recitations). Base: 3 saves a day per active user, 300 units a day per active user |

Per active user and day, the model uses 2 app opens at 3 requests each (session check, totals, public total) plus 3 saves = **9 requests**; **20 rows written** (3 saves at 6, an assumption carried over from the prototype: the recommended ledger design, with a ledger row, counters and a unique key index, is likely to write more, because each index adds a written row, so the write cliff below may be optimistic; plus 2 for daily session renewal, which is a G-016-style assumption; without renewal it is 18 rows and the write limit moves from about 5,000 to about 5,560 active users); **27 rows read [Assumption, not derived from a measurement]**; **4 ms CPU a request**. It assumes taps are batched into saves, as the prototype did; one request per tap, at 300 taps per active user, would take requests from 9 to about 306 per active user a day (about 34 times) and is rejected.

## 3. Results: free-tier use per day

Percent of the free limit. Over 100 per cent means the free plan fails.

### Base case (10 per cent active)

| Registered | Active | Requests | % of 100k | D1 rows written | % of 100k | D1 rows read (27 each) | % of 5M | Saves a day | Units a day | Peak saves a second |
|---|---|---|---|---|---|---|---|---|---|---|
| 1,000 | 100 | 900 | 1 | 2,000 | 2 | 2,700 | under 1 | 300 | 30 thousand | 0.01 |
| 10,000 | 1,000 | 9,000 | 9 | 20,000 | 20 | 27,000 | under 1 | 3,000 | 300 thousand | 0.12 |
| 100,000 | 10,000 | 90,000 | 90 | 200,000 | **200** | 270,000 | 5 | 30,000 | 3 million | 1.3 |
| 1,000,000 | 100,000 | 900,000 | **900** | 2,000,000 | **2,000** | 2,700,000 | 54 | 300,000 | 30 million | 12.5 |

### Ramadan peak (25 per cent active)

| Registered | Active | Requests | % of 100k | D1 rows written | % of 100k | D1 rows read (27 each) | % of 5M | Saves a day | Units a day | Peak saves a second |
|---|---|---|---|---|---|---|---|---|---|---|
| 1,000 | 250 | 2,250 | 2 | 5,000 | 5 | 6,750 | under 1 | 750 | 75 thousand | 0.03 |
| 10,000 | 2,500 | 22,500 | 22 | 50,000 | 50 | 67,500 | 1 | 7,500 | 750 thousand | 0.3 |
| 100,000 | 25,000 | 225,000 | **225** | 500,000 | **500** | 675,000 | 14 | 75,000 | 7.5 million | 3.1 |
| 1,000,000 | 250,000 | 2,250,000 | **2,250** | 5,000,000 | **5,000** | 6,750,000 | **135** | 750,000 | 75 million | 31 |

Peak saves a second assumes 15 per cent of a day's saves fall in the busiest hour. Prayer-time and post-taraweeh spikes could double it. A save here is one batch.

**What these say**

- **Writes bind first, then requests.** On the free plan, D1 writes run out at about **5,000 active users** (roughly 50,000 registered at 10 per cent; about 20,000 at the Ramadan peak). Requests run out at about **11,000 active users**.
- **Rows read** (under the model's own assumptions: 27 per active user a day against an unverified 5,000,000 a day) run out at about **185,000 active users**. At the 25 per cent Ramadan active share that is about **740,000 registered users** (250,000 active would need 6,750,000 rows, 135 per cent of the allowance); at the 10 per cent base share it is about **1,850,000** registered. Reads are therefore not the first limit (writes and requests bind much earlier), but they **are** a limit inside the range modelled, and the earlier statement that they were not a constraint at a million registered users was wrong. The 27 rows figure and the 5,000,000 limit are both unverified, so this threshold is only as good as they are.
- **Storage:** 31 days of entries at 234 bytes: about 2 MB (1,000), 22 MB (10,000), 218 MB (100,000), 2.2 GB (1 million) in the base case, and about 2.5 times that at peak. The 500 MB free database limit would be crossed near **100,000 registered at the Ramadan peak**. Monthly roll-ups are small.
- **The CPU limit is a quality problem, not a volume problem.** If a sign-in costs 23 ms every time, the free plan's 10 ms limit is exceeded at any volume. Everything else in the first table is irrelevant until that is resolved.
- **Concurrency:** 31 saves a second at a million registered users on one database is plausible but unproven. It needs a load test (issues 13 and 14).

## 4. Registration and email

Email sign-in links are a separate limit. The model assumes the busiest sign-up day brings **5 per cent** of the user base.

| Registered | Sign-up emails on the busiest day | Against 100 a day | Month to onboard all | Against 3,000 a month |
|---|---|---|---|---|
| 1,000 | 50 | Within | 1,000 | Within |
| 10,000 | 500 | **Over** | 10,000 | **Over** |
| 100,000 | 5,000 | **Over** | 100,000 | **Over** |
| 1,000,000 | 50,000 | **Over** | 1,000,000 | **Over** |

Returning sign-ins and lost-link retries add to this. **Session policy.** G-016 (stay signed in until the person signs out; the prototype used a 400-day session) is **[Agreed]** on an unmerged branch, and the Owner confirmed in the Builder's session on 26 December 2026, in reply to a direct question, that G-016 stands ("yes"). It is not yet re-recorded on `main`. G-016 as recorded keeps the cookie for 400 days at most, renewed when the app is opened, so a shorter or non-renewing session would need a new decision superseding it. How G-016 is implemented and the shared-device risk (S8) are still to be specified. The scenarios below are for information: they show the email cost of other lengths, they are not a recommendation, and this document does not rely on the session policy to make the free email limit work.

### Returning sign-in emails by session length

Separate the three kinds of statement:

- **Measured:** nothing on Cloudflare. No email flow was measured there; a local throwaway prototype of emailed-link sign-in worked (ADR-001).
- **Assumptions [Assumption]:** the active user is active throughout the month (an **upper bound** per person); 30 per cent of registered users are active in a month; in the fixed-length rows each session lasts a fixed number of days from sign-in and does not renew on use (the last row models G-016 as recorded, which renews on use); a further 5 per cent of active users sign in again each month for other reasons (new device, cleared browser, lost link). Sign-up emails are excluded and come on top.
- **Owner decisions:** the session length itself, and whether email is the only route. Neither is made here.
- **Authentication demand beyond email:** the base model's sign-in cost is the session check on each app open (counted in the 9 requests) and, if sessions renew, 2 rows written a day per active user. A sign-in itself costs one request, a few rows written and unmeasured CPU (the prototype's Google callback was one reading of 23 ms). The scenario table is also the sign-in count for each session length: 10,000 registered users at 30-day sessions is about 3,150 sign-ins a month, about 100 a day. Multiply by the per-sign-in cost once measured (issue 12).

Formula, for the **fixed-length rows only**: monthly returning emails = registered x 0.30 x (30 / session days + 0.05). The renewing G-016 row is just the 0.05 term: registered x 0.30 x 0.05.

| Session length | 10,000 registered | % of 3,000 a month | 100,000 registered | % of 3,000 a month |
|---|---|---|---|---|
| 7 days | 13,007 | 434 | 130,071 | 4,336 |
| 30 days | 3,150 | 105 | 31,500 | 1,050 |
| 90 days | 1,150 | 38 | 11,500 | 383 |
| 180 days | 650 | 22 | 6,500 | 217 |
| 400 days, **fixed** (not renewed) | 375 | 12 | 3,750 | 125 |
| **G-016 as recorded: 400 days, renewed each time the app is opened** | 150 | 5 | 1,500 | 50 |

**What this shows.** Under these assumptions and **fixed** (non-renewing) sessions, the free email allowance covers returning sign-ins for 10,000 registered users only if sessions last somewhat longer than 30 days (30 days gives 105 per cent), and it does not cover returning sign-ins at 100,000 registered users at any fixed length shown. Under G-016 **as recorded** (renewed whenever the app is opened) an active person rarely signs in again, so returning sign-ins are mainly the 5 per cent "other reasons" case (150 and 1,500 a month, 5 and 50 per cent of the allowance); sign-up emails, which are excluded here, then dominate the email demand. The result is sensitive to the assumed share of active users and to the 5 per cent figure. Shorter sessions are safer on shared devices and cost more email; that trade-off is an Owner and security decision, to be made on the security evidence, with the email plan, a second sign-in method or an invitation-limited pilot as the levers for cost. Daily peaks (for example a launch to a mailing list) are not modelled here.

**[Rec]** For an email-first product the **email limit, not Cloudflare, is the first paid trigger**, at about 100 sign-ups a day or 3,000 in a month, which is a modest launch. Plan for either a paid email plan, a second sign-in method, or a pilot that is invitation-limited. A Ramadan launch to a community mailing list could pass the daily limit in one hour.

## 5. Indicative monthly operating cost if paid plans are used

Assumes Workers Paid and D1 Paid, taps batched, no extra services. **[unverified]** prices.

| Registered | Base case | Ramadan peak case | Notes |
|---|---|---|---|
| 1,000 | $5 | $5 | Plan fee only; free plan would work for traffic but not for sign-in CPU |
| 10,000 | $5 | $5 | Plus email plan if all sign up in a month |
| 100,000 | $5 | $5 | Included allowances cover requests and writes in this model |
| 1,000,000 | about $22 | about $127 | Writes dominate; reads exceed the free allowance at peak but fall far inside the paid allowance (both **[unverified]**); plus email (see below) |

Add: email provider about $0 to $20 a month to 100,000 users; $20 to $100 or more a month at a million, depending on volume and tier; domain about £10 a year; the data protection fee **[unverified]**, if it applies (L13); legal and privacy advice, a one-off **[Unresolved]** cost not estimated here; time for monitoring and support, which is the real cost at scale.

**Conclusion [Rec]:** infrastructure for the intended architecture is cheap at every scale modelled, with a single-digit-pounds floor once the free plan is outgrown. The cost that matters is not hosting. It is **free-tier cliffs** (a hard stop, not a bill), **email**, **legal and privacy work**, and **the Owner's time** on support and incidents.

## 6. Bottlenecks and paid-service triggers

| Trigger | Occurs at (base case, registered) | Behaviour on the free plan | Response |
|---|---|---|---|
| Sign-in CPU above 10 ms | Any volume | Possible request failures; one reading so far | Measure ten or more readings; likely adopt Workers Paid ($5) |
| Email 100 a day (3,000 a month) | About 3,000 sign-ups a month if spread evenly, and much sooner if a launch spike brings 100 in a day | Sign-in links stop | Paid email plan, Google alongside, or invite-only pilot |
| D1 writes 100,000 a day | About 50,000 (20,000 at Ramadan peak) | Writes fail until the daily reset | Paid plan; reduce rows per save; fewer session writes |
| Requests 100,000 a day | About 110,000 (45,000 at peak) | Requests fail | Paid plan; cache the public total at the edge |
| D1 rows read 5,000,000 a day | About 1,850,000 (740,000 at peak) | Reads fail until the daily reset | Paid plan; cache the public total; fewer rows per read. Figures **[unverified]** |
| D1 size 500 MB | About 230,000 (100,000 at peak) | Writes fail | Paid plan; aggregate sooner (G-005 does this, subject to the deletion and anonymisation design in TECHNICAL_LEARNINGS.md) |
| Single-database write rate | Unknown, perhaps tens a second | Slow writes, timeouts | Load test; coalesce writes |
| Abuse traffic | Any | Anonymous requests spend quota and starve real users | Edge rate limit; cache; caps |

**Failure behaviour matters as much as price.** When a free limit is reached, requests fail until reset. For a counting app that is tolerable only if the offline queue holds counts and retries safely. It is not tolerable on the day of a launch.

## 7. Sensitivities

- Doubling saves per user doubles D1 writes and storage but not email.
- Dropping rows written per save from 6 to 3 (fewer indexes, simpler ledger) roughly halves the write curve and moves the write cliff from about 5,000 to about 9,000 active users.
- Making the session renewal weekly instead of daily saves about 2 of the 20 writes a day; no renewal at all saves the 2 (see section 2).
- One request per tap (about 306 requests and about 1,800 rows written per active user a day, at 6 rows per save, 1,802 with session renewal) would exceed the free write limit at about 55 active users and the free request limit at about 327. Batching is a hard requirement.
- Retention: if individual entries are kept for a year instead of a month, 100,000 registered users would need about 2.6 GB.

## 8. Assumptions and gaps

- No data on real engagement. Community apps spike around the start of Ramadan and the last ten nights, and drop after. A launch to existing WhatsApp communities could produce a first-hour burst of a size this model does not capture.
- Cloudflare's per-request CPU for the new design is unmeasured. Better Auth's email flow is unmeasured. Row counts are from a local run.
- Provider prices and limits may have changed. Verify under issue 11.
- Support, moderation and legal costs are excluded.

## 9. Open questions for the Owner

Whether a paid plan or paid email is acceptable if evidence shows the free tier is not enough (OD-R13); a target size for the pilot (OD-R19); whether an invitation-limited pilot is acceptable; and the session length, which is a security and product decision independent of cost (OD-R27).
