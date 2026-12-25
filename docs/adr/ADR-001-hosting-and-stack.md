# ADR-001: Hosting and tech stack

**Status:** Proposed; approved for a small test only (G-012)
**Date:** 24 December 2026

## Context
Salawat counting for WhatsApp groups (`docs/product/BRIEF.md`), at the lowest running cost. Sign-in is by Google or an emailed link (G-003). Users' data is religious data about identifiable people.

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
- **Licence (G-010):** AGPL-3.0, so anyone running a changed version must share their changes.
- A public repository also gets branch protection on GitHub's free plan.
- Before making it public: keep secrets out of the repository, and decide whether outside contributions are accepted.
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
