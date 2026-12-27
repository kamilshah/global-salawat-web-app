# Synthetic proof of concept: test plan, authority and local CPU evidence (issue #13)

**Status: Proposed engineering evidence. Not a decision, not approval, not implementation authority.** Written by the Builder (Claude Code). It has had no independent Checker review until a verdict is recorded on its PR. It uses no Cloudflare resource, installs no dependency and uses no real data.

## 1. Authority, reconciled (the stale G-012 references)

#13's body, and #12, #14 and ADR-001, cite "G-012". That decision is recorded **only on the retired branch** (ADR-001's banner says its G-numbers are not in the decision log on `main`), so it is not a current authority. The current authority is the Owner's later answers recorded in #37:

| Authority | Wording relied on (as recorded; open #37 for the exact text) | Where |
|---|---|---|
| OD-A (R30) | The ADR-001 stack is accepted for **synthetic, non-production** implementation only: no production, DNS, spend, provisioning, sign-in provider, email service or real data | #37 register row R30 (source S3: Owner comment, #37 comment 8106638273, 26 Dec 2026, recorded by an AI from the Owner's instruction). The decision-log row it maps to is a draft, not on `main` |
| OD-B (R31) | A synthetic ledger spike on a **local runtime only**. No Cloudflare resources, deployment or cost. A Cloudflare free-plan spike needs **separate explicit Owner approval**. Local results must be labelled "local, not Cloudflare" | #37 register row R31 (same source, comment 8106638273); restated on #13 in comment 8106638787 (AI-written record of that Owner decision) |

Preserved boundary, taken from #13's own first criterion: a **bare sign-in page and counter**, **synthetic data**, and **measurement of the free-plan CPU for the named stack**. Under OD-B only the local part is authorised today. **Measuring Cloudflare free-plan CPU is not authorised**, so that part is written as an Owner-approval request in section 6 and is not run.

This reconciliation covers this document only. Other files still cite G-012 as the approval for the closed technical test (for example `docs/open-source/STATUS-AND-ROADMAP.md`, line 23 of the version on `main` when this was written); they are not edited here, and reconciling them is left to the Owner or coordinator. The #13 body still says G-012. The Builder has not edited #13's body; the reconciliation is posted as a comment on #13 and left to the coordinator or Owner to reflect in the text.

## 2. Components and libraries

| Component | Used in the local run | Status |
|---|---|---|
| Node built-ins: `node:crypto`, `node:sqlite`, `node:child_process` | Yes | No installation, no new dependency |
| Hono, React, Vite, Wrangler, Better Auth, Resend, Miniflare | **No** | Not installed. Adding dependencies and any sign-in provider or email service needs Owner approval (OD-A; AGENTS.md) |

The sign-in library's real hashing parameters were not verified. The probe uses **assumed** scrypt parameters (N=16384, r=16, p=1, 64-byte key) and PBKDF2-SHA256 at 10,000 and 100,000 iterations. These size the question; they are not a measurement of the library.

## 3. Test environment

Local only: one Linux container, Node v22.24.0, 4 vCPU Intel Xeon @ 2.30 GHz. Synthetic inputs only (a fixed fake password and salt, random idempotency keys). **Not Cloudflare.** Workers run on different hardware and runtime (workerd), so local CPU figures are indicative at best.

## 4. Method

- **CPU time and wall-clock are measured separately** for every operation: CPU from the process CPU counters (user plus system) and wall-clock from a monotonic clock, in the same call.
- **Warm:** 200 repetitions after 20 discarded warm-up calls in one process. **Cold:** 20 samples, each in a fresh child process (first call only).
- Recorded per operation: n, p50, p95, p99, max (nearest-rank percentiles; `tests/synthetic-cpu-probe/stats.mjs`, 2 unit tests) and the summary statistics (n, min, p50, p95, p99, max, mean) in `tests/synthetic-cpu-probe/results/local-2026-12-27.json`. **Raw per-call samples were not saved**; the JSON holds summaries only, so the percentiles cannot be recomputed from it. Re-running the probe produces new figures, not these ones.
- Request outcome, status and CPU-limit indicators: not applicable locally (no HTTP layer, no limit enforced). They are required in any approved remote run (section 6).
- Reproduce: `node --no-warnings tests/synthetic-cpu-probe/probe.mjs --reps=200 --cold=20`.

## 5. Results (local, not Cloudflare; milliseconds)

| Operation | Mode | n | CPU p50 | CPU p95 | CPU p99 | CPU max | Wall p50 | Wall p95 | Wall max |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| scrypt-hash (assumed N=16384 r=16 p=1) | warm | 200 | 64.85 | 66.08 | 66.83 | 67.50 | 65.24 | 67.53 | 72.22 |
| scrypt-hash (assumed N=16384 r=16 p=1) | cold | 20 | 66.48 | 69.84 | 72.15 | 72.15 | 67.91 | 71.22 | 72.12 |
| scrypt-verify (assumed params) | warm | 200 | 65.55 | 67.02 | 67.39 | 67.63 | 66.21 | 69.96 | 74.50 |
| scrypt-verify (assumed params) | cold | 20 | 66.11 | 66.93 | 69.21 | 69.21 | 66.92 | 69.40 | 70.20 |
| pbkdf2-sha256 10000 iterations | warm | 200 | 1.30 | 1.34 | 1.35 | 1.48 | 1.30 | 1.34 | 1.48 |
| pbkdf2-sha256 10000 iterations | cold | 20 | 1.60 | 1.68 | 1.69 | 1.69 | 1.57 | 1.65 | 1.66 |
| pbkdf2-sha256 100000 iterations | warm | 200 | 13.00 | 13.32 | 13.45 | 13.58 | 13.01 | 13.78 | 15.22 |
| pbkdf2-sha256 100000 iterations | cold | 20 | 13.39 | 13.68 | 13.74 | 13.74 | 13.37 | 14.03 | 14.13 |
| session token HMAC sign+verify | warm | 200 | 0.01 | 0.01 | 0.03 | 0.03 | 0.00 | 0.01 | 0.03 |
| session token HMAC sign+verify | cold | 20 | 0.45 | 0.51 | 0.55 | 0.55 | 0.43 | 0.52 | 0.53 |
| count submit: parse+validate JSON, 2 SQL statements | warm | 200 | 0.01 | 0.01 | 0.01 | 0.02 | 0.01 | 0.01 | 0.02 |
| count submit: parse+validate JSON, 2 SQL statements | cold | 20 | 0.19 | 0.25 | 0.25 | 0.25 | 0.17 | 0.23 | 0.26 |

Claim labels for the figures and claims in this document (Documented = stated by an official provider page; Measured = produced by the probe, locally and synthetically; Assumed = an input chosen to size the question; Proposal = a planning bar proposed in an Owner-facing issue, not approved; Unknown = not established):

| Claim | Label | Basis |
|---|---|---|
| Every CPU and wall-clock figure in the table above | Measured (local, not Cloudflare, synthetic inputs) | `tests/synthetic-cpu-probe/results/local-2026-12-27.json` (summaries only) |
| scrypt N=16384, r=16, p=1, 64-byte key; PBKDF2 at 10,000 and 100,000 iterations | Assumed | The sign-in library's real parameters were not verified |
| Free-plan Worker CPU limit of 10 ms per request | Documented, as reported in the provider-limits report (PR #63, not on `main` when this was written); not re-verified in this PR | Official Cloudflare Workers limits page, per PR #63 |
| Planning bars p95 under 7 ms and p99 under 9 ms | Proposal | #12, not approved |
| Cloudflare reports per-request CPU (used by the section 6 request) | Documented per PR #63; not re-verified here | Section 6 depends on it |
| Workers CPU for the same operations; the real library's cost; D1 time; Workers cold-start cost | Unknown | Not measured; section 6 would need separate Owner approval |
| The retired trial's "23 ms" reading | Unknown (unevidenced, different operation) | No raw evidence |

Reading these, with their limits:

1. With the **assumed** scrypt parameters a single hash costs about 65 ms of CPU locally, more than six times the Free-plan 10 ms CPU limit. PBKDF2-SHA256 at 100,000 iterations costs about 13 ms locally; at 10,000 iterations about 1.3 ms. Cheap operations (a session-token HMAC, a JSON parse plus two SQL statements) are far below 1 ms warm and a fraction of a millisecond cold.
2. CPU and wall-clock are nearly equal for these CPU-bound calls, so wall-clock would not have exposed a problem that CPU does. That is why they are measured separately.
3. **What this does not show:** Workers CPU for the same calls (unknown; the runtime and hardware differ, and whether Workers runs a native scrypt is not established here); the real library's parameters; any network, TLS or request-handling cost; D1 time (waiting is not CPU on Workers, per the provider-limits report in PR #63). The retired trial's "23 ms" Google callback is a single unevidenced reading of a different operation and is not comparable.
4. **Implication, as advice only:** if the chosen sign-in design hashes passwords with a memory-hard function at library defaults, the Free 10 ms limit is at serious risk; designs without password hashing (or a lower-cost KDF, or a paid plan) change that. This is why the sign-in method is an open Owner decision (E0-B, #66) and the Worker-side measurement matters.
5. **Limits of the method (disclosed, not corrected):**
   - *Cold* means a fresh Node process, measuring the first call only (first-call lazy initialisation and JIT warm-up included, Node process start-up excluded). It is not a Workers cold start (isolate creation, script load), which is not measured.
   - The SQL operation uses in-memory `node:sqlite` as a **proxy**. It is not D1: no network hop, no durability, no D1 latency or row-count billing behaviour. Its sub-millisecond figure must not be read as D1 cost.
   - Timings come from `process.cpuUsage()` (microsecond resolution) and `process.hrtime`; on a shared container, scheduler noise and clock granularity affect small values (the 0.01 ms rows are at the resolution floor and indicative only).
   - The `scrypt-verify` operation recomputes the hash with the same salt and compares it with itself, so it measures one more hash plus a comparison, not an independent verification routine. Treat its figures as a second hash cost; real verification cost is about one hash.
   - Local figures are **not** Workers CPU and must not be compared directly with the 10 ms Free-plan limit as if they were; the 10 ms comparison in point 1 only sizes the question.
6. Sample sizes are small and the machine is shared; the percentile spread (for example scrypt p50 64.9, max 67.5) shows the variability seen here, not a guarantee.

## 6. Request for separate Owner approval (not executed)

To measure Free-plan CPU on Cloudflare, the Owner would need to approve a **separate, explicit** remote spike (OD-B). Proposed scope for that request, nothing of which has been done:

- One throwaway Worker on the Free plan with a bare counter route and a bare sign-in route, synthetic data only, no custom domain or DNS change, no email service, no real accounts, deleted afterwards. Expected cost: £0 on the Free plan (provider-limits report, PR #63), with the caveat that the Owner would create or authorise the Cloudflare account and resources.
- Measure CPU (from Cloudflare's per-request CPU reporting) separately from latency, at least 200 requests per route, cold and warm, with outcome, status and any CPU-limit error (Error 1102) recorded.
- **Stop conditions:** any CPU-limit error rate above the planning bar (#12 proposes p95 under 7 ms, p99 under 9 ms), any request for a paid plan, any sign of real data, any need for another service.
- The Builder does not create or provision any of this. The Owner decides whether to approve, and who creates the resources.

## 7. Acceptance criteria of #13 against this document

| #13 criterion | Status |
|---|---|
| Quote and preserve the exact boundary | Done for OD-A/OD-B and #13's own wording; original G-012 text not on `main` |
| Confirm permitted components before running | Done (section 2); nothing beyond Node built-ins |
| Define environment, local or remote | Done: local only |
| CPU separately from wall-clock | Done (section 4) |
| Record outcome, status, CPU, latency, errors, limit indicators | CPU and latency done; status and limit indicators need a remote run |
| Repeat to expose variability; cold and warm | Done (200 warm, 20 cold) |
| Reproducible commands, configuration, data generation, raw results | Commands, configuration and data generation: done. **Raw samples: not saved** (summary statistics only; see section 4) |
| Stop and seek approval if more is needed | Done: section 6 |
| Measure free-plan CPU for the named stack | **Not done; needs separate Owner approval** |
