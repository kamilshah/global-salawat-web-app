# Security and privacy gap analysis

> _AI-written (Claude Code, 2026-12-27). **Proposed. Not legal advice.** Based on issues read and documented platform limits; nothing was penetration-tested._

| # | Gap | Severity | Evidence | Proposed control | Owner of fix / verification |
|---|---|---|---|---|---|
| S1 | No sign-in method, session, recovery or revocation design | High (blocks all real use) | E0 has no children; #3 session note | E0.1 spec; synthetic tests of expiry, revocation, enumeration | Owner decision D-01 |
| S2 | 400-day sign-in cookie on shared devices; offline queue holds religious activity locally | High | #3 comment; #25 TD-15 | Sign-out options (sync, keep, discard); 410 clears local data; no queue contents in logs | E0.1, #30 |
| S3 | Backups retain deleted personal data for 7 or 30 days; a restore resurrects deleted accounts | High | D1 Time Travel page | Mandatory re-purge before serving after restore (modelled and tested in the synthetic suite); disclose retention; assess in OD-D | #34, E0.5 |
| S4 | Rate limiting binding is approximate and per location | Medium | Cloudflare rate-limit docs | Exact per-account caps in the data layer; edge limits only as a first filter | E0.6, #27 |
| S5 | Public total can leak an individual's activity in a small pilot (differencing, repeated observation, k minus 1 colluders). Since C-024 (Owner, Option 1) the public figure can also **decrease** after a correction, and a decrease can itself reveal that corrections occurred | High | #37 E1-D6; #25 revision 8 section 9 and the Owner's C-024 decision | Cohort threshold (counting adds and corrections), rounding, fixed batch boundaries, symmetric delta gate, no timestamps; parameters undecided; **no formal anonymity guarantee**; OD-D must assess correction-related differencing | #32, OD-D |
| S5a | Client-claimed timestamps are untrusted; an expired-key retry is validated as a new operation, so a deliberate client (or one whose clock moved back) can obtain a second acceptance within the caps | Medium | #25 revision 8 TD-03 (residual risk, tests OF-06 and OF-10 specified, not implemented) | Caps, monitoring, self-reported counts stated in public wording; no claim of replay-proofing | #27, #30, #34 |
| S6 | Retained aggregates (month, pool, group aggregates) are called non-attributable only as a design claim; small groups remain sensitive | Medium | #25 TD-16 | Treat as personal until the assessment; suppress small-group aggregates in any public view | OD-D |
| S7 | Member-visible group lists expose display names and contributions to 13 to 17 year olds and adults in the same group | High (hard rule 11) | #42 blocker 1 | Safeguarding decision before building teen group access; private defaults; report route | D-02, D-03 |
| S8 | Age self-declaration is not verification; collection of age band undecided | Medium | #15, #37 | Describe honestly in notices; collect nothing until decided | D-02 |
| S9 | No scheduler or email provider approved, yet inactivity warning and month fold need them | Medium | OD-C | Operator-run procedures; do not enable automatic deletion | D-05 |
| S10 | Controller, Art 6 lawful basis and Art 9 condition, DPIA, transfers, processor terms are unassessed | High (launch gate) | #15, OD-D | Commission assessment | Owner |
| S11 | Data location (D1 `eu` jurisdiction claim) and DPA terms unverified | Medium | ADR-001 note | Source from official and contractual documents before a production decision | `03-...` section 2 |
| S12 | Logs and telemetry could contain account or group ids and counts | Medium | #25 TD-16/17 | Log-redaction tests; event schema without personal data | E0.5 |
| S13 | Invitation links: guessing, enumeration, replay after revocation | Medium | #42 | 128-bit tokens, hashed storage, generic errors; tests in #42 | #42 |
| S14 | Repository hygiene still open: branch ruleset, secret scanning, push protection, private vulnerability reporting, `[TBD]` contacts; unconfirmed revocation of Cloudflare GitHub app and Google OAuth client | Medium | #3 | Owner actions | Owner |
| S15 | Repository is public; unmerged branches and closed PR refs still contain earlier material (the image file was removed only by new commits) | Low to medium | #3 | Owner to review history for anything that should not be public | Owner |
| S16 | Supply chain: any new dependency (Hono, Better Auth, Vite, React) is unapproved per package | Medium | AGENTS section 5, OD-A | Name each dependency in its plan; open-source-first assessment | Each Builder |
| S17 | The synthetic suite (PR #43) proves rules on a serial in-memory model only, and (since head `ef116ca`) encodes #25 revision 8 / C-024; I8a to I8d are unproven proposals | Info | suite README (PR #43, not on main) | Independent review of PR #43; re-run the invariants against the real data layer (#33 Part B) | #33, #40 |

**Hard-rule check of work done here:** no real data, personal data, secrets, dependencies, deployments, religious text or leaderboards were introduced.
