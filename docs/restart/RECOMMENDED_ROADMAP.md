# Recommended roadmap

**Phase 1 restart baseline, document 6 of 7.** Everything here is **[Rec]** or **[Proposed]**. No date is a commitment and no phase is approved until the Owner records it in the decision log. Nothing in this roadmap authorises implementation, deployment, spend, DNS changes, real accounts or real data.

## 1. Where the project stands

- **[Fact]** There is no application on `main`, no approved architecture and no approved first-release scope. The decision log on `main` has one row.
- **[Fact]** The Owner has said the project restarts from scratch (PR 21). Previous work is evidence.
- **[Fact]** Ramadan 2027 is expected to start on the evening of 7 February, first fast 8 February (issue 17; **[unverified]**). Issue 17 proposes an internal readiness target of 1 February, with checkpoints on 4, 18 and 25 January.
- **[Fact]** Today is 26 December 2026. From today to 1 February (the internal readiness target) is **37 days**, and to the expected start of Ramadan on 7 February is **43 days**.

## 2. Recommended sequence

### Phase 2: Product Definition (next)

**Goal:** turn the open decisions into recorded decisions and a frozen first-release scope. Output: decision rows on `main`; a rewritten short product brief; an approved MVP definition.

| Step | Output | Depends on |
|---|---|---|
| 2.1 Reconcile governance | G-002 to G-013 re-recorded on `main` one by one (G-008 and G-009 follow OD-R02 instead); G-014 to G-018 re-asked; G-009 superseded or confirmed | OD-R01, OD-R02, OD-R15 |
| 2.2 Choose the first-release scope | One page: must, defer, exclude | OD-R03 |
| 2.3 Settle identity and age | Sign-in method; whether and how age is collected; 13 to 17 rule | OD-R04, OD-R05 |
| 2.4 Settle counting rules | Unit, caps, day boundary, global eligibility, corrections, retention | OD-R07 to OD-R10 |
| 2.5 Settle the controller and legal route | Who is responsible; whether to buy a legal review | OD-R06 |
| 2.6 Repository hygiene | Decide history, image, security contacts, repository settings | OD-R21, OD-R22 |

**[Rec]** Phase 2 can run in about a week if the Owner answers in batches. It needs Owner time, not engineering time.

### Phase 3: Technical foundations (can overlap the end of Phase 2)

Evidence tasks that **need a new Owner decision before they start** (OD-R29). The existing G-012 (on a branch only) approved a bare sign-in page and counter on the ADR-001 stack to measure the free CPU limit, with synthetic data; G-014 was needed to widen it. It does not cover a ledger spike, so nothing below may be built until the Owner approves it. When approved: synthetic data only, no spend, no production:

1. **ADR-002 Counting ledger** (accounting, idempotency, corrections, retention, deletion, reconciliation).
2. **ADR-003 Sign-in** (method, email provider, rate limits, measured CPU for every step).
3. **ADR-004 Environments, release, recovery and failure behaviour.**
4. A **synthetic spike** that exercises 500 concurrent saves, replay after purge, deletion during a save, offline queue per user, reconciliation, and CPU readings with ten or more samples.
5. **Verify provider limits** from primary sources and update COST_AND_SCALE_ASSESSMENT.md (issue 11).

**Exit gate (go or no-go for building):** the ledger design reconciles under test; **the deletion, aggregation and anonymisation design (TECHNICAL_LEARNINGS.md section 3A) has been independently reviewed**; sign-in CPU and email behaviour are measured; the age-collection approach and age model are decided (OD-R02, OD-R05); the Owner has decided on any paid plan needed.

### Phase 4: Build the first release

Order **[Proposed]**, smallest safe slices, each a separate pull request with tests that fail if the change is reverted:

1. App shell, accessibility baseline, public Global Salawat page showing a number.
2. Sign-in, display name, session, sign-out; age collection only if the Owner has approved it (OD-R05).
3. Ledger and counters: save, retry safety, caps, personal totals (after the independent design review in the exit gate).
4. Offline queue and pending states.
5. Corrections and reconciliation job.
6. Account deletion and export (only to the independently reviewed lifecycle design in the exit gate).
7. Privacy notice, just-in-time text, security headers, monitoring, runbook.

Optional only if the gates pass: intention (R13), then groups (R14, R15).

### Phase 5: Hardening and pilot

