# Run: a coordinator's session page fires no refused lifts read (#1908)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue) on issue #1908 (owner `wladku`, labels `bug`, `priority-medium`, `risk-low`), found in the phone review round 3 (#1903).
- **Spec / issue / branch:** parent lifts spec M-P1 (#922); issue #1908; branch `fix/issue-1908-coordinator-session-lifts-404`.

## Steps

1. Duplicate guard: no other queued or running run for 1908. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the run).
2. Root cause: `lifts/widgets/injection/session-lifts/widget.client.tsx` gated only on `liftsEnabled`; `GET /api/lifts/occurrences/{id}` answers 404 to a caller outside the session's circle (`callerOn` in `lifts/services/session.ts`: eligible = guardian of a minor participant, participant or staff). A coordinator reading the session as coordinator is none of those.
3. Fix: `activities`' `ClubSessionPage` adds `memberSession` (its member read found the session) to the spot context of `vereino:club:occurrence:member-sections` (additive). New pure `lifts/lib/session-section.ts` `sessionLiftsTarget` reads only for `memberSession` or `staffAs === 'coach'` while lifts are on; the widget uses it.
4. Tests: unit test `lifts/lib/__tests__/session-section.test.ts`; `TEST-LF14` now asserts no same-origin 4xx and no console error on the coach's and the coordinator's session pages, a visible "Lifts" section for the coach and none for the coordinator.
5. Lesson `club-spot-widgets-hide-themselves-when-refused` got a "Repeated (#1908)" entry.

## Decisions

- Gate on what the host page already read instead of a new eligibility field on the session read: no route or `activities` read changes, only an additive spot-context key.
- A new `memberSession` key rather than changing `as` (which is set whenever a member read runs, also when it found nothing): `duties` reads `as`, and its behaviour stays as it was.
- A person who both coaches and coordinates and opens the session with `?as=coordinator` no longer gets the lifts section in that view; the coach view (default) still has it.

## Files changed

- `packages/app/src/modules/activities/components/club/ClubSessionPage.tsx`
- `packages/app/src/modules/lifts/lib/session-section.ts`, `lib/__tests__/session-section.test.ts`
- `packages/app/src/modules/lifts/widgets/injection/session-lifts/widget.client.tsx`
- `packages/app/.ai/qa/tests/lifts/TEST-LF14-transport-tab.spec.ts`
- `.ai/lessons/club-spot-widgets-hide-themselves-when-refused.md`

## Commands and results

- `npx jest src/modules/lifts/lib/__tests__/session-section.test.ts` — 6 passed.
- `yarn test:integration:vereino --filter TEST-LF14` — 1 passed (3.1m).
- `yarn test:integration:vereino --filter TEST-LF12` (teen participant still gets the section) — 1 passed (2.3m).
- `yarn verify` — all 28 step(s) passed (lint: one warning in `packages/ui/src/member/error-summary-model.ts`, a file this change does not touch).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None. Upstream: no platform finding (the cause and the fix are Vereino code).
