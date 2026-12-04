# Run log — issue #1130, volunteer duties phase 5 (slots on a club event as a whole)

- **Goal and trigger:** cezar task `01d42796-0337-47af-a149-c7e117c4df64` (`om-auto-fix-issue`, label `cezar` on #1130):
  implement phase 5 of `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — a duty slot on a club event as a
  whole, shown on every part's session page, open to the people of all the parts' groups (REQ-VD16, TEST-VD16).
- **Spec / issue / branch:** spec above (phase 5), issue #1130 (epic #1074, story #1079), branch
  `feat/issue-1130-club-event-duty-slots`.
- **Approvals checked:** the `duties` module and its additive migrations pre-approved by the owner on #1074
  (2026-12-02); Q-VD06b (the new read `activities.occurrenceFacts.clubEventParts`) default applied on #1079
  (2026-12-03, the owner may override). Q-VD04 (lawyer) gates production enablement only. No new dependency, no
  sessionless route, no money flow.

## Steps

1. Duplicate guard: no other queued or running run of #1130 (the earlier run `9a3b2f6e` was done; it stopped because
   phase 1 had not merged). Phase 1 (#1126) is on `main` since `0668ed43`. Claimed #1130 (assignee, `in-progress`, 🤖
   comment). Renamed the task branch (the name `feat/issue-1130-duty-slots-club-event` was taken by a stale local
   branch of the earlier run at an old `main`, with no commits of its own; left untouched).
2. Read the spec (phase 5, data model, API table), the phase 1 `duties` module, `activities` `occurrence-facts.ts`,
   `club-event-facts.ts` and the club event entities and events.
3. `activities`: added `clubEventParts(scope, clubEventId, em?)` to `activities.occurrenceFacts` — the event (name,
   section, status) and the sessions of its live parts with a club group (planned and cancelled), by start; null for a
   removed, unknown or other-club event.
4. `duties` data: `club_event_id`; `occurrence_id`, `activity_id`, `group_id`, `section_id` (and
   `duties_signups.section_id`) nullable; check `duties_slots_target_check`; index `(organization_id, club_event_id)`.
   Migration generated offline with `yarn db:generate` (`DATABASE_URL` pointed at an unreachable port, so no database
   was touched): only these statements, snapshot updated in its committed style.
5. `duties` logic: `SLOT_AUDIENCES` (`event`), `audienceFor`, `eventWindow`; `loadClubEvent` (part sessions, staff per
   part, the `event` audience composed from each planned part's roster on its date), `isEventCoordinator`,
   `isPartStaff`, `isSlotCoordinator`; a `SlotTarget` (session or event) used by the slot and sign-up commands;
   `reconcileWithEvents` (daily job and the new system command `duties.club_event.changed`, run by the subscribers of
   `activities.club_event.updated` and `.cancelled`); notices name the event and link to Today.
6. Routes: `POST /api/duties/slots` with `clubEventId`; `GET /api/duties/occurrences/{id}` lists the event's slots
   (`target: 'event'`, per-slot `canEdit` / `canCoordinate`, `clubEvent`); new `GET /api/duties/club-events/{id}`;
   isolation inventory and `seed-duties.ts` (a club event with a Żaki part and an event slot, `$B:dutyClubEvent`).
7. UI: the staff sheet offers "Whole event (every part)" to the event's coordinator (default times = the planned
   parts' span); both sections mark an event slot "For the whole event …"; edit/release/phones follow the per-slot
   flags. i18n en/pl.
8. Made the per-part staff rosters lazy (`EventContext.rosterStaff()`), so a part page without event slots reads no
   other part's roster.
9. Tests: unit tests for the new pure rules and the export row; integration TEST-VD16 (API + 375 px browser on both
   part pages, en/pl, light/dark axe).

## Decisions

- **Who manages an event slot:** the event's coordinator, as `activities` manages the event — a coordinator grant of
  its section or the club administrator (the only one for a whole-club event). A coach of one part does not (404), but
  the staff of any part see the event's slots with full names. Reason: the slot takes volunteers from every part's
  group, which one part's coach does not run.
- **Which session belongs to which event:** read through the existing `activities.clubEventFacts.clubEventOfOccurrence`
  instead of widening `OccurrenceFact`, so the only contract change is the approved `clubEventParts`.
- **Window and moves:** an event slot's window must lie within 12 h of the planned part sessions' span; it is not
  shifted when one part moves (the event as a whole did not move). It is cancelled when the event is cancelled or
  removed or has no planned part session left.
- **Notice link:** an event slot's notice links to Today (`/club`): the volunteers come from different parts, and each
  may open only their own part's page. The e-mail parameter `occurrenceId` became nullable (additive).
- **Audience mismatch:** a session slot with `event`, or an event slot with `group`/`section`, answers 400
  `duties_audience_invalid` (new code); an unknown or unreadable event answers 404 `duties_club_event_not_found`.

## Files changed

- `packages/app/src/modules/activities/services/occurrence-facts.ts`
- `packages/app/src/modules/duties/**` (entities, migration + snapshot, rules, validators, error codes, services,
  commands, routes, subscribers, components, i18n, unit tests)
- `packages/app/.ai/qa/tests/_fixtures/duties.ts`, `_fixtures/isolation/inventory/duties.json`,
  `_fixtures/isolation/seed-duties.ts`, `duties/TEST-VD16-club-event-slots.spec.ts`
- `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-04-issue-1130-phase-5.md`

## Commands and results

- `yarn generate` — ok. `DATABASE_URL=postgres://x:x@127.0.0.1:1/none yarn db:generate` — `duties: generated
  Migration20261204130008_duties.ts`, every other module "no changes".
- `yarn typecheck`, `yarn typecheck:qa` — green.
- `npx jest src/modules/duties src/modules/activities/lib` — 45 suites, 549 tests passed.
- `yarn test:integration:vereino --filter TEST-VD16` — 1 passed (1.7m), on the final code too.
- Regression of the phase 1 tests on this branch: TEST-VD02, TEST-VD03, TEST-VD05, TEST-VD07, TEST-VD08 — each 1 passed.
- `VEREINO_ISOLATION_MODULES=duties,activities yarn test:integration:vereino --filter ISSUE-628` — 1 passed (1.9m),
  with the new probes of `GET /api/duties/club-events/{id}` and `POST /api/duties/slots` with `clubEventId`.
- `yarn verify` — all 25 steps passed.

## Open problems / next steps

- PR #1138 (phase 2, templates) also adds a `duties` migration and edits the same files; whichever merges second
  regenerates the snapshot and resolves the overlaps.