Independent security and privacy review, restore rehearsal, accessibility check, abuse and quota drills, Checker sign-off on the release candidate, Owner go or no-go, then a **limited pilot**: invited adults, capped number, a way to switch it off. The adult-only limit is a **fallback pilot scope that needs explicit Owner approval**, not a decision: the Owner's current direction is that 13 to 17 may have their own accounts once the assessment is complete and an explicit decision is recorded (OD-R02).

### Phase 6 onwards: fast follows

Public groups and admin tools if not shipped; other recitation types through a type table; Surah Yasin (needs approved text and its own total); Quran Khatam as a structured workflow; 13 to 17 accounts only after the privacy, legal and child-safety assessment is complete **and** the Owner records an explicit decision superseding G-009 (R22); Dua requests only after moderation exists.

## 3. Calendar against the Ramadan target

Planning figures **[Assumption]**; the capacity is unknown.

| Date | Milestone | Needs |
|---|---|---|
| 26 to 30 Dec | Phase 1 PR reviewed; Phase 2 decisions begin | Owner review |
| By 4 Jan | Phase 2 decisions recorded; ledger and sign-in ADRs drafted; feasibility evidence; **named builder capacity** | Owner decisions; capacity |
| By 11 Jan | Synthetic spike results; paid-plan decision; build starts. The spike may not start until the Owner approves it (OD-R29), which itself waits on OD-R02, OD-R03 and OD-R08 | Evidence; approvals |
| By 18 Jan | Core flows working on a **test** environment | Build capacity |
| By 25 Jan | Independent review, restore rehearsal, privacy position, go or no-go | Reviewer; legal input |
| 1 Feb | Readiness date, not launch | Approvals for each of: deploy, DNS, spend, real accounts |
| 7 to 8 Feb | Ramadan begins | |

**[Rec]** Be honest about feasibility. Issue 17 estimates 8 to 12 engineering person-weeks for the narrow scope and says one engineer is unlikely to finish safely by 1 February. This review agrees, and adds three things: the project restarts from nothing; legal, privacy and safeguarding decisions are not made; and the first paid trigger (email) affects launch week itself. **A public launch before Ramadan is unlikely to be safe.** Realistic options. The order shown is this review's ranking **[Rec]**; option A is available only as an **adult-only fallback that needs explicit Owner approval** (OD-R02, OD-R25), and no option is chosen here:

| Option | Description | Risk |
|---|---|---|
| A. Limited adult pilot during Ramadan (fallback scope; needs explicit Owner approval) | Counter, personal totals and global total only; invited adults, a capped number; no groups, no free text | Needs the legal route chosen early; tight schedule; still needs the full integrity and privacy gates |
| B. Public read-only Global Salawat page plus a synthetic demo | Shows the idea and the total of seeded or manual data; no accounts | Does not test real counting; a displayed total with no real source must be labelled |
| C. Defer to after Ramadan 2027 | Do it properly; set a later date in Phase 2 | Misses the highest-demand month |

**Never to be traded for the date:** idempotency, corrections, privacy controls, security testing, independent review (issue 17). If a gate is missed, reset the date.

## 4. Success criteria for the first release

**[Proposed]** for Owner approval:

- 100 per cent of accepted saves reconcile to totals in a nightly check, with zero unexplained differences.
- A retried or replayed save never changes a total (tested, including after the retention window).
- Counts made offline within the expiry period are never lost or attributed to another person (tested). A count older than the expiry period is rejected by the server and shown to the person as not counted, never silently dropped.
- No page or API response exposes another user's data (tested).
- Account deletion removes the person from live data and is described accurately for backups.
- Keyboard and screen-reader use of the counter works; contrast and text-size checks pass.
- Time to count: a returning user records a count in two taps from opening.
- Error budget and quota alerts are live before any real user.

## 5. What to stop doing

- Treating Builder and Checker sessions of the same model as independent for security-critical work.
- Recording decisions only on unmerged branches.
- Building features (groups, deletion, handover) ahead of the decision that they belong in the first release.
- Letting a test deployment be named "production".

## 6. Phase 2 entry assessment

See the completion report in the pull request description. In short: **Phase 1 is complete enough for the Owner to enter Phase 2.** The project is **not** ready to build, and not ready for real users. Items to run in parallel with Phase 2 are in OPEN_DECISIONS.md under OD-R21 and OD-R22.
