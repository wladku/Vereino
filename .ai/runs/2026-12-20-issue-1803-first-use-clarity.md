# Run: #1803 first-use clarity (map pin, medical filter hint, no-group notice)

- **Trigger**: cezar `vereino-issue` run `1981318e-e8f7-42ec-9728-25a73032869a`, issue #1803 labelled `cezar` (owner-filed, pilot test 30.11–05.12).
- **Skill**: `om-auto-fix-issue` with the repo-local override; route `backend-ui` + `testing`; Axis 3 `direct` (minor UI clarity, no spec).
- **Branch**: `feat/issue-1803-first-use-clarity`.

## Steps

1. Duplicate guard: only this run for #1803. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run).
2. Place form (`club_core/components/PlaceForm.tsx`): `geoLat`/`geoLng` replaced by one custom field `mapPin` — a `<details>` "Pin on the map (optional)" with the line "The address is enough; coordinates make the pin more precise." Collapsed for a new place; open when the place already has coordinates. Payload unchanged (`toPayload` still reads `geoLat`/`geoLng`).
3. Attendance list (`activities/components/club/ClubAttendancePage.tsx`): a hint next to "Medical: not valid", tied to the toggle with `aria-describedby`.
4. Today and calendar: `staffWithoutGroup(contexts)` in `activities/lib/member-session.ts` (unit-tested) and `components/club/NoGroupNotice.tsx`. An empty Today calendar part and an empty calendar tell a staff user without a coach or coordinator grant that the view shows only their own sessions, with a link to `/backend/activities/occurrences` when `activities.view` is granted (feature check first).
5. Tests: new `activities/ISSUE-1803-first-use-clarity.spec.ts`; `TEST-O01` asserts the hint.

## Decisions

- First attempt keyed the notice on the staff context; wrong, because `memberRoles` gives the staff context only to a coach or coordinator, so the reported administrator acts in the member context. Switched to the profile's acting contexts; lesson `club-admin-without-coach-acts-in-member-context`.
- The notice shows only when the view is empty, so an administrator who is also a guardian with ward sessions sees no extra text.
- The pin section opens for a saved place with coordinates, so the stored values never sit hidden.

## Files

- `packages/app/src/modules/club_core/components/PlaceForm.tsx`, `club_core/i18n/{en,pl}.json`
- `packages/app/src/modules/activities/components/club/{ClubAttendancePage,ClubCalendarPage,NoGroupNotice}.tsx`, `widgets/injection/club-today/widget.client.tsx`, `lib/member-session.ts`, `lib/__tests__/member-session.test.ts`, `i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/activities/ISSUE-1803-first-use-clarity.spec.ts`, `packages/app/.ai/qa/tests/people/TEST-O01-medical-status.spec.ts`
- `.ai/lessons/club-admin-without-coach-acts-in-member-context.md`

## Commands and results

- `yarn generate` ok; `yarn typecheck` ok.
- `jest member-session.test.ts`: 11 passed.
- `yarn test:integration:vereino --filter ISSUE-1803`: 1 passed (3.3 min).
- `--filter TEST-O01`: 2 passed (3.9 min); `--filter ENG-TEST-25` (place form axe scan): 1 passed (3.3 min).
- `yarn verify`: failed at `glossary:check` — `"activities.club.noGroup.link" uses the retired term /zaję(?:cia|ć|…)/ ("Wszystkie zajęcia klubu"); write "termin"` (same for `noGroup.text`). Polish texts changed to "terminy"; `yarn verify --from glossary:check`: all 15 step(s) passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known.
