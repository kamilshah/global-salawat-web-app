# Independent repository and deployment audit

**Assessment date:** 26 December 2026  
**Repository:** `kamilshah/global-salawat-web-app`  
**Status:** Evidence snapshot and recommendations; not an approval to implement, deploy, spend, change DNS, or launch.

## 1. Executive summary

The repository contains a project-template `main` branch and substantially more advanced application work on separate Claude-generated branches. The application branch is not merged to `main`. A Cloudflare setup guide in the small-test branch instructs the operator to configure `claude/small-test` as the Cloudflare **production branch**. The Owner has clarified that this branch was intended for a small technical test, not a public product launch.

This is a deployment-governance mismatch. The Cloudflare label “Production” describes the configured deployment environment/branch role; it does not, by itself, establish that the Owner approved a public product launch. Conversely, it is not safe to assume that a deployment configured this way is isolated or harmless. The actual Cloudflare configuration, deployed URL, access controls, data contents and deployment history were not available for direct inspection during this audit.

**Recommendation:** preserve the existing deployment and evidence while preventing further unreviewed pushes to `claude/small-test`; verify exposure and data; then establish a separately controlled test environment. Do not delete or disconnect the existing deployment as an initial response. No Cloudflare setting was changed by this audit.

## 2. Scope and evidence limitations

This assessment draws on GitHub repository/branch/PR metadata, inspected source and documentation, issue and decision-log content, and the Owner's clarification of intended test scope.

It is a point-in-time review, not a fresh execution of the full test suite or a penetration test. The following were not independently verified:
- Current Cloudflare account settings, configured production branch, deployment status, routes/domains, access policies or secrets.
- Whether the deployed application is publicly reachable, indexed, or protected by Cloudflare Access.
- Whether any real user, personal, religious-activity or other non-synthetic data exists in any environment.
- Runtime behaviour in a deployed browser, current production logs, or current resource consumption.
- The exact cause of the failed GitHub Actions run; available run metadata did not establish a billing/spending-limit cause.
- Legal compliance or the applicability of specific legal duties to the final service.

Code findings below are based on source inspection. They should be reproduced with focused tests and an independent review before being treated as confirmed runtime defects.

## 3. Repository and pull-request state

At the time of inspection:
- `main` was the project template at `2a247db`.
- `claude/small-test` was at `d15fcbd`, 23 commits ahead of `main`.
- `claude/group-admin-fixes` was at `5e50a0e`, 24 commits ahead of `main` and one commit ahead of `claude/small-test`.
- `claude/product-brief` also existed; it was an ancestor of `claude/small-test`.
- The application branches contain substantial application, database, authentication, group, test, configuration and documentation work, but that work is not merged to `main`.
- PR #4 was open and draft, based on `main`, with head `d8b494d`. It had no submitted reviews at the time of inspection. Its evidence referred to an older SHA (`49201ec`), so that evidence was stale relative to the PR head.
- PR #4's product brief placed groups, custom types, shared library and Dua in the core release, which conflicts with the narrower Ramadan MVP recommendation recorded in issue #17.
- The decision log on `main` contained G-001 only, while the small-test branch contained G-001 through G-018. The unmerged branch decisions must be reconciled individually; their presence in a branch is not evidence of Owner approval.
- The PR #4 CI run inspected (run `51954113562`) had one failed `check` job and no recorded steps/logs available to establish the cause. A claim that billing caused the failure is **unverified**.
- The repository's branch-protection/ruleset enforcement could not be verified. The inspected branch metadata reported branches as unprotected; ruleset inspection was unavailable under the connected GitHub access/plan constraints.

**Disposition:** keep PR #4 draft and unmerged until it is refreshed against current `main`, its evidence is regenerated for the exact head SHA, the product brief and decision log are reconciled, and independent review and CI evidence are available. Do not merge the application branch merely to make the prototype deployable.

## 4. Cloudflare deployment governance

### Verified from repository evidence and Owner clarification
- `claude/small-test` includes `docs/operations/TEST-SETUP.md`, which instructs the operator to connect the repository to Cloudflare and designate `claude/small-test` as the **production branch**.
- Cloudflare Git integration/build activity was visible through repository bot activity.
- The Owner clarified that the branch was intended for a small technical test, not a public product launch.

### Not verified
- The currently configured production branch in the Cloudflare account.
- Whether the existing deployment is live, publicly accessible, password/access protected, or connected to a custom domain.
- Whether automatic production deployments are currently enabled.
- Whether the deployed environment contains only synthetic data.

