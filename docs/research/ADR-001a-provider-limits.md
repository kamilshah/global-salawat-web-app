# ADR-001a: provider limits and architecture assumptions (evidence report, draft)

**Status: Proposed evidence for #11. Not a decision, not an approval, not implementation authority.** Written by an AI Builder (Claude Code). It has had **no independent Checker review**. It buys, provisions and activates nothing. Owner decisions OD-A and OD-D (#37) are unchanged: the ADR-001 stack is accepted only for synthetic, non-production work, and legal and privacy assessments gate any real user or data.

**Access date for every source below: 27 December 2026 (UTC).** Provider pages change without notice; re-read before relying on any number. Each row is labelled **Documented** (stated on the cited page), **Derived** (arithmetic on documented numbers, with the assumption shown) or **Unknown** (not established here).

## 1. Documented provider facts

| Area | Fact | Plan | Label | Source |
|---|---|---|---|---|
| Workers | 100,000 requests per day | Free | Documented | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Workers | 10 ms CPU time per HTTP request (duration is not billed on Free) | Free | Documented | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Workers | 128 MB memory per isolate; 50 subrequests per invocation | Free | Documented | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Workers | CPU time per request configurable up to 5 minutes (default 30 s); 10,000 subrequests (configurable) | Paid | Documented | same |
| D1 | 5 million rows read per day; 100,000 rows written per day | Free | Documented | [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| D1 | Over the daily limit, queries fail with errors; limits reset at 00:00 UTC | Free | Documented | same |
| D1 | 500 MB per database, 5 GB total storage, 10 databases | Free | Documented | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| D1 | 25 billion rows read and 50 million rows written per month included, then $0.001 and $1.00 per million; first 5 GB storage included, then $0.75 per GB-month | Paid | Documented | [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| D1 | Rows are counted per row read or written; row size does not matter. An index adds one written row per write that touches the indexed column | Both | Documented | same, definitions 4 and 6 |
| D1 | Each database is single-threaded and processes queries one at a time. Throughput is bounded by query duration (1 ms average gives at most 1,000 queries per second; 100 ms gives 10). Excess concurrency is queued, and a full queue returns an "overloaded" error | Both | Documented | [D1 limits, FAQ](https://developers.cloudflare.com/d1/platform/limits/) |
| D1 | Up to 1,000 queries per Worker invocation (Free); a `batch()` counts as one query | Free | Documented | same |
| D1 | `batch()` runs its statements in order in one SQLite transaction and commits together; if a statement fails or the commit fails, none of the changes are applied. An `UPDATE` matching no rows still succeeds and does not roll back the batch | Both | Documented | [D1 Worker API](https://developers.cloudflare.com/d1/worker-api/d1-database/) |
| D1 | A write may commit even if the client times out or aborts; a 5xx or dropped connection can leave the outcome unknown. Retrying an insert without a unique key, or a counter increment, can apply it twice. The page recommends one `idempotency_key` per logical write, stored in a `UNIQUE` column, kept as long as retries are accepted. The D1 REST API has no `Idempotency-Key` support | Both | Documented | [Retry queries](https://developers.cloudflare.com/d1/best-practices/retry-queries/) |
| D1 | Read-only queries are retried automatically up to two more times on retryable errors | Both | Documented | same |
| D1 | Time Travel (point-in-time restore to any minute): 7 days on Free, 30 on Paid. Always on, no extra cost. Maximum 10 restores per 10 minutes per database. Requires a database on the production storage backend | Both | Documented | [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), [limits](https://developers.cloudflare.com/d1/platform/limits/) |
| D1 | Restoring to a point in time is a destructive operation and overwrites the database in place | Both | Documented | [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) |
| D1 | Jurisdictions `eu`, `us` and `fedramp` restrict where the database runs and persists data. Set only at creation. Workers may still access the database from anywhere, and the page points to Regional Services for Worker-side location | Both | Documented | [D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/) |
| R2 | Free tier: 10 GB-month storage, 1 million Class A operations per month; egress free | Free allowance | Documented | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| Email (Resend) | Free account: 100 emails per day and 3,000 per month, counting sent and received; BCC recipients count separately; a quota stop returns 429 and the email is not queued or retried; paid overage is off until an admin enables it | Free | Documented | [Resend quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits) |

## 2. What follows for the MVP (derived, assumptions shown)

These are arithmetic on documented numbers. They are **not** capacity targets and not Owner-approved.

1. **Daily write ceiling.** Free D1 allows 100,000 rows written per day. If one accepted count costs W rows written (the count row, its idempotency record, any index rows and any aggregate update), the ceiling is 100,000 / W accepted counts per day. For example W = 4 gives 25,000 per day. **W is Unknown until #14's schema is fixed; 4 is only an illustration.** Group and personal aggregates raise W.
2. **Writes, not reads, are the likely first limit.** 5 million reads versus 100,000 writes is a 50:1 ratio, so a design that rewrites several aggregate rows per count reaches the write quota first. Batching several taps into one submission reduces W per tap but changes the product and the counting rules, which is for Epic 1 (#25/#57) and the Owner.
3. **Single-writer throughput.** One D1 database serves queries one at a time. At an assumed 5 ms per write transaction the bound is about 200 write transactions per second; at 20 ms about 50. The durations are **Unknown** (not measured). A burst, such as many people counting at the same moment, queues and can return "overloaded"; the design needs a defined client behaviour for that error, and a retry must reuse the same idempotency key.
4. **Ambiguous outcomes are normal, not exceptional.** Because a write can commit after a timeout, the retry path is the ordinary path. A unique idempotency key per logical write is the documented mitigation. The key must be retained at least as long as retries are accepted; its retention interacts with the Owner's retention and deletion rules and with Epic 1's O-8 and O-9 decisions, so it is not set here.
5. **CPU budget on Free.** 10 ms CPU per request leaves little room for password hashing or heavy cryptography. Whether the chosen sign-in library fits within 10 ms is **Unknown**: the 23 ms reading in the retired trial is a single measurement with no raw evidence (see the banner on ADR-001). Measure it in #13's local spike, and measure CPU separately from wall-clock time.
6. **Email.** 100 per day caps sign-in or recovery emails at 100 a day on Free, shared with any invitation or notification emails. Any email-based sign-in design is affected at the scale points in #12. **No email provider is approved**: OD-C (#37) leaves the scheduler and email provider for a separate decision after the privacy assessment. This row records the documented limit only.
7. **Restore window.** Free Time Travel is 7 days, which matches the Owner's working target in O-5. Point-in-time restore is documented as available on Free, which resolves the "to be verified" in #37 comment 8123301463 **as to what the provider documents**. It does not prove a restore works for this schema, and the deletion-journal question (O-9, Q6) is unaffected: a restore overwrites the restored database, so a deletion record kept in the same database would roll back.
8. **Data location.** An EU jurisdiction can be set for the database only at creation. Worker execution and any email or authentication provider have their own locations, which this report does not establish. Whether the arrangement is acceptable is a legal and privacy question (#15, OD-D), not an engineering conclusion.

## 3. When paid plans or new infrastructure might become necessary (indicators, not decisions)

- Sustained approach to 100,000 rows written per day, or any day with D1 errors for exceeding daily limits (the page says the database then rejects queries until reset or upgrade).
- Evidence that the sign-in path exceeds 10 ms CPU.
- 100 emails per day exceeded by sign-in or recovery volume.
- Database size approaching 500 MB, or aggregate and idempotency rows growing faster than retention removes them.
- A need for backups beyond 7 days, or exports to R2 (a new service; unapproved).

Paid plans, R2, Durable Objects, a second provider and any purchase require an Owner decision. Nothing here recommends buying anything.

## 4. Not established (open)

- Real rows-written and rows-read per count (needs #14's schema and a local count; local results are not Cloudflare results).
- Measured CPU and latency (needs #13).
- Worker-side data location and subprocessor terms; legal basis (OD-D).
- Authentication library behaviour on D1 and its CPU cost.
- Provider terms, support, SLAs and exit costs (#16).
- Any WhatsApp claim in ADR-001; none is re-verified here.

## 5. Method and limits

Pages were fetched as Markdown on 27 Dec 2026 and the cited facts read from them; no account, API key or Cloudflare resource was used. The fetched pages contain agent instructions addressed to automated readers; they were ignored as untrusted content. The Resend page was read as rendered HTML. This is a desk review, not a test.
