# ADR-001: Hosting and tech stack

> **Record of a retired trial (ported 26 December 2026).** This ADR and its architecture review were written for the closed Cloudflare trial on the branch `claude/small-test` (the architecture review section was added on `claude/adr-001-review`; this text was copied from that branch at `619a48d`), which the Owner has retired without merging. Treat all of it as **Proposed evidence, not an approved decision**. G-numbers below (G-003 to G-018) are recorded only on unmerged branches, not in the decision log on `main`. Paths such as the brief, source code, migrations and setup guide exist only on those branches. The Owner reports the trial Worker and database were deleted (unverified). Review of this text by Checker sessions (Claude models, reports not published in the repository) found these corrections, which are **not** yet applied to the text below: the CPU measurement (23 ms) is a single reading with no raw evidence in the repository; the review omits an unexplained 44 ms P99; "Retried save: 5 reads" is the group case (personal is 2); the sign-in limiter finding, the deletion race and the migration failure were reproduced locally by the Checker, not on Cloudflare. Also unverified: all WhatsApp claims ("Do this", "Not suitable", "cannot count"), prices, provider limits and the cost figures (the alternatives are not costed). ADR-002 and ADR-003, named at the end, were planned for the old trial and may be renumbered after the restart.

**Status:** Proposed; **not approved**. The retired trial was allowed as a small test (G-012, recorded only on unmerged branches)
**Date:** 24 December 2026

## Context
Salawat counting for WhatsApp groups (`claude/small-test:docs/product/BRIEF.md`), at the lowest running cost. Sign-in is by Google or an emailed link (G-003). Users' data is religious data about identifiable people.

## Options considered
| Option | Cost | Main limit |
|---|---|---|
| **Cloudflare Workers, static assets and D1** | £0 | 100,000 API requests a day; 10 ms CPU each |
| Firebase | £0 until billing is added | Only 5 sign-in link emails a day without a billing account |
| Supabase | £0 | Free projects pause after a week without activity (search result, not checked on an official page) |

## Decision (proposed)
| Part | Choice |
|---|---|
| App | A web app people add to their home screen (PWA), so no app store fees |
| Front end | React and Vite, served as static files |
| API | A small Cloudflare Worker using Hono, in TypeScript |
| Database | D1, created with the `eu` jurisdiction (this cannot be changed later) |
| Sign-in | The open-source Better Auth library, for Google and emailed links [verify on D1 and the 10 ms limit] |
| Sign-in email | Resend free plan: 100 a day, 3,000 a month [verify] |

A static app and small API should fit the free CPU limit more easily than server-rendered pages. The dependencies above need the Owner's approval.

## Running cost
| Item | Cost |
|---|---|
| Hosting and database | £0 |
| Sign-in email | £0 within the free plan |
| Domain name | About £10 a year [verify] |

**When it would cost money:** beyond the free limits, Workers Paid starts at $5 a month. It also allows Cloudflare's own email sending, with 3,000 emails a month included.

## Staying within the limits
- Static files are free and do not count towards the daily requests.
- Taps are counted on the phone and saved in batches, not one request per tap. This also works offline. Each batch has an ID so a retry is not counted twice.
- Totals are stored as running sums, not recalculated from every entry.
- Sign-ins last a long time, and Google is offered first, so fewer emails are sent.
- The daily email limit is the one most likely to be hit, for example when a large group joins on one day.

## Retention and storage (G-005)
A daily scheduled job adds entries older than 31 days into monthly totals and deletes them. The job needs the Owner's approval, as any schedule does.

At 5,000 saves a day, 31 days of entries is about 36 MB of the free 500 MB database, using 234 bytes an entry. Without the job it would fill in about a year.

## Prototype results
A throwaway local prototype, 24 December 2026. Nothing was deployed and no real email or Google sign-in was used.

| Check | Result |
|---|---|
| Better Auth on D1 | Tables created; emailed-link sign-in worked; Google redirect built |
| 500 saves at once | Totals correct; a retried save was not counted twice |
| Rows written per save | 7. Deleting old entries adds more, so allow about 10, or 10,000 saves a day on the free plan [verify] |
| 10 ms CPU limit | **Not proven.** A save took about 5 ms after subtracting local overhead; sign-in looks closer to the limit. Test on a deployed Worker before building further |

