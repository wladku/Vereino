# Run: issue #1020 — SZSP copy view, phase 1 (certification setting, Do SZSP list, planned mark, planning reminders)

- **Trigger:** cezar `vereino-issue` task `a65a94eb` (`om-auto-fix-issue 1020`, label `cezar` added 2026-12-02).
- **Issue / spec / branch:** #1020 (epic #1016, story #1017) /
  `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md` phase 1 / `feat/issue-1020-certification-setting-do-szsp`.
- **Approvals:** the additive migrations of phases 1–4 were approved by the owner on #1017 (`## Owner decision`,
  2026-12-02, Q-SZ08); Q-SZ03…Q-SZ07 stand as proposed. No other Ask First item (no new module, dependency or contract
  break).

## Steps

1. Duplicate guard: no other queued or running run for #1020. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Route: feature, spec found → implement phase 1 (`om-auto-implement-spec` path, done in this session).
3. `club_core`: `ClubSettings.pzpn_certification_level` (null = not certified) and `Section.pzpn_school`; the settings
   command validates the level (400 `pzpn_level_invalid`), writes the school sections in the same transaction from
   `pzpnSchoolSectionIds` (404 `section_not_found`), ticks the only section when the level is turned on without names,
   and its undo restores both; `GET/PUT /api/club_core/settings` carry both fields; the settings form has the group
   "PZPN certification"; `clubCoreSettings.pzpnSchoolSectionIds()`; the member profile exposes `club.pzpnLevel` and
   `club.pzpnSchoolSectionIds`. Migration `Migration20261202053218_club_core`.
4. `activities`: pure `lib/szsp.ts` (periods, deadlines, reminder window, digests, view link) and
   `lib/szsp-fingerprint.ts` (`v1:` SHA-256) with TEST-SZ08 unit tests at 100 %; `GET /api/activities/szsp/sessions`
   (`services/szsp-view.ts`, the PZPN export grants refactored into `authorizeReportTeam` / `teamSessions`);
   `POST /api/activities/szsp/marks` → `activities.szsp.mark` (fingerprinted ticks written with a plain update that
   leaves `updated_at` alone, undoable); the "Do SZSP" list on `/club/reports/pzpn` (`ClubSzspList`); the daily club job
   `activities:szsp-planning-reminders` (command `activities.szsp.planning_reminders`, worker, CLI
   `activities szsp-planning-reminders`, notification type `activities.szsp_planning_due`, e-mail template). Migration
   `Migration20261202053218_activities` (planned mark columns).
5. Isolation probes for both routes; TEST-SZ01, TEST-SZ02, TEST-SZ03; `ISSUE-629` sweep schedule count 25 → 26.
6. Spec status `In progress` with the changelog entry `2026-12-02-issue-1020-phase-1.md`.

## Decisions

- The view reuses the PZPN export's grant check (DD-SZ01), so a team outside the caller's reach answers the same 404
  `report_group_not_found`; `szsp_not_enabled` is answered only after that check, so it reveals nothing across clubs.
- The marks command computes the fingerprints before its write transaction (names and topics come from other modules'
  services on their own connections, #728) and re-authorizes inside it; the single-session request answers 409, the
  bulk request lists the stale sessions (J-SZ02 step 5).
- One audit entry per mark request listing the sessions, not one per session (the command bus logs one entry per
  command); recorded in the spec changelog entry.
- "Added after the planning deadline": the creation instant, or the last change of a session moved off its series slot
  (the row keeps no move instant).
- Phase 1 shows the session kind in the type row with "choose the type in SZSP" and no copy button (Q-SZ01 open).
- Glossary: Polish texts say "termin" (not "zajęcia"); the type row reuses `activities.types.*`.

## Files changed

See the PR diff: `club_core` (entities, lib/settings, validators, error codes, command, service, route, form, i18n,
migration), `people` (member profile, `/api/people/me`, club clock), `activities` (entities, lib/szsp*, services,
routes, command, job command, worker, CLI, notifications, e-mail template, page, list component, i18n, migration),
QA fixtures and tests, the spec and its changelog.

## Commands and results

- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa` — ok.
- `npx jest src/modules/activities/lib/__tests__/szsp.test.ts` — 14 passed, 100 % lines/branches/functions of
  `lib/szsp.ts` and `lib/szsp-fingerprint.ts`; `club_core/lib/__tests__/settings.test.ts` — 19 passed.
- `yarn db:generate` — two migrations generated, reviewed (additive, nullable or default false), `lock_timeout` added.
  Not applied to any database.
- `yarn test:integration:vereino --filter TEST-SZ01` — 1 passed (1.4m).
- `--filter TEST-SZ02` — first run failed in the browser part (`locator.uncheck: Clicking the checkbox did not change
  its state`: the tick is a controlled checkbox that changes after the server answers); the test now clicks and waits
  — 1 passed (1.3m).
- `--filter TEST-SZ03` — 1 passed (1.4m).
- Regression: `--filter TEST-O08` 1 passed (export service refactored); `--filter ISSUE-628-cross-club-isolation`
  1 passed (new probes); `--filter ISSUE-629` 2 passed (sweep schedules 26).
- `yarn verify` — failed at `test`: `club_core/lib/__tests__/error-codes.test.ts` lists the codes and lacked the two new
  ones; fixed; `yarn verify --from test` — test (2663 passed), test:scripts, build passed. Every earlier step passed in
  the full run.
- `yarn guard` — no blocking findings.
- Teardown logs show `QueryIndexScopeError` for `directory:organization` / `auth:role` deletes, as in other runs; not
  from this change.

## Open problems / next steps

- Phase 2 waits for Q-SZ01 (#1021); phases 3 and 4 are #1022 and #1023.
