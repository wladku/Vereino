# Run: daily job reports volunteers who lost eligibility (#1217)

- **Trigger:** Cezar run (`vereino-issue`, label `cezar` on #1217, opened by the owner), 2026-12-06.
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` (*Transitions*, "Volunteer leaves the group or club"; Jobs row `duties:daily`); #1217 (epic #1074, found in the close-out audit #1209); branch `feat/issue-1217-daily-job-reports-volunteers-who-lost-eligibility`.

## Goal

The daily club job `duties:daily` (`duties.purge_expired`) reports each volunteer no longer eligible for a future slot (left the slot's group, or lost the guardianship of its child, without a departure) to the slot's coordinators, once per sign-up, and never withdraws the sign-up.

## Steps

1. Duplicate guard: no other queued/running run for #1217. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `lib/eligibility.ts`: pure `ineligibleSignups(signups, circleOf)` with unit tests (`lib/__tests__/eligibility-export.test.ts`).
3. `services/reconcile.ts`: `reportIneligibleVolunteers` — after the session and event reconciliations, reads the active sign-ups of the still-open future slots, composes each slot's audience with `loadSession` / `loadClubEvent` (the occurrence view's calculation, memoised per session and event), and builds one notice per ineligible sign-up for `slotCoordinators` (section coordinators; club administrators for a whole-club event slot) on `slotDay`.
4. `commands/maintenance.ts`: the purge command runs it and logs the count `ineligible`.
5. New notice kind `volunteer_ineligible` (`emails/templates.ts`, `notifications.ts`, en/pl texts).
6. Integration: a second case in `TEST-VD08-isolation-departure-purge.spec.ts`.

## Decisions

- A new notice kind instead of reusing `volunteer_left`: that text says the volunteer left the club and the place is free, which is false here (the sign-up stays).
- Idempotency: the dispatch key is `duties:volunteer_ineligible:<signupId>:<signup.createdAt>`, stable across runs, so the notice goes once per sign-up even if the person regains and loses eligibility again.
- Only sign-ups on slots that are open and start in the future, and only while duties are on; a slot whose session or event is unknown is skipped (the reconciliations end it).
- No migration, route, job key or table: no Ask First item.

## Files changed

- `packages/app/src/modules/duties/{lib/eligibility.ts,lib/__tests__/eligibility-export.test.ts,services/reconcile.ts,commands/maintenance.ts,emails/templates.ts,notifications.ts,i18n/en.json,i18n/pl.json,workers/daily.ts}`
- `packages/app/.ai/qa/tests/duties/TEST-VD08-isolation-departure-purge.spec.ts`
- `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-06-issue-1217-lost-eligibility.md`
- this log

## Commands and results

- `yarn generate`, `yarn typecheck`: exit 0.
- `npx jest src/modules/duties/lib`: 5 suites, 86 tests passed.
- `yarn test:integration:vereino --filter TEST-VD08`: 2 passed (both cases).
- `yarn verify`: first run failed at `lint` (`no-unnecessary-type-conversion` on a `String()` in the new test), then at `format:check` (the new test and `reconcile.ts`); fixed, `yarn format`, resumed with `--from lint` and `--from format:check`: every step passed (exit 0).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known.
