# Run: issue #1957, the tenant prefix deny compares paths case-sensitively

- **Trigger**: cezar `vereino-issue` run `cd24120e-3b98-40c3-a5ca-0e03805481ba` (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue**: #1957 (security report since 2026-12-06, unit PR #1745; minor, OWASP A01).
- **Branch**: `fix/issue-1957-tenant-prefix-deny-case`.
- **Route**: `debugging` + `umes`, direct fix (no spec).

## Goal

`matchingPrefixDenies` matches a path whatever its letter case, as the platform route matcher does, with 100 % unit
coverage of `tenant-deny.ts` kept.

## Steps

1. Duplicate guard: no earlier queued or running run for #1957. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Confirmed the cause: `matchRoutePattern` in `@open-mercato/shared/dist/modules/registry.js` compares static segments
   with `toLowerCase()`; `prefixMatches` in `foundation/lib/tenant-deny.ts` used plain `===`/`startsWith`.
3. Fix: `normalizePrefix` lower-cases a registered prefix (and validates against `[a-z0-9_-]`), `matchingPrefixDenies`
   lower-cases the request path before comparing. Both the API and page kinds go through it.
4. Unit tests: mixed-case paths match; a different-case path sharing only a textual prefix (`/API/Fixture_ModX`) and a
   wrong-kind path do not; mixed-case prefixes are stored lower-cased; `tenantPrefixDenied` refuses a mixed-case path.
5. Integration: `ISSUE-1744-tenant-deny-seams` gains two probes through the real API catch-all: `/api/People/Persons`
   answers 200 to the allowed club (the platform reaches the route in mixed case) and 404 to the refused one.
6. Lesson `path-guards-match-paths-ignoring-case`.

## Decisions

- A prefix registered with an upper-case root (`/API/pkg`) is now accepted and stored as `/api/pkg` instead of being
  rejected; it denies exactly what the router reaches, so failing closed is not weakened.
- Next.js file routing is case-sensitive for the `api`/`backend` directories themselves, so the integration probe varies
  only the segments after `/api/`.
- No upstream report: the platform's case-insensitive matching is its own behaviour, not a defect; the gap was local.

## Commands and results

- `npx jest src/modules/foundation/lib/__tests__/tenant-deny.test.ts --coverage …` → 52 passed, `tenant-deny.ts` 100 %
  statements/branches/functions/lines.
- `yarn lessons:check` → valid.
- `yarn test:integration:vereino --filter ISSUE-1744` → 1 passed (2.7m), with the two new mixed-case probes.
- `yarn verify` → all 28 step(s) passed.
- `yarn guard` → no blocking findings.

## Incident

While stopping this run's own `yarn verify` (started in parallel with the integration test, whose final `build` step
would have rewritten `.next` under the running test server), the run sent SIGTERM to pid 1933933 matched by its command
line `timeout 3000 yarn verify` before checking its working directory; it was the gate of another cezar run (worktree
`542b8607-8914-4131-b9a2-ed609cedd9a5`). That run's gate was interrupted and needs to be run again. This run's own
verify had already been stopped by the tool. Rule followed afterwards: check `/proc/<pid>/cwd` before signalling a pid.

## Open problems / next steps

- None for the fix.
