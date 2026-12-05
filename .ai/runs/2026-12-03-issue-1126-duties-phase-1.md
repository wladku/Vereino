# Run log — issue #1126, volunteer duties phase 1

- **Goal and trigger:** cezar task `96eb5e1c-6b07-4e99-a9f1-f6293020ba4f` (`om-auto-fix-issue`, label `cezar` on #1126):
  implement phase 1 of `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — the `duties` module with the club
  switch, duty slots on sessions, one-tap sign-up and withdrawal, privacy and session changes (REQ-VD01…08).
- **Spec / issue / branch:** spec above (phase 1), issue #1126 (epic #1074, story #1079), branch
  `feat/issue-1126-duties-switch-slots-sign-up`.
- **Approvals checked:** new module and its additive migrations pre-approved by the owner in the body of epic #1074
  (2026-12-02); Q-VD06a (`people` contributor list entries) and Q-VD01…03, Q-VD10 defaults applied on #1079
  (2026-12-03, "the owner may override"); Q-VD05 decided by the owner on #1074 (13 months, constant). Q-VD04 (lawyer)
  gates production enablement only.

## Steps

1. Duplicate guard (no other queued/running run of #1126), claim (assignee, `in-progress`, 🤖 comment).
2. Read the spec and the closest module, `lifts` (switch, circle, club jobs, contributors, widgets, isolation).
3. Backend slice: entities + migration, pure rules with unit tests, services, commands, routes, subscribers, club job,
   notices, contributors, role grants, isolation inventory + seed.

## Decisions

- **Contacts reveal logging:** the action log entry `duties.audit.contacts_revealed` (ids only) is written by a command
  before `sharedContacts` is read, like lifts' phone reveal, instead of `auditedRead`: `auditedRead` needs a module log
  table that phase 1's data model does not list, and TEST-VD06 asserts the action log.
- **Extra slot snapshots:** `duties_slots` also stores `activity_id`, `session_start_at` and `session_end_at` (additive,
  in the phase 1 migration): the series subscriber narrows by activity, and a move shifts a slot by the session's start
  offset without trusting event payloads; the same compare makes the reconcile idempotent.
- **Assignment index now:** the partial index on `expires_at` for phase 4 ships in this migration (no later migration).
- **Settings undo:** restores the values; an undo that turns duties off is cleaned up by the daily job (as the spec says).
- **Who reads a session's duties:** staff of the session, or anyone in the group audience (eligible or a minor
  participant), or anyone in the audience of a section-wide slot; others 404 (TEST-VD03).
- **Wider settings undo:** none beyond the above; member and staff transitions are not undoable (they notify other
  people), as the spec says.

## Steps (continued)

4. UI delegated to a sub-agent in its own worktree (B-D1 panel page, S-D1 staff section, M-D1 member section,
   i18n); merged by copying its uncommitted files, then fixed the 13 lint errors it reported in the backend (routes no
   longer import `@mikro-orm/*`, REQ-F16).
5. Integration fixture `_fixtures/duties.ts` and TEST-VD01…VD08 (+ a 375 px browser test in TEST-VD04); ISSUE-629's
   sweep schedule count raised for `duties:daily`.
6. Compliance: RoPA A20, retention R27; spec changelog entry; lesson
   `erasing-an-account-holder-in-a-test-needs-yesterdays-ends`.

## Files changed

`packages/app/src/modules/duties/**` (new module), `packages/app/src/modules.ts`, `packages/app/vereino-modules.json`,
`packages/core/src/roles.ts` (+ test), `people/services/{departure,data-export}.ts` (list entries, Q-VD06a),
`packages/app/.ai/qa/tests/{duties/**,_fixtures/duties.ts,_fixtures/isolation/{seed-duties.ts,seeds.ts,inventory/duties.json},foundation/ISSUE-629-retire-club-schedules.spec.ts}`,
`docs/compliance/{ropa,retention}.md`, `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-03-issue-1126-phase-1.md`,
`.ai/lessons/erasing-an-account-holder-in-a-test-needs-yesterdays-ends.md`.

## Commands and results

- `yarn db:generate` (offline, seeded empty snapshot for the new module, lesson
  `axe-baseline-suspended-runs-and-offline-db-generate`): `Migration20261203152447_duties.ts`; reviewed; second run
  "duties: no changes". Never applied to a dev or real database; the Testcontainers runs apply it.
- Unit tests `duties/lib`: 35 passed, 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter <ID>` (one id per run, local Testcontainers): TEST-VD01 … TEST-VD08 passed
  (TEST-VD04 = 2 tests: API + browser at 375 px, en/pl, light/dark, axe-clean, no refused duties call). Failures on the
  way: TEST-VD08 `anonymize_blocked` `account_open`, then `account_has_purpose`, then `departure_date_in_past` → fixed in
  the test (lesson above); TEST-VD04 UI read with a token the browser sign-in had ended → read as the coordinator.
- Regression: ISSUE-628 cross-club isolation passed; ISSUE-629 retire-club-schedules passed; ISSUE-483 Today and session
  without refusals passed.
- `yarn verify`: all 25 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- Q-VD04 (lawyer: legal basis and who-sees-what text) stays open: duties stay off at real clubs until it is answered.
- The member UI reads the club zone from the cached member profile; the occurrence view could carry `timeZone`.
- The spec's status line is left to PR #1131 (it changes the same line); the phase is recorded in the changelog file.
- Phases 2–5: #1127 … #1130.
