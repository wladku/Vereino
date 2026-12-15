# Run: #1570 — declaration link shows the place and the "confirm by" deadline

- **Date:** 2026-12-15
- **Agent / tool:** Claude Code (claude-opus-5-5), cezar run `73ff0d1b` (`vereino-issue`), `om-auto-fix-issue` with the repo-local override
- **Trigger:** issue #1570 labelled `cezar` (owner issue; additive contract approved on #1541, decision item 1)
- **Spec / issue / branch:** `.ai/specs/implemented/2026-11-14-vereino-parity-groups-and-activities.md` (REQ-A07), club spec REQ-017; #1570; branch `feat/issue-1570-declaration-link-place-deadline`
- **Status:** completed

## Goal

The personal declaration link (`/club/d/[token]`, M-14) names where the session is and until when to answer; after the deadline of a `confirm` session it says so and disables the controls instead of letting a tap end in 409 `declaration_deadline_passed`.

## Steps

1. Duplicate guard: only this run of #1570 queued or running. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `readDeclarationLink` (`activities/services/declaration-links.ts`) adds `session.place` (club place name via `findPlaces`, or the typed venue name) and `session.confirmBy` (`confirmByIso` of `effectiveConfirmByMinutes(kind, …)`, so null for `absence_only`).
3. Route `GET /api/activities/declaration-links/{token}`: `pageSchema` and the `openApi` description gain both fields; header comment updated.
4. `DeclarationLinkView.tsx`: the place under the time (`declaration-link-place`), "Confirm by {at}" / "Deadline passed {at}" (`activities.deadline.confirmBy` / `.passed`, `formatDeadline` in the club zone; `declaration-link-deadline` with `data-passed`), controls disabled after the deadline; a 409 `declaration_deadline_passed` refetches the page and marks the deadline passed even when the device clock is behind.
5. New integration test `ISSUE-1570-declaration-link-place-deadline` (375 px): API fields for a match with a deadline, a training and an away sparring at a typed venue; the page before the deadline, a stale page's 409 refreshing into the passed state, a fresh read after it.
6. Spec changelog file for the two additive fields.

## Decisions

- Used the placeholder keys `activities.deadline.confirmBy` / `activities.deadline.passed` ("Confirm by {at}", "Deadline passed {at}") instead of concatenating `activities.deadline.label` / `.over` with the date: one localized sentence, same wording as the other member surfaces (club-client, attendance page). Both exist in en and pl.
- The page decides "passed" from the browser clock at render plus the server's 409; the server remains the authority (it refuses after the deadline anyway). No extra `deadlinePassed` field, to keep to the two approved fields.
- No "write to the coach" hint: the link holder may be the participant themself, and the existing hint wording is child-specific.
- No new route, so the isolation inventory entry is unchanged; additive response fields need no BC steps (`BACKWARD_COMPATIBILITY.md` §1).

## Files changed

- `packages/app/src/modules/activities/services/declaration-links.ts`
- `packages/app/src/modules/activities/api/declaration-links/[token]/route.ts`
- `packages/app/src/modules/activities/components/public/DeclarationLinkView.tsx`
- `packages/app/.ai/qa/tests/activities/ISSUE-1570-declaration-link-place-deadline.spec.ts` (new)
- `.ai/specs/changelog/2026-11-14-vereino-parity-groups-and-activities/2026-12-15-issue-1570-declaration-link-place-deadline.md` (new)
- this log

## Commands and results

- `yarn generate`, `yarn typecheck` — pass.
- `yarn test:integration:vereino --filter ISSUE-1570` — 1 passed (2.0 m); again after the lint fix — 1 passed (2.0 m).
- `yarn test:integration:vereino --filter TEST-017` — 1 passed; `--filter ISSUE-192` — 1 passed.
- `yarn verify` — first run failed at `lint`: `DeclarationLinkView.tsx 185:68 error: Cannot call impure function during render` (`Date.now`). Fixed by comparing the deadline with `query.dataUpdatedAt` (the time the page was read; a refetch after a 409 updates it). `yarn verify --from lint` — all 23 steps passed (the steps before lint had passed in the first run).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None.
