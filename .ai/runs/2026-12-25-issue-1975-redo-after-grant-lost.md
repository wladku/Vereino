# Run: a redo is refused after the user lost the grant (#1975)

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1975, filed by the owner from the test coverage review #1960).
- **Issue / branch:** #1975 / `test/issue-1975-redo-refused-after-grant-lost`.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-foundation-primitives.md`, AC-F01 (undo and redo re-check the current scope).

## Steps

1. Duplicate guard: no other queued or running run for #1975. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read `foundation/TEST-F01-authorize-scoped.spec.ts`: it proves the undo refusal after the `club_admin` grant ends, and a redo only while the grant is held.
3. Added `packages/app/.ai/qa/tests/foundation/ISSUE-1975-redo-after-grant-lost.spec.ts`: update a person, undo it, end the administrator's `club_admin` assignment, redo → 403 `scope_denied`; restore the grant with the idempotent `people bootstrap-admin`, sign in again, the person is still undone, the same redo → 200 and the value is back.
4. First local run: the refusal passed; the control failed because the read after restoring the grant answered without a body (401).
5. Second run, with `getAuthToken` after the bootstrap: still 401. Cause: regaining `club_admin` grants the staff second-factor requirement, so `syncAuthRoles` deletes the user's sessions (DD-2F10, `foundation/services/roles.ts`), and `getAuthToken` returned its cached token for the same credentials, whose session was gone. The test now signs in uncached with `signInWithPassword` (completes the second factor) before the control; a redo is `redo_self`, so it is the same user.
6. Extended the lesson `get-auth-token-caches-tokens-per-credentials` with this case (no new lesson: same rule).

## Decisions

- A new file instead of a new step in TEST-F01: TEST-F01 already ends the grant at its end for the undo, and a separate file keeps both scenarios readable and independently runnable.
- Grant restored with `bootstrapAdmin` (CLI job command, adds an active `club_admin` assignment only when none is active and syncs roles inline) rather than a second administrator: fewer moving parts.
- Test only, no product code change (issue rule). No defect found: redo goes through `execute` → `authorizeScoped` with the current grants.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1975` (first version): `1 failed` at the control read (`Expected: "Ola"`, `Received: undefined`); the refusal assertions before it passed.
- Second version (cached `getAuthToken`): `1 failed`, `Error: {"error":"Unauthorized"}`, `Expected: 200`, `Received: 401` at the control read.
- Third version (`signInWithPassword`): `1 passed (3.5m)`, test `34.3s`.
- `yarn verify`: `[verify] all 28 step(s) passed`.
- `yarn guard` (compared with `7eee7848f`): no blocking findings.

## Files changed

- `packages/app/.ai/qa/tests/foundation/ISSUE-1975-redo-after-grant-lost.spec.ts` (new)
- `.ai/lessons/get-auth-token-caches-tokens-per-credentials.md`
- this run log

## Open problems / next steps

- None.
