# Run: issue #1164 — open slots on a club event as a whole in "Looking for volunteers" and the Today tile

- **Goal and trigger:** cezar task `9e681f87` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue #1164 (owner-filed follow-up of #1163, labelled `feature`, `priority-low`). `GET /api/duties/my` never listed an open slot with `audience = 'event'`; list it once to the people of any part's group, link it to a part session of the caller's (or a ward's) group, count it in the Today tile, cover it in TEST-VD16.
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` (REQ-VD10, REQ-VD16); #1164; `feat/issue-1164-duties-open-slots-club-event`.

## Steps

1. Duplicate guard: no other queued or running run for #1164. Claimed the issue (assignee, `in-progress`, 🤖 comment naming this run).
2. Route: feature covered by the existing spec (REQ-VD10, REQ-VD16), no new contract beyond an additive response value; no migration, no new route, no dependency.
3. `lib/my-duties.ts`: new pure `eventPartFor(facts, parts)` — the first planned part session whose group the caller participates in as an adult, or a ward of theirs as a minor, on that part's date (the same rule `eligibleFor` applies to a `group` slot, so it matches the event audience the sign-up command composes from every planned part's roster). Unit tests in `lib/__tests__/templates-my.test.ts` keep `my-duties.ts` at 100 %.
4. `services/my.ts`: while the caller's circle reaches any group, the candidate query also selects `audience = 'event'` slots of the 30-day window (one `$or` arm, so the order by start stays one list); the parts of each candidate's club event are read once through `clubEventParts` (shared with the own sign-ups); an event slot is listed when its event is planned and `eventPartFor` finds a part, with that part's session as `occurrenceId`, activity and place. Each slot is listed once. The Today tile counts the same list.
5. `api/my/route.ts`: `open.items[].audience` in the OpenAPI schema gains `event` (additive response value; the client type `OpenDuty.audience` already allowed it).
6. TEST-VD16: before the sign-ups, the Żaki guardian and the Orliki guardian each see the Kiosk event slot once in `/api/duties/my`, linked to their own group's part, and the Today tile's `openCount` equals the list's total; the Orliki guardian does not see the Żaki part's own slot.

## Decisions

- Event slots are selected without a group filter (they carry none); club events are few, so the window holds few such slots and the parts are filtered in memory, as the issue's "REQ-VD16 eligibility" asks.
- Link to the first planned part of the caller's (or ward's) group, by the parts' order from `clubEventParts` (start time), so the link opens a page where the caller may sign up.

## Files changed

- `packages/app/src/modules/duties/lib/my-duties.ts`, `lib/__tests__/templates-my.test.ts`
- `packages/app/src/modules/duties/services/my.ts`, `api/my/route.ts`
- `packages/app/.ai/qa/tests/duties/TEST-VD16-club-event-slots.spec.ts`
- `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-04-issue-1164-open-event-slots.md`

## Commands and results

- `yarn workspace @vereino/app jest packages/app/src/modules/duties/lib` — 3 suites, 54 tests passed; `my-duties.ts` 100 % statements/branches/functions/lines.
- `yarn generate` — ok; `yarn typecheck` — clean.
- `yarn test:integration:vereino --filter TEST-VD16` — 1 passed (1.8m).
- `yarn verify` — all 25 steps passed.

## Open problems / next steps

- None. TEST-VD10 is unaffected (it creates no event slot); no route or isolation probe changed.
