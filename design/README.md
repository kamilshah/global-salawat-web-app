# UX prototype (design only)

A clickable picture of the proposed first release, for Owner review. **Not product code.** It does not show that security, privacy, persistence, counting integrity, offline use or synchronisation work. All data is made up, nothing is stored or sent, and a reload resets it. It does not authorise implementation.

- **Open:** open `prototype/index.html` in any modern browser. No install, no network.
- **Demo controls** (top right): offline, limit reached, loading, empty, error, travelling, removed from a group, signed-out view, other messages, warning email.
- **Proposal and open decisions:** [PROPOSAL.md](PROPOSAL.md). **Checker task:** [CHECKER-HANDOVER.md](CHECKER-HANDOVER.md).
- **Tests of the simulated rules:** `npm test` (`tests/prototype/`).

The prototype also shows **public groups**, marked "proposal". They follow a plan that is not approved for building. How many people a total needs and the steps it is rounded to are placeholders. "Daily limit in public groups" in the demo controls lowers the limit so that it can be tried.
