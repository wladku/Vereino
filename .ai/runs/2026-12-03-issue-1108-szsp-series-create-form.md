# Run log — #1108 SZSP event type and subtype on the series create form

- **Goal and trigger:** cezar run (`om-auto-fix-issue`, label `cezar` on #1108, 2026-12-03): add the SZSP type and subtype pickers to the panel series create form, a follow-up of PR #1029 (phase 2 of `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`, "Not built").
- **Issue / spec / branch:** #1108; spec phase 2 (REQ-SZ05, REQ-SZ06); branch `feat/issue-1108-szsp-event-type-form`.

## Steps

1. Duplicate guard (no other run of #1108), claim (assignee, `in-progress`, `🤖` comment naming the run).
2. Read the phase 2 code: the create command already accepts and checks `szspEventType`/`szspEventSubtype` (`checkedSzspSelection`); only the form lacked the pickers, and the form had no way to know whether the chosen group is a team of the certified school.
3. `GET /api/activities/szsp/event-types` gets an optional `groupId` and answers `schoolTeam` (null without it); a group unknown in the club answers 404 `report_group_not_found` (service `groupIsSchoolTeam` in `services/szsp-view.ts`). Additive (BACKWARD_COMPATIBILITY.md §1); isolation inventory gets a read and a foreign-ref probe.
4. `ActivityForm.tsx`: a bare CrudForm group (`CreateSzspGroup`) on the create form reads that route for the chosen group and renders the same `SzspTypeFields` (live warnings) in a card only for a school team; picking another group clears the pair; the submit sends the pair only when one is chosen.
5. TEST-SZ04 extended: `schoolTeam` true/false/null and 404; the create form at 375 px hides the card for the class group, shows it for the team, saves the chosen pair (read back through the browser session, since `signInBrowser` ended the administrator's API token).

## Decisions

- An optional query parameter on the existing dictionary route instead of reading `club_core` settings from the client: `GET /api/club_core/settings` needs `club_core.view`, which a series planner may lack (a 403 would raise the platform toast), and the school-team rule (`isSchoolTeam`) stays on the server.
- No new i18n keys: the card reuses `activities.szsp.groupTitle` / `groupHelp` of the edit form.

## Files changed

- `packages/app/src/modules/activities/api/szsp/event-types/route.ts`
- `packages/app/src/modules/activities/services/szsp-view.ts`
- `packages/app/src/modules/activities/components/ActivityForm.tsx`
- `packages/app/.ai/qa/tests/_fixtures/szsp.ts`, `activities/TEST-SZ04-szsp-event-type.spec.ts`
- `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json`
- `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/2026-12-03-issue-1108-series-create-form.md`

## Commands and results

- `yarn generate`, `yarn typecheck`: green.
- `yarn test:integration:vereino --filter TEST-SZ04`: first run failed at `activities-preview-clear` — the create form defaults to a weekly repeat and the preview asked for a weekday ("Wybierz co najmniej jeden dzień tygodnia"); the test now picks `activities-repeat-once`. Then `1 passed (1.4m)`, and again after the lint fix.
- `yarn test:integration:vereino --filter ISSUE-628-cross-club-isolation`: `1 passed (3.2m)` (new `groupId` probes).
- `yarn verify`: failed at `lint` (`restrict-template-expressions` on the test's `createdId`; replaced the `toBeTruthy` with a throw), then `yarn verify --from lint`: all 21 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The one-off "update to the new default" action stays out of scope (owner decision on #1021).