**Also needed:** rate limiting and a bot check on sign-in links, so nobody can use up the day's emails.

## Results on Cloudflare
The closed test on the free plan, 24 December 2026, about 35 requests from one person.

| Request | CPU time | Readings | Free limit 10 ms |
|---|---|---|---|
| Save a count | 3 ms | 1 | Within |
| Load totals | 3 ms | 1 | Within |
| Google sign-in callback | 23 ms | 1 | **Over**; the request succeeded |

The dashboard showed a CPU P99 of 44 ms and no errors. The request behind the 44 ms was not identified. Sign-in going over the limit has not caused a failure, but that is not guaranteed.

## WhatsApp
| Approach | Cost | Verdict |
|---|---|---|
| Invite link and "Share our total" button that opens WhatsApp with the message written | £0 | **Do this.** A person chooses the group and presses send [verify] |
| Official Groups API | Paid | Not suitable: reported limit of 8 people a group, and needs an Official Business Account |
| Bot using an unofficial library that reads or posts in groups | £0 | **Don't.** Reported to break WhatsApp's terms, with a risk of the number being banned; it would also read members' messages |
| Official API reminders to each person | About £0.016 a message in the UK; more if classed as marketing | Not for now. Needs a business account and collects phone numbers |

The WhatsApp facts come from third-party pages found on 24 December 2026. Meta's own pages could not be opened from the build environment, so check them before relying on this.

The app therefore cannot count what people type in the group. Members count in the app, and a group admin can enter the group's earlier total once.

## Open source
The project can be open source. The code would be public; users' data and secrets would not.
- **Licence (G-010, recorded only on an unmerged branch; `main` has no `LICENSE`, so no licence is in force):** AGPL-3.0 was proposed, so that anyone running a changed version must share their changes.
- A public repository can use GitHub's branch protection and rulesets on the free plan. Having the file is not enforcement: the audit on `main` found none enforced (F-C1).
- Written before the repository became public; the repository is now public. Before publishing: keep secrets out of the repository, and decide whether outside contributions are accepted.
- A licence does not cover the project's name or logo.

## Consequences
- £0 a month at small scale, with a clear $5 step.
- The free plan has no uptime promise, and requests fail once a daily limit is reached.

