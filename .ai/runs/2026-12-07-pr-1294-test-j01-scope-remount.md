# Run: PR #1294, fix the failing integration shard 9/9 (TEST-J01)

- **Trigger:** cezar `vereino-pr` run: the required check `integration (shard 9/9)` on PR #1294 (issue #1244) concluded FAILURE.
- **Spec:** none touched (the failure is in the `groups` module, outside the PR's facilities scope).
- **Branch:** `feat/issue-1244-renter-billing-details` (worked on a detached HEAD at `9cd7c1701`, pushed with `HEAD:` to the branch).

## Cause

CI run 47855586051, job `integration (shard 9/9)`: `TEST-J01-places-and-settings.spec.ts:230` failed on both attempts.
After typing `0` into the places limit and clicking Save, the field error "Enter a whole number from 1 to 500" never
showed. The Playwright trace showed `GET /api/groups/age-categories?seasonId=…` twice (0.5 s apart) and the Save sending
`PUT /api/groups/groups` 200, so the `0` was gone before Save.

`GroupPublicForm` renders its CrudForm only while `useAgeCategoryRange` is ready. That query's key holds
`useOrganizationScopeVersion()`. The first backend page of a session (after `signInBrowser`) has no organization cookies
to seed its scope (lesson `admin-lists-load-once-scope-seed`), so the switcher's late answer bumps the version, the
lookup goes back to pending, the form unmounts to "Loading…" and remounts with its initial values: the typed value is
lost. On the local machine the switcher answered before the fill, so the test passed (1 passed, 35 s).

## Fix

- `groups/components/AgeCategoryHint.tsx`: `useAgeCategoryRange` keeps the same season's previous list as
  `placeholderData` while the new scope version loads, so the lookup stays ready and the form stays mounted; CrudForm
  keeps user-edited fields when its `initialValues` change.
- `TEST-J01`: holds `/api/directory/organization-switcher` until the `0` is typed, then releases it, waits for the
  scoped lookup and asserts the value stayed (the TEST-L23 pattern), so the race is certain instead of CI-only.
- Lesson `admin-lists-load-once-scope-seed` gains the "form gated on a scope-keyed lookup" paragraph.

## Decisions

- Fixed the component rather than only waiting in the test: a real user typing on the first page after sign-in loses
  the input the same way.
- No base merge: the PR had no conflicts with `main`.

## Commands and results

- `yarn test:integration:vereino --filter TEST-J01` on the PR head before any change: 1 passed (could not reproduce locally).
- `yarn typecheck`, `typecheck:qa`, `lint`, `format:check`, `qa-texts:check`, `lessons:check`: all exit 0.
- Guarded TEST-J01 with the `AgeCategoryHint.tsx` change reverted: failed on both attempts at line 246,
  `expect(limitInput).toHaveValue('0')` — `Expected: "0"`, `Received: ""` (the race reproduced locally).
- Guarded TEST-J01 with the fix: 1 passed (34.9 s).
- TEST-L23 (the team form's birth-years hint, the hook's other caller): 1 passed (22.7 s).

## Open problems / next steps

- None for this failure; the merge train takes the PR once CI is green.