### Required containment and verification
1. Ask all contributors and agents not to push to `claude/small-test` until the deployment configuration is understood.
2. Preserve the branch, deployment and relevant logs as evidence; do not delete or disconnect them as the first action.
3. In Cloudflare, inspect the project type (Workers or Pages), production branch, preview branch behaviour, deployment history, domains/routes, access policy, environment variables/secrets and data bindings.
4. Establish whether the deployed app is publicly reachable and whether any non-synthetic data or credentials have been used. Do not paste secrets into GitHub issues or audit documents.
5. Apply the least disruptive control to prevent automatic production deployments while preserving the current deployment for investigation.
6. Create a distinct test environment/branch with synthetic data and explicit access controls. Confirm that test pushes cannot update the production deployment.
7. Record the exact configuration and obtain explicit Owner approval before any future public production release, DNS change, paid service activation or real-user data processing.

A Cloudflare environment being labelled “Production” is not proof of public launch approval. It is nevertheless a significant deployment control that must be verified rather than inferred.

## 5. Source-inspection findings

The following are observations from inspecting the application branch source. They are **not claims that the behaviours were reproduced in a live deployment**.

### 5.1 Count integrity and attribution
- The inspected `/api/totals` route required authentication; no public aggregate-only endpoint was identified.
- No effective per-account daily cap or application-level rate limiter was evident in the inspected save path. A save accepted a batch/count value up to 100,000; repeated requests could therefore warrant abuse and resource-exhaustion testing.
- Basic duplicate protection exists for ordinary retries using the same entry identifier. However, reuse of an identifier with a different user or amount appeared to return success rather than an explicit conflict.
- The inspected correction path used soft deletion rather than a distinct, auditable correction operation.
- Account deletion appeared to remove entry records and personal totals while leaving global/group aggregates. There was no clearly identified anonymous contribution ledger/reconciliation design in the inspected code. The intended deletion and aggregate-retention semantics need a product/privacy decision before implementation is relied upon.
- The entry identifier also appeared to serve as the idempotency record. If such records are later deleted for retention, a sufficiently late retry may be able to count again unless a durable idempotency strategy is designed.
- Daily totals were not identified; the inspected date handling used UTC. The product's definition of a day/time zone remains to be decided.
- Count writes appeared to use a single batch, and ordinary retries with the same identifier were generally protected against double increments. These are positive foundations, not proof of full correctness.

### 5.2 Offline and account separation
- The local pending queue used browser local storage and held count/sending/group information without an evident user-scoped namespace.
- Manual sign-out cleared the queue, but an expired session did not appear to do so. This creates a potential cross-account queue exposure if another account signs in on the same browser.
- No service worker/background sync mechanism was identified. Pending counts may survive while a page remains open, but reliable offline recovery after closing/reopening the app was not established.

### 5.3 Personal and group data visibility
- The inspected group-admin endpoint exposed a running member total/all-time figure. This needs reconciliation with G-013's intended visibility and retention policy (individual figures only within the G-005 window, then monthly totals).
- Group functionality in the prototype does not constitute approval of groups, invitations, membership administration or group data visibility for the G-012 technical test.
- Group deletion, membership departure, contribution attribution and aggregate reconciliation need a coherent lifecycle design before release.

### 5.4 Authentication and security
- The inspected implementation used Google sign-in; the previously discussed email-link option remained unresolved.
- No age declaration/gate was identified.
- Session code appeared to use a 400-day rolling session renewed on use. This requires a deliberate security decision and independent review; it must not be treated as an approved session policy.
- No app-level rate limiter or explicit security-header policy was evident in the inspected source. Confirm framework/platform defaults and add tests rather than assuming protection.
- Authentication callback CPU measurements must use reproducible repeated tests across the complete authentication/session lifecycle. A single successful 23 ms wall-clock measurement does not establish Worker CPU usage or free-tier suitability.

### 5.5 Privacy and user rights
- No user-facing privacy notice or data-export flow was identified in the inspected source.
- The service may process religious activity linked to identifiable users. Treat this as potentially special-category personal data and assess UK GDPR Article 6 and Article 9 conditions, DPIA need, data minimisation, retention, deletion, DSAR handling, processor/subprocessor arrangements, international transfers and security before real-user use.
- The user's preferred identity direction is minimal: authenticate a login channel, retain necessary authentication/session material and a user-provided display name; do not verify real-world identity or collect identity documents. This is a product direction, not a substitute for privacy assessment.
- The user's preferred age direction is under-13 participation through a parent-managed adult account, with no separate child account by default; ages 13–17 may have accounts only with age-appropriate safeguards and legal assessment. This preference still needs formal decision-log reconciliation and does not itself authorise implementation.
- Children's Code applicability and Online Safety Act applicability require a feature-specific/legal assessment. Do not claim either that the service is compliant or that the OSA definitely applies without that assessment.