## Sources (checked 24 December 2026)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare email pricing](https://developers.cloudflare.com/email-service/platform/pricing/)
- [D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Firebase Auth limits](https://firebase.google.com/docs/auth/limits)
- Third party: [Resend pricing summary](https://www.turbostarter.dev/blog/resend-pricing), [Supabase pricing](https://supabase.com/pricing), [WhatsApp Groups API](https://kapso.com/blog/whatsapp-groups-api-state-2026), [UK message rates](https://everymessage.com/insights/whatsapp-message-types-and-pricing/), [unofficial libraries](https://wa.genuka.com/en/docs/compare/unofficial-whatsapp-apis)

## Architecture review, 26 December 2026

*Written by an AI (Claude, reviewer role) at the Owner's request. This is advice, not approval, and does not change the status or the decision above. The ADR's author was also a Claude session, so it is not a fully independent check.*

**Recommendation:** keep the platform (Workers, static assets, D1, Hono, React), but do not accept this ADR as written.

Reviewed at commit `5e50a0e`, then corrected after a second, separate Claude session checked it. Tests ran locally with synthetic data. Nothing was measured on Cloudflare.

### Issue #2 questions

| Question | Result | Evidence |
|---|---|---|
| Do Better Auth and D1 fit the 10 ms CPU limit? | FAIL | Google callback 23 ms in the results above, from one reading. The emailed link is not built |
| Is 100 sign-in emails a day enough, and are the limits current? | Limits PASS; sufficiency NOT TESTED | Resend Free is [100 a day and 3,000 a month](https://resend.com/docs/knowledge-base/resend-sending-limits). One large group joining could use a day's allowance |
| Are the WhatsApp conclusions right? | NOT TESTED | Meta's pages were not checked |
| Is D1 suitable for running totals with many saves at once? | NOT TESTED in this review | One transaction with an ID check is sound. The 500-save result above is local |
| Is there a cheaper or simpler option? | NOT TESTED | Alternatives are not costed |
| Are the data protection points adequate? | FAIL | No lawful basis, processors, transfers or backup retention. Account deletion is designed (G-015, G-017) |
| Licence | Decided on an unmerged branch (G-010); `main` has no `LICENSE` | Recorded as G-010 there, not in the log on `main`. Re-use rights for the image are still unconfirmed (G-018) |

### Findings

1. **High: there is no sign-in rate limit in the built app.** Better Auth turns its limiter on only when `NODE_ENV` is `production`, and nothing in the repository sets it. In the built bundle, run locally, ten sign-in starts in a row all returned 200. Each start writes to D1, so anonymous requests can use up the daily write allowance. The deployed test was not checked. Turning the limiter on alone is not enough: it would then put all users in one bucket, because it does not read the address header [Workers requests carry](https://better-auth.com/docs/guides/cloudflare) unless told to. Set both `rateLimit.enabled: true` and `advanced.ipAddress.ipAddressHeaders: ['cf-connecting-ip']`, then add shared storage or a Cloudflare rate limit, because the counter is [held in memory](https://better-auth.com/docs/concepts/rate-limit).
2. **High: the one sign-in CPU reading exceeds the free limit** (the request still succeeded). Recommended: budget for Workers Paid (about $5 a month), which needs the Owner's approval. Alternatives, both unmeasured: a smaller Google-only sign-in (we would own security-critical code) or an outside identity provider (another processor).
3. **Critical: the count model is not decided here.** Totals cannot be rebuilt after account deletion, and there is no rule for how long operation IDs are kept. A retry arriving after the planned purge would be counted again. A save is capped at 100,000, but there is no limit per person or over time. This needs its own ADR.
4. **High: the data location is narrower than it sounds.** The `eu` setting covers the database. [Workers anywhere can reach it](https://developers.cloudflare.com/d1/configuration/data-location/), so the privacy notice must not say data is only processed in the EU.
5. **High: described above but not built:** home-screen app and offline use, emailed-link sign-in, bot check on sign-in links, and the monthly aggregation and purge.
6. **High: not covered:** separate test and production environments; releases from `main`; migration history (the setup guide runs SQL by hand, so a later `migrations apply` is likely to fail); restore drill and export; behaviour when a quota is exhausted; monitoring; `Cache-Control` and security headers; caching of a public total.
7. **Low: rows written per save are lower than estimated.** Measured locally (clean-up writes come on top):

| Request | Rows read | Rows written |
|---|---|---|
| Personal save | 0 | 6 |
| Group save | 1 | 8 |
| Retried save | 5 | 0 |
| Load totals, one group | 8 | 0 |
| List last month (62 entries, 50 shown) | 187 | 0 |
| Remove an entry | 18 | 5 |

At [100,000 rows written a day](https://developers.cloudflare.com/d1/platform/pricing/), that is about 16,000 personal or 12,000 group saves, before sign-ins and clean-up.
8. **Medium: a save in flight during account deletion can leave a record for the deleted user.** Check the user and membership inside the write transaction. Deleting a group also leaves member totals whose keys contain user IDs.
9. **High: signing in to the test stores real names and email addresses.** The counts are test numbers and the setup guide asks for agreement, but G-012 says synthetic data and AGENTS.md rule 1 bars real user data in tests. The Owner should decide whether this is allowed.

### Suggested revision

- **ADR-001, platform:** add environments, releases, recovery, failure behaviour and the trigger for the paid plan.
- **ADR-002, sign-in:** method and rate limiting (session length is set by G-016). Google only for a pilot would change G-003 for that period, which is the Owner's decision.
- **ADR-003, counts:** operations ledger, derived totals, ID retention, corrections, deletion and reconciliation.

**Accept when:** CPU for every sign-in step is measured on Cloudflare with enough readings to show the spread; the rate limit is tested there; duplicate, retry, correction and deletion tests reconcile; a restore has worked; and the lawful basis, Article 9 condition, privacy notice and DPIA question are settled before real users.
