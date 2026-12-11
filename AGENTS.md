# MeeMeals — instructions for coding agents

The key words MUST, MUST NOT, SHOULD, SHOULD NOT, and MAY in this repository's issues, specs, ADRs, and this file are to be interpreted as described in RFC 2119 and RFC 8174 when, and only when, they appear in all capitals.

## Principles

### 1. Work comes from issues
- Every change MUST trace to a GitHub issue on this repo. Each issue carries a milestone label (`M1`, `M2`), an area label (`area:api`, `area:web`, `area:infra`, `area:ci`), and a feature label (`feature:*`).
- A pull request MUST address one issue and MUST reference it (`Closes #N`).
- Work MUST stay inside the issue's Scope. Anything under "Out of scope" MUST NOT be built; follow-ups SHOULD be noted in a comment instead.
- Work MUST NOT start until the issues listed under "Depends on" are closed.
- If an issue is unclear, lacks what's needed to finish it, or conflicts with a principle or an ADR, the agent MUST NOT guess. It MUST comment with specific questions and add the `needs-info` label.
- Issues labelled `needs-human` MUST be skipped.

### 2. User experience and reliability come first
- When choices trade off, the agent MUST pick the one that keeps the user's experience and data safe over the one that is faster or more clever to build.
- User data MUST NOT be silently lost, overwritten, or evicted.
- Errors shown to users SHOULD say what happened and what to do next. Internal errors MUST NOT leak SQL text, driver messages, or stack traces.
- The simpler solution that works SHOULD be preferred over a more general one nobody has asked for.

### 3. Requirements are written in RFC 2119 terms
- Issues, specs, ADRs, and PR descriptions MUST state requirements with MUST / MUST NOT / SHOULD / SHOULD NOT / MAY.

### 4. Test with purpose
- Edge cases and the rules that matter (ownership, visibility, limits, auth failures) MUST have unit tests.
- Each functional area (meals, slots, calendar, shopping lists, auth) SHOULD have integration tests where behavior crosses layers — e.g. API handlers against a real Postgres, not mocks.
- Tests SHOULD NOT cover trivial code, framework behavior, or duplicate existing coverage.
- Tests MUST pass locally before a PR is opened, and in CI once CI exists. The PR description MUST say how the change was verified.
- CI/CD work belongs to the repo owner; agents MUST NOT add or change workflows unless an issue asks for it.

## Architecture decisions

Decisions live in `docs/adr/`; ADR 002 is current and wins over ADR 001 where they disagree. How the pieces fit is in `docs/design/mvp-system-design.md`.

- Items under an ADR's "Decided" MUST NOT be revisited in a PR. To challenge one, comment on the issue with `needs-info`.
- When an issue settles an item under "Delegated", the PR MUST record the outcome in that ADR's Log.

### Rules that MUST hold in every change
- Only the data-access layer in `api/` touches Postgres. Ownership and visibility checks MUST live in the SQL, not only in handlers.
- Soft-deleted rows MUST NOT appear in any API response.
- Private meals MUST NOT appear to anyone but their owner, except through that meal's own share link.
- Token verification MUST fail closed. No environment variable or flag MAY bypass authentication.
- Secrets MUST NOT be committed or exposed in Terraform outputs.
- Slot names MUST NOT be hardcoded anywhere; slots are user-defined data.
- AWS resources MUST be defined in Terraform. No NAT gateway, no SSH access.
