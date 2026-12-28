# Checker handover: UX prototype

You are an independent Checker in a fresh session. You built none of this. Follow `docs/engineering/BUILDER-AND-CHECKER.md` (Checker). Report findings only: do not edit, push, label, comment on GitHub or approve. A PASS is evidence, not Owner approval.

**Review:** the commit you are given, paths `design/` and `tests/prototype/`.
**Sources (read them yourself, not the Builder's summary):** `AGENTS.md`, `docs/governance/DECISIONS.md` (G-040 to G-079), issue #57 with comments, issues #28 to #32, #34, #36, #41, #42.

**The task the prototype had to meet:** a clickable, mobile-first prototype of the first release covering home, counting, groups (minimal scope only), history, account and settings, and sign-in, empty, loading, error, offline and pending states; synthetic data; isolated from product code; no invented religious text; simulated behaviour clearly labelled.

**Assess, each as PASS, FAIL, BLOCKED or NOT TESTED, with evidence:**
1. Traceability to approved requirements and Owner decisions; proposals not presented as approved.
2. Completeness of the screens and principal journeys in `design/PROPOSAL.md`.
3. Consistency with counting and correction rules (pending vs saved, retries, limits, late attribution, corrections).
4. Separation of personal and group contributions; privacy boundaries.
5. Inactivity, warning and deletion policy.
6. Accessibility and responsive behaviour (run it in a browser).
7. Any unapproved functionality, policy or technical commitment.
8. Whether simulated behaviour is clearly distinguished from real behaviour.

9. Whether rows G-076 to G-079 record what the Owner asked for without widening it, and whether the prototype matches them.

Rank findings Blocking, Medium or Low, with the file and the way to reproduce.
