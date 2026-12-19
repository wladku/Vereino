# Run: issue #1744 — generic tenant prefix deny and feature deny registry

- **Trigger**: cezar task `779316bd-fc7d-4976-8a26-003a3c7c3981` (workflow `vereino-issue`, issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue**: #1744 (Ask First for the new public contracts approved by the owner on 2026-12-18, recorded in the issue).
- **Branch**: `feat/issue-1744-generic-tenant-prefix-deny-registry`.
- **Spec**: none; the issue carries the contract and the done-when list.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #1744. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the API catch-all (`apiRequestGuard` patch #1027), the panel page catch-all, `foundation sync-role-acls-if-changed`
   (`lib/role-acl-defaults.ts`, `cli.ts`) and `club_core` `createClub`.
3. Pure registry and rules in `foundation/lib/tenant-deny.ts` (store on `globalThis` under `Symbol.for`, so route
   bundles and CLI copies share it; generic over the caller and container types to keep `lib/` platform-free, S4.9).
   Typed public wrapper `foundation/services/tenant-deny.ts`, exported from `@/modules/foundation`.
4. Feature strip `foundation/services/feature-deny.ts` with the shell-only tenant listing `listTenantsWithAcls`
   (`data/queries.ts`); `sync-role-acls-if-changed` strips at its end (both paths, only with an entry) and folds the
   entries into the hash (unchanged canonical form without one); new `foundation acl-deny status`; `createClub` strips
   after the club administrator step.
5. Catch-all patches: API answers 404 before `checkAuthorization` (a refused caller learns nothing of the route),
   `apiRequestGuard` unchanged after it; the panel catch-all shows `notFound()` before the page middleware. Auth and
   container are loaded only when a prefix matches.
6. Unit tests (`lib/__tests__/tenant-deny.test.ts`, the hash case in `role-acl-defaults.test.ts`): 100 % lines,
   branches, functions, statements of both files.
7. Integration test `ISSUE-1744-tenant-deny-seams` with a QA probe (`_fixtures/tenant-deny-probe/probe.mjs`) that
   registers fixture entries in its own process, calls the compiled API catch-all and runs the CLI commands in-process.
8. AGENTS.md: one sentence for the new shell-only cross-tenant listing; foundation README section; lesson
   `probe-loads-the-api-catch-all-in-plain-node`.

## Decisions

- **404 before the route's own auth checks**: otherwise a refused caller would see 401/403 and learn that the route
  exists. An entry gets `auth: null` for a caller without a session and decides itself.
- **Fail closed**: `allows` throwing or answering anything but `true` refuses; `appliesToTenant` throwing or answering
  anything but `false` applies.
- **Covering wildcards are stripped** (`pkg.*`, or `*`, for a denied `pkg.view`): leaving them would keep the denied
  access, and `acl-deny status` could never become empty.
- **Registration at module load** (top level of `di.ts`): the generated DI registry imports every `di.ts` statically at
  boot, so the entry exists before the first request without the catch-all creating a container to find out.
- **Strip on every sync run** with an entry (also `skipped`): an entry's tenants may change between deploys.
- **Panel page path not covered by the probe**: the page is a server component that reads `cookies()` outside a Next.js
  request. It calls the same `tenantPrefixDenied` the unit tests cover.

## Commands and results

- `yarn typecheck`: green (after `yarn generate` in the fresh worktree).
- Unit: `jest tenant-deny.test.ts role-acl-defaults.test.ts --coverage`: 53 passed, 100 % for both files.
- `yarn test:integration:vereino --filter ISSUE-1744`: the first five runs failed in the probe, each on a new step:
  (1) my mid-run refactor broke the build typecheck; (2) `ERR_MODULE_NOT_FOUND .../next/server`; (3) an async hook
  before the bootstrap gave `ERR_UNKNOWN_FILE_EXTENSION ".tsx"` (`packages/ui/src/admin/audience-picker.tsx`);
  (4) `next/link`; (5) `Duplicate command loader registration for key auth:commands:acl`; (6)
  `auth sync-role-acls is not registered`. Run 7: **1 passed (2.5m)**.
- `yarn test:integration:vereino --filter ISSUE-628`: **1 passed (5.5m)**.
- `yarn verify`: see the PR.

## Open problems / next steps

- No real entry is registered (out of scope); an optional package registers one at the top level of its `di.ts`.