## 6. Product scope and decision-log reconciliation

### Ramadan MVP
Issue #17 records a working recommendation for a narrow MVP: minimal authentication, personal Salawat counting, manual entry, daily/lifetime totals, server-authoritative writes, idempotency, retries/reconciliation, traceable corrections, a Global aggregate and essential privacy/security/operations.

Groups, invitations, Dua, shared library, custom recitation types, audio, Yasin, Khatam, chat/comments, social feeds, leaderboards and automation were recommended for deferral unless the Owner explicitly decides otherwise. This is a recommendation, not a final scope approval.

The preliminary estimate in #17 (8–12 engineering person-weeks) is not a commitment or delivery guarantee. Dates/checkpoints are planning targets, not authorisation to skip safety, privacy, reliability, independent review or release gates.

### G-014 through G-018
The small-test branch's additional decision entries need individual reconciliation. The audit did not find a basis for blanket acceptance of all entries:
- G-014: the broad Owner request and the Builder's chosen test scope are not equivalent; it is not blanket approval of expanded features.
- G-015: sign-out/account-deletion code in a prototype does not, by itself, authorise those behaviours as part of the G-012 test.
- G-016: the exact original approval context for the long-lived session setting was not recovered; the 400-day rolling session requires explicit security review.
- G-017: group-admin handover depends on group/membership/deletion behaviour not authorised by the narrow G-012 test.
- G-018: a request to display an image does not establish re-use rights or licensing.

The G-012 test scope remains a small sign-in/counter technical test using synthetic data and only the specifically approved test elements. It is not blanket authority for groups, invitations, account lifecycle features, public release, paid services or real-user data.

## 7. Cost and capacity evidence

Cloudflare Free-tier suitability remains an unproven hypothesis. Do not infer that a single request measurement or a successful small test demonstrates service capacity.

The existing investigation work packages (#11–#16) should establish:
- Current provider limits and applicable terms from primary sources.
- Realistic low/base/high usage scenarios and headroom.
- Complete authentication lifecycle CPU measurements, including repeated and concurrent runs.
- Count-write amplification, D1 reads/writes, retries, bursts, abuse and safe degradation.
- Storage, email, backup, recovery, monitoring and operational costs.
- Free-tier exhaustion behaviour and explicit breakpoints where a paid plan/service would be required.
- Portability and exit strategy.

No paid plan, paid service, provisioning or spend is authorised by this report.

## 8. Priority actions

| Priority | Action | Evidence required | Authority |
|---|---|---|---|
| P0 | Pause pushes to `claude/small-test` | Contributor/agent acknowledgement | Operational containment; no product scope expansion |
| P0 | Inspect Cloudflare project and deployment settings | Screenshots/exported non-secret settings, deployment history, routes/domains | Owner review before changes |
| P0 | Verify public exposure and data classification | Access test and confirmation that data is synthetic or documented incident assessment | Owner/privacy review |
| P1 | Separate test from production deployment | Demonstrated branch/environment isolation and access controls | Explicit Owner approval for configuration changes |
| P1 | Reconcile G-014–G-018 and decision logs | Individual decision records with source/context and status | Owner |
| P1 | Reproduce count, queue, deletion, session and group findings | Focused automated tests and independent Checker report | Separate implementation/test authorisation where needed |
| P1 | Complete privacy, age/safeguarding and security assessment | Documented assessment, decisions and unresolved legal advice | Owner; trustee/legal/privacy approval where applicable |
| P1 | Complete free-tier and capacity work (#11–#16) | Reproducible measurements and cost model | Owner review |
| P2 | Refresh PR #4 and reconcile MVP scope | Evidence tied to current SHA, consistent docs/decision log, independent review and CI | Owner merge approval |

## 9. Explicit non-approvals

This audit does **not**:
- Approve merging PR #4 or any application branch.
- Approve implementation of groups, invitations, account deletion, expanded test features or any unapproved decision-log entry.
- Approve a public product launch or production deployment.
- Approve DNS changes, paid plans/services, provisioning or spend.
- Approve collection or processing of real user/donor/religious-activity data.
- Establish legal compliance or replace legal/privacy advice.
- Authorise changing or deleting the current Cloudflare deployment.

## 10. Suggested follow-up records

Keep this report as the dated audit snapshot. Track remediation in discrete GitHub issues/PRs, linking back to this document and recording evidence, owner, status and approval. Update this report only through a new dated addendum or reviewed change so the original assessment remains auditable.

---
*Prepared from the repository and evidence available on 26 December 2026. Findings should be revalidated against current branch heads and live Cloudflare configuration before operational action.*
