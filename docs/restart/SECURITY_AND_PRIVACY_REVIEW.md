# Security and privacy review

**Phase 1 restart baseline, document 4 of 7.** Labels are defined in PROJECT_HISTORY.md.

**This is not legal advice, not a DPIA and not a compliance statement.** It identifies what must be decided and what evidence is missing. Legal points are written as questions for a qualified adviser.

## 1. Identity model

### What was decided and proposed

| Item | Status | Source |
|---|---|---|
| Separate project, not a Mercy Welfare Trust project | **[Agreed]** (branch only) | G-002 |
| Sign-in by Google or emailed link | **[Agreed]** as a method (branch only); no provider or cost approved | G-003 |
| Owner is personally responsible for users' data for now; may move to an organisation | **[Agreed]** (branch only) | G-004 |
| Minimal identity: login identifier, authentication and session records, a user-supplied display name | **[Direction]**, Owner direction of 26 December | Issue 15 |
| No real-world identity verification, no documents, no proof of address, no legal name, no date of birth by default | **[Direction]**, same | Issue 15 |
| Email control proves a login channel only, not a person | **[Direction]**, same | Issue 15 |
| Age approach: **not decided** (an age-band declaration, year of birth, or none); any declaration is unverified and nothing is collected until the assessment and the Owner approve | **[Unresolved]** | Issue 15 and its addendum |
| 13 to 17 may have their own accounts with age-appropriate privacy protections; under-13s through a parent-managed adult account, no child account or profile | **[Direction]** (the Owner's current preferred direction); **not approved** and does not supersede G-009; gated on the assessment and an explicit decision | Issue 15; PR 4 brief section 5; Owner review of PR 23 |
| Accounts 18 or over | **[Agreed]** (branch only), not yet superseded; **[Under reconsideration]** | G-009 |
| Children have no accounts; a parent counts for them | **[Agreed]** (branch only); consistent with the under-13 direction | G-008 |

**[Rec]** The minimal model is sound and should stay. Two honest limits to put in the privacy notice: a display name is unverified, and a declared age is not verified age. A declared age band will not stop a determined child; this is a risk to accept knowingly, not a control.

### Minimum data inventory (proposed)

| Data | Purpose | Sensitivity | Required | Retention (proposal) |
|---|---|---|---|---|
| Email address | Sign-in channel; sign-in links | Personal | Yes | Life of account; deleted with it |
| Display name | Show the person their own name; group admins (if groups) | Personal, unverified | Yes (may be a nickname) | As above |
| Age band or declaration | Eligibility | Personal | **Not decided**: issue 15 says not to collect an age band or year of birth until the assessment explains why and the Owner approves | **[Unresolved]** whether it is collected at all, and whether stored or only checked once |
| Session record | Stay signed in | Security | Yes | Until sign-out or expiry; prototype stored no IP address or device string |
| Contributions (ledger) | Counting, corrections, totals | Treated as **special category** (religious belief) if linked to a person: a working assumption, as issue 15 says such data may reveal religious belief, to be confirmed by an adviser | Yes | Individual rows about a month (G-005, Agreed on a branch), then aggregates. What is kept after that, whether it is personal or anonymous, and how deletion affects it are **[Unresolved]**: see TECHNICAL_LEARNINGS.md section 3A |
| Intention | Optional purpose | Possibly special category free text | No | **[Unresolved]** |
| Consents and notices shown | Evidence | Personal | If groups | With account |
| Operational logs | Errors, abuse | Personal if IP | Minimal | Short, **[Unresolved]** |
| Backups and exports | Recovery | All of the above | Yes | **[Unresolved]**; deletion reaches them only by expiry unless specified otherwise (TECHNICAL_LEARNINGS.md section 3A) |

Not collected, and to stay that way unless a separate decision is made: legal name, date of birth, address, telephone, location, device identifiers, contacts, photos, third-party profile data and Google tokens (the prototype discarded these at write).

## 2. Privacy and legal questions that are open

Every row is **[Unresolved]** and none is answered by this review.

| # | Question | Why it matters |
|---|---|---|
| L1 | Who is the controller: the Owner personally (G-004), a new organisation, or the Trust? Is there a processor or joint-controller relationship? | Determines duties, registration with the data protection regulator and fee, liability |
| L2 | Article 6 lawful basis for each purpose | Consent may not be the best basis; consent has to be withdrawable and freely given |
| L3 | Article 9 condition for counts linked to a person, which can reveal religious belief; and whether explicit consent is the appropriate condition | If no Article 9 condition applies, processing special-category data would be unlawful; the adviser decides whether one applies |
| L4 | Is a DPIA required, and if not clearly required, is one prudent? **[Rec]** do one before any real user | Religious data, possible children, groups |
| L5 | Does the Children's Code (age-appropriate design) apply, given that 13 to 17 are intended users? | Sets privacy-by-default, minimisation, nudges, profiling duties |
| L6 | Does the Online Safety Act apply? It depends on features. A counter alone may not be in scope; groups with shared names, public groups, free-text intentions or Dua requests may be | Duties on illegal content, children's risk assessment, reporting |
| L7 | Parental authorisation for under-18s: needed for any specific processing? The UK age of consent for information society services is 13 under the Data Protection Act 2018 (verify). This differs from a blanket rule for all under-18s | Shapes the 13 to 17 journey |
| L8 | Retention: exact window (G-005 says about a month), aggregation level, whether any retained aggregate is anonymous or personal (TECHNICAL_LEARNINGS.md section 3A), treatment of backups and logs | Needed before any implementation |
| L9 | Data subject rights process: access, rectification, erasure, restriction, objection, portability; how identity is checked without collecting identity | Must exist before real users |
| L10 | Processors and transfers: Cloudflare, an email provider, any monitoring provider; contract terms on the free plan; international transfer mechanism; processing location versus storage region | The `eu` D1 setting covers storage only |
| L11 | Breach detection, record keeping and notification path for a single-person operation | The Owner is on call by default |
| L12 | Ownership and licence of AI-written code, and AGPL obligations for the Owner | Audit OD-12 |
| L13 | Whether the data protection fee applies, and any exemption | Cost and compliance |
| L14 | Whether to make a public statement when real names and emails may have been stored by the test (see section 4) | Incident assessment |

**[Rec]** Budget for a short paid legal review of L1 to L7 before real users. If no budget exists, narrow the pilot (adult-only, no free text, no groups) so that fewer questions apply. Any change to that is an Owner decision.

## 3. Age and child safety

**[Fact]** Three positions exist and none supersedes another yet. G-008 and G-009 (no child accounts; 18+) are the only **recorded** decisions, on a branch. The Owner's **current preferred direction [Direction]** is: 13 to 17 may have their own accounts with age-appropriate privacy protections; under-13s take part through a parent-managed adult account, with no separate child account or profile; teen registration stays gated on completion of the relevant privacy, legal and child-safety assessment and an explicit Owner decision. Issue 17 says teenage registration must not start until the assessment in issue 15 is complete, and that any adult-only pilot needs an explicit Owner decision.

**[Rec]** Record the Owner's direction as the current preferred direction and distinguish it from the older recorded decision (G-009, **[Under reconsideration]**). **Specify, but do not enable, the 13 to 17 journey.** An adult-only (18+) pilot remains available only as a **fallback that needs explicit Owner approval**; this review does not select it. This is not authorisation to enable teen registration, and it does not adopt either rule silently.

| Feature | Child-safety view **[Rec]** | Gate |
|---|---|---|
| Personal counting, private | Lowest risk. Suitable for 13 to 17 if privacy defaults are high | Notice; Children's Code assessment |
| Under-13 through a parent | No data about the child; wording must not ask for a child's name | Copy and flow review |
| Group creation and joining | Contact and visibility risk between adults and teens; admins see counts | Child-safety assessment; consent wording; no direct messaging |
| Group names and descriptions | Can carry children's personal details | Rules, reporting, moderation owner |
| Free-text intention | Can disclose sensitive facts | Defer, or restrict to private storage and short length |
| Dua requests, public discovery, shared library, audio | Highest risk | Do not enable until moderation, reporting and escalation exist |

## 4. Security review of the prototype

All findings are from source reading or local synthetic probes. None was observed on a live deployment.

| # | Finding | Severity | Evidence | Carry into new design |
|---|---|---|---|---|
| S1 | No sign-in rate limit in the built app; each start writes to the database. Fix needs two settings plus shared storage | High | Local probe: ten starts, all 200 (issue 2, PR 18) | Rate limits per address and per client at the edge and in the app, tested on the deployed environment |
| S2 | Sign-in stored real names and emails although G-012 required synthetic data | High | Issue 2; audit F-D3 | Rule: no real data before the privacy gates; allow-list of synthetic accounts only |
| S3 | Save endpoint accepts up to 100,000 units and has no per-user or per-time cap | High | Probe: 50 saves of 100,000 accepted (PR 19) | Per-save, per-day and rate caps |
| S4 | Unsent counts in browser storage are not user-scoped and survive session expiry | Medium | PR 19 section 5.2 | Per-user queue, clear or quarantine on account change |
| S5 | Entry id reuse by another user returns success silently | Medium | Probe (PR 19) | Idempotency scoped to the user; conflict response |
| S6 | Group admin view exposed all-time member totals, beyond G-013 | Medium | PR 19 section 5.3 | Match the visibility rule or change the rule |
| S7 | A save during account deletion can leave a record for a deleted user | Medium | Reproduced by a second session (issue 2) | Check membership and user in the write transaction |
| S8 | Long-lived sessions on a shared device (G-016 stands per the Owner; the prototype used 400 days) | Medium | Source; risk not assessed | Explicit sign-out, session list and revoke, device warning |
| S9 | Invite codes are permanent bearer links with no expiry | Low to Medium | Source | Expiry and revoke |
| S10 | No security headers or content security policy set | Medium | Source; ADR review item 6 | Set and test |
| S11 | Writes are protected by an Origin check only | Low | Source | Keep, add SameSite cookies and a CSRF review |
| S12 | The Worker's database identifier is in public Git history (`wrangler.jsonc`); the Cloudflare account identifier is in public PR comments, not Git history | Low | audit F-S2, F-S3 | Identifiers, not credentials; decide on history |
| S13 | Cloudflare GitHub app, Google OAuth client and test users may remain | Medium | audit F-C9, F-D7; `f7fe199` | Owner actions (OD-R22) |
| S14 | Repository settings not enforced: no ruleset, secret scanning, push protection or private vulnerability reporting; contact fields `[TBD]` | Medium | audit F-C1, F-C7 | Owner actions (OD-R22) |

### Positive findings worth keeping

Allow-list default that admits nobody if empty; Google tokens, IP and device string not stored; per-request logs off; non-admins get "not found" on admin routes; preview URLs off; origin check on writes.

## 5. Abuse cases for the new design

| Abuse | Mitigation to specify | Verification |
|---|---|---|
| Read or change another user's data | Every query bound to the caller id | Automated cross-user tests |
| Group admin sees data outside the group | Group id and caller in every query | Cross-group tests |
| Replay or duplicate offline operations | (user, operation id) unique; the server rejects operations older than the expiry period (the client discarding them is only a courtesy) | Replay tests, including after purge |
| Inflate the global total | Per-save, per-day, per-second caps; anomaly flag; no rankings to reward it | Load and abuse tests; accept that totals are self-reported |
| Account takeover through a sign-in link | Short-lived, one-use hashed tokens; same response for unknown addresses; session revocation | Token tests |
| Burn the email allowance | Rate limit and a bot check before sending; fallback sign-in | Quota tests |
| Enumerate accounts or groups | Uniform responses; unguessable ids | Probe |
| Cost or denial of service on free limits | Edge rate limit; cached public total; queued offline writes | Limit-exhaustion drill |
| Operator or provider access | Two-step verification, least privilege, no secrets in repository | Checklist |
| Leakage through logs, analytics or URLs | No analytics scripts; log scrubbing; no personal data in URLs | Log review |
| Supply chain | Pinned dependencies, install scripts off in CI, update scanning | CI review |

## 6. Pre-pilot control checklist

**Must have before any real user**: privacy notice and just-in-time notices; lawful basis and Article 9 condition settled; DPIA done or a recorded reasoned decision not to; account deletion tested end to end including backups; rate limits tested on the deployed environment; per-user queue; count caps; security headers; separate test and production environments with different credentials; two-step verification on all accounts; secret scanning and push protection on; a security contact and a conduct contact that are not personal; restore rehearsal with synthetic data; incident runbook.

**Should have**: dependency update automation for npm; alerts at 70 per cent of limits; log scrubbing test; accessibility audit.

**Later**: independent penetration test; formal retention job reports.

## 7. Provider and data-location matrix

**[Unresolved]** and **[unverified]**. No provider document was readable in this session.

| Service | Role | Known from the repository | To verify from primary sources |
|---|---|---|---|
| Cloudflare Workers and static assets | Runs the app; processes requests globally | ADR-001 cites pricing and limits pages | Terms, data processing terms, subprocessors, free-plan differences, log retention, support access |
| Cloudflare D1 | Database; EU jurisdiction selectable at creation | ADR-001 cites the data location page | Backup and point-in-time recovery by plan; whether location is contractual |
| Email provider (Resend in ADR-001) | Sends sign-in links; sees email addresses | Free plan 100 a day, 3,000 a month (issue 2 comment) | Location, subprocessors, retention of message content, deletion |
| Google (if Google sign-in is kept) | Identity provider | Prototype used it | Whether it is needed at all under an email-first model |
| GitHub | Code, issues; public | Repository is public | Nothing personal may enter it (privacy scan) |
| Domain registrar (IONOS) | Domain and nameservers | Brief section 7 | Account security; transfer of DNS to Cloudflare needs Owner approval |

## 8. Verdict

**[Rec]** The minimal identity model is viable. The prototype's data protection position was not adequate for real users (ADR review: FAIL), mainly because the legal basis, processor position, retention, deletion and anonymisation design, backups and age model are undecided. None of that blocks Phase 2, which is where the Owner decides it. All of it blocks real users.
