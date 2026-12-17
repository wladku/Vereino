# Run: issue #1710 — facilities slot dialog offers the competition type

- **Trigger:** cezar `vereino-issue` run (`issue.labeled`, label `cezar`), skill `om-auto-fix-issue` with the repo-local override.
- **Issue:** #1710 (owner-authored, `feature`, `priority-low`, `risk-low`); follow-up of #1637 / PR #1672.
- **Spec:** `.ai/specs/2026-12-11-vereino-any-discipline.md` (REQ-AD07, DD-AD06) — changelog file `2026-12-17-issue-1710-slot-competition-type.md`.
- **Branch:** `fix/issue-1710-club-event-competition-type`.

## Goal

The "For a group" kind of the facilities slot dialog offered only `tournament` and `other` (`places-client.ts` `EVENT_TYPES`), so a group of a no-opponent discipline (swimming) could not book a place for a `competition`.

## Steps

1. Duplicate guard: no other queued or running run for #1710. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run, worktree and branch).
2. Classified as a small, spec-covered UI change (the spec already decides DD-AD06 "offered, not enforced"); no new contract, migration or dependency — no Ask First item.
3. Added `SLOT_EVENT_TYPES`, `slotEventTypes(discipline)` and `slotEventType(current, offered)` to `facilities/lib/slot.ts`, reading `@vereino/core` `disciplineTemplate` (a facilities file may not import `activities`' lib by value — the eslint module boundary). Unit tests in `lib/__tests__/slot.test.ts`.
4. `ClubBodies.tsx` `GroupBody`: the radio lists the chosen group's offered types (`EventGroupOption.discipline`, already returned by `GET /api/activities/events/options`); the shown and posted type is the derived `slotEventType`; a group change resets the type when it is no longer offered. Added `data-testid="facilities-slot-type"` to the radio group. Removed the now unused `EVENT_TYPES` from `places-client.ts`.
5. en/pl label `facilities.places.book.type.competition` ("Competition" / "Zawody").
6. Integration test `packages/app/.ai/qa/tests/facilities/ISSUE-1710-slot-competition-type.spec.ts`: a coach of a football team and of a swimming class group; football offers tournament + other, swimming offers competition + other with the fallback to competition, "other" is kept across a group change; a saved competition posts `type: 'competition'` and gets 201.

## Decisions

- The helper lives in facilities, not `activities` (`offeredTypes`), because of the module boundary rule; it is the same rule over the discipline template, restricted to the three types a facility booking offers (none takes an opponent, so the group kind does not matter).
- The type is derived on render (no effect) and reset explicitly on a group change, so there is no extra render with a stale type.

## Commands and results

- `npx jest src/modules/facilities/lib/__tests__/slot.test.ts` — 22 passed.
- `yarn generate` then `yarn typecheck` — clean.
- `yarn test:integration:vereino --filter ISSUE-1710` — 1 passed (2.0 m).
- `yarn test:integration:vereino --filter TEST-R04` and `yarn verify` — see the PR body.

## Open problems / next steps

None known.
