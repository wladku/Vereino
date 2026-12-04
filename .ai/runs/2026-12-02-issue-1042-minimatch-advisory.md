# Run: minimatch 9.x/10.x advisory in dev tooling (#1042)

- **Trigger:** Cezar run of `om-auto-fix-issue` for issue #1042 (label `cezar`), 2026-12-02. Issue filed by the December dependency advisory audit (#1033).
- **Branch:** `docs/issue-1042-minimatch-advisory`. No spec: a dependency triage decision (`direct`).
- **Decision source:** owner comment on #1042 (2026-12-02, `OWNER`): recommendation confirmed — path 1 through Renovate, no `resolutions`; dismiss the rest of Dependabot alert #93 as not reachable.

## Findings

- Alert #93 (`GHSA-c859-jr93-m5j4`, `minimatch.escape()` output does not match the literal input; vulnerable `>= 7.4.0, <= 11.0.7`, first patched 11.0.8), manifest `yarn.lock`.
- `yarn.lock` resolves `minimatch` 9.0.9 (`^9.0.4`: `glob` 10 ← `archiver-utils` ← `testcontainers`; `test-exclude` ← jest coverage) and 10.2.6 (`^10.0.1`, `^10.2.2`: `@typescript-eslint/typescript-estree`, `@ts-morph/common`, `glob` 13). All are dev and build tooling.
- Every pattern these copies expand or escape comes from our own configuration (coverage globs, lint file lists, testcontainers copy lists), never from a user, so neither advisory is reachable.
- The sibling alert #65 (`GHSA-g3hv-75wg-m249`, globparts DoS) was already dismissed as `tolerable_risk` in #741 with the same reasoning.
- The four workspaces declare `typescript-eslint ^8.71.2`; 8.74.0 (`minimatch ^11.0.1`) comes through Renovate's "development dependencies (non-major)" group (Dependency Dashboard #731). No open Renovate PR for it at the time of the run. Note that 11.0.1–11.0.7 are still inside the vulnerable range of #93; this does not matter once the alert is dismissed as not reachable.

## Steps

1. Duplicate guard: no other queued or running run for #1042.
2. Claimed #1042 (assignee, `in-progress`, `🤖` claim comment).
3. Dismissed Dependabot alert #93: `state=dismissed`, `dismissed_reason=tolerable_risk`, comment (256 characters, the API allows 280): "minimatch 9/10 come only via dev tooling (glob/archiver-utils, test-exclude, typescript-eslint, ts-morph). All patterns are fixed in our config, never user input: not reachable. Fix only in 11.0.8; typescript-eslint 8.74 via Renovate. Owner decision #1042." The first attempt with a longer comment was refused: `Invalid property /dismissed_comment: Only 280 characters are allowed; 386 were supplied. (HTTP 422)`.
4. Wrote this run log; opened a docs-only PR that closes #1042.

## Commands and results

- `yarn verify`: all 25 steps passed in one run.
- `yarn guard`: no blocking findings.

## Files changed

- `.ai/runs/2026-12-02-issue-1042-minimatch-advisory.md` (this log)

No code, dependency, `resolutions` or lockfile change, as the owner decided.

## Open problems / next steps

- None. The old `minimatch` copies leave the tree as upstream (`archiver-utils`, `babel-plugin-istanbul`/`test-exclude`, `ts-morph`) release on `minimatch` 11 and Renovate picks them up.
