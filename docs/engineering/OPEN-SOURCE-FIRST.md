# Open-source-first engineering

**Applies to:** every significant capability in this project.

**Objective:** minimise unnecessary engineering and long-term maintenance, and keep effort on what makes this project different.

## 1. Core rule

Before building a significant capability from scratch, investigate whether a mature, actively maintained open-source package already provides it. Prefer reuse when the package:

- meets our functional requirements;
- supports our architecture and hosting;
- has an acceptable security and maintenance record;
- has a licence compatible with how we distribute or sell the product;
- can be integrated without weakening permissions, auditability or data ownership;
- has acceptable performance, reliability and maintenance costs.

## 2. Order of preference

1. Reuse an established package directly where practical.
2. Extend it through its supported APIs and extension points.
3. Build a thin integration layer.
4. Build bespoke functionality only where the package does not meet our actual requirements.

Avoid unnecessary forks and permanent maintenance of modified third-party code.

## 3. Project boundaries

No third-party package may independently redefine identity, permissions, audit, data retention, or any other rule `AGENTS.md` names as owned by this project. A package that can only work by owning one of those rules is unsuitable.

## 4. Cost and licensing

- Prefer free and open-source packages with permissive commercial licences where suitable.
- Review the exact licence of every package and optional module. Do not assume a whole ecosystem has one licence.
- Do not introduce paid subscriptions, enterprise editions or additional infrastructure costs without Owner approval.

## 5. When bespoke is acceptable

- No suitable maintained package exists.
- Existing packages cannot satisfy the architecture or security requirements.
- Integration costs exceed the cost of a focused implementation.
- Licensing or operational restrictions make adoption unsuitable.

Document the evidence and reasoning. Bespoke is never the default.

## 6. The assessment

Every significant capability needs one, in proportion to the capability and its risk. A few lines can be enough.

- **One credible candidate is enough** where it clearly meets the requirements. Don't add others just to compare.
- **No credible candidate:** record what was searched and why nothing was suitable. Leave the table out.
- **Proof of concept:** do a small one before committing to a high-impact choice, where it would give meaningful evidence. Where it wouldn't, record why.

Copy this into the issue or design:

```markdown
### Open-source assessment: <capability>
- **Requirements it must meet:**
- **Recommendation and reasons:** reuse / extend / thin layer / bespoke

| | Candidate | Another, only if useful |
|---|---|---|
| Package and exact version | | |
| Repository activity and maintenance | | |
| Licence of each package and optional module; commercial SaaS implications | | |
| Security history and known vulnerabilities | | |
| Fit with our runtime and hosting | | |
| Performance and reliability | | |
| Integration effort and ongoing maintenance | | |
| Functional gaps needing bespoke work | | |
| Conflicts with the project boundaries (§3) | | |
| Cost | | |

- **Proof of concept:** link and result, or why none is needed
- **Sources, with the date each was checked:**
```

Facts come from cited sources, or are marked `[verify]`.

## 7. How it fits the other rules

- **"Significant"** means a capability that would otherwise need its own module, or that handles security, authentication, cryptography, parsing or a published standard. Small helpers and bug fixes don't need an assessment. If unclear, do one.
- **When:** early enough to inform the design, and before a bespoke implementation is committed to.
- **An assessment is not approval.** A new dependency still needs the Owner's written approval.
- **Checkers** confirm that the assessment exists and that its evidence supports the recommendation.
