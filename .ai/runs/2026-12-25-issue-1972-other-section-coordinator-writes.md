# Run: #1972 — another section's coordinator changes nothing of a section's club events and sessions

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1972, filed by the owner from the test coverage review #1960).
- **Issue / branch:** #1972 / `test/issue-1972-section-coordinator-activities-access`.
- **Specs:** `.ai/specs/implemented/2026-11-18-vereino-club-events-with-parts.md` (AC-T01, TEST-T16), `.ai/specs/implemented/2026-11-14-vereino-parity-groups-and-activities.md` (AC-A12).

## Steps

1. Duplicate guard: no other queued or running run for #1972. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the existing coverage (TEST-T01, TEST-T04, TEST-T06, TEST-T08, TEST-A16) and the routes' metadata: the part and file write routes require `activities.manage`; the occurrence PATCH requires `activities.coach` and then the section scope.
3. Added `packages/app/.ai/qa/tests/activities/ISSUE-1972-other-section-coordinator-writes.spec.ts`: the academy's club event with a group part, an open part and a poster, and an ordinary Trampkarz session. Ewa (coordinator of the fitness section) is refused (403) event update and cancel, part create, update, delete and cancel, poster delete and the session move; Piotr (coach, no `activities.manage`) is refused the four part routes. The event (status, description, `updatedAt`, parts with `updatedAt`, files) and the session (times, status, `updatedAt`) are unchanged afterwards. Rafał (academy coordinator) then succeeds on each call (control), ending with the cancellation of the event.
4. Ran the test locally, then `yarn verify` and `yarn guard`.

## Decisions

- Test only, as the issue's rules require; no product code changed, since every refusal held.
- The refusals run one after another (thunks), so a write that slipped through could not race the others and the "unchanged" check stays meaningful.
- The part cancellation is probed on an open part: the cancel route serves open parts (a group part's session is cancelled through the occurrence routes, covered by TEST-T04).

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1972`: `1 passed (3.8m)`; again after the lint and type fixes: `1 passed (3.8m)`.
- `yarn verify`: first run failed at `typecheck:qa` (`error TS2339: Property 'status' does not exist on type 'ClubEventBody'.`, fixed with `toMatchObject`), then at `lint` (two `@typescript-eslint/no-unnecessary-type-conversion` errors on `String(posterLock)`, removed); `yarn verify --from typecheck:qa`: `[verify] all 24 step(s) passed` (the first four steps had passed in the first run; only the test file changed since).
- `yarn guard` (compared with `7eee7848f`): no blocking findings.

## Open problems / next steps

- None; no access defect found.
