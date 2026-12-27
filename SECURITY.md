# Security policy

## Status of this project

Global Salawat is an early-stage project and is **not approved for production use**. There is no supported release and no supported version. Please do not use it for anything that matters, and do not enter real personal or religious-recitation data into any test deployment.

## Reporting a vulnerability

Please report a vulnerability **privately**. Do not open a public issue, pull request or discussion about it.

1. Use GitHub: **Security → Report a vulnerability** on this repository. If that option is not shown, private reporting has not been switched on yet. In that case, do not post details publicly; use the contact below.
2. Contact: [TBD: the Owner must add a monitored security contact; none exists yet].

**At the time of writing (26 December 2026) private reporting is switched off and no contact is set, so there is no working private route.** The Owner needs to enable it. Until then, if you find something serious, avoid posting exploit details in public issues.

Please include what you found, how to reproduce it, and what you think the impact is. Use synthetic data only. Never include personal data, real credentials or someone else's secrets in a report, issue, PR, log or test fixture.

## What to expect

This is a small project run by its Owner. Reports are read on a best-effort basis, with no promised response time and no bug bounty. Please give the maintainer reasonable time to fix a problem before telling anyone else.

This document does not grant permission to access other people's data, to disrupt any service, or to test infrastructure you do not own. Test against your own local copy.

## Safety and abuse reports (planned, not built)

This is separate from reporting a vulnerability (above). Group features do not exist yet; this records the Owner's decision of 27 December 2026 (issue #37, O-2) so the process is not lost.

- When groups exist, any group member will be able to report another member, group content or a safety concern through an in-app reporting route. Reports go to the designated platform safety contact. The Owner has designated one; the address is held in the Owner decision register (issue #37, section 3a) and is not written here, because the repository's privacy scan rejects an address at a domain that is not on its allow-list. The Owner decides whether to change that (issue #37, question Q1).
- Platform operators may suspend or remove access for abuse or safety reasons. The reason is recorded and the access is appropriately authorised.
- Group owners may remove members from their own groups. They cannot edit or delete another member's contributions.
- No external legal, privacy or safeguarding assessment has been completed. Those assessments are launch gates (decision OD-D), and no real participant data may be used before they are done.

## Scope

In scope: the code and documents in this repository.

Out of scope: third-party services and libraries (report those to their own projects), and any deployment you do not run yourself.

## Known issues

Known weaknesses of the prototype are listed in the open issues and in `docs/audit/open-source-readiness.md`. Those are not secrets, but please still report anything new or any way to exploit them.
