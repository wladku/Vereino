# Run — #1421 absence notices phase 2 (E44-S03, D-059)

- **Trigger:** cezar task `40ebfa83-2d31-4b40-9333-ee8e23af892a` (workflow `vereino-issue`), skill `om-auto-fix-issue` (feature route). An earlier run (`f70f2652`) declined the issue until phase 1 (#1420) merged; it merged as e08f1fe5b.
- **Spec:** `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md` — Phase 2 (Ready; Q-AN05…Q-AN07 resolved with their defaults, Q-AN11 Ask First approved on PR #1373, including the notification types and the daily club job).
- **Issue:** #1421 · **Branch:** `feat/issue-1421-absence-notices-phase-2`

## Goal

The coordinator sees a group's open notices (injuries first); the coach of a session within 24 hours is told; the
reporter is asked about the return; categories and notes are cleared after retention; "All clubs" stops asking for
covered sessions.

## Steps

1. Duplicate guard (only the finished run `f70f2652` of #1421), claim (assignee, `in-progress`, 🤖 comment), branch renamed.
2. Pure rules in `lib/absence-notices.ts` + unit tests (100 %): `compareForCoordinator`, `coachNoticeDue`, `sessionLeaderIds`, `returnCheckDue`, `retentionEndOn`/`retentionDue` (30 days), `awaitsDeclaration`.
3. List: a group's open notices in the coordinator's order (sorted in memory, bounded by the roster), each item gains `upcomingSessions` (planned sessions of the next 14 days it holds); `family=true` keeps the own and wards' notices for an administrator too (Today card).
4. Notifications: `activities.absence_notice_reported` (the session's assigned coach, else the group's coaches and assistants; once per notice and club day under an advisory lock; push `attendance` template `absenceReported` with `firstName`, `date`, `time`), `activities.absence_notice_by_other` (guardians, when staff or the ward reported), `activities.absence_notice_return_check` (push as the generic reminder). Subscribers on `activities.absence_notice.created` / `updated`.
5. Daily club job `activities:absence-notices-daily` (08:00): the worker re-applies open notices (`apply_open`, the safety net of *Risks*), then `activities.absence_notice.daily` runs return checks and retention; shell twin `activities absence-notices-daily`. `ISSUE-629` `SWEEP_SCHEDULES` 35 → 36 (the job is not set up by `set-up-club`, so `CLUB_JOBS` stays).
6. "All clubs": `awaitsAnswer` uses `awaitsDeclaration` — a session whose declaration went back to `unknown` (an ended notice) is to declare again; a covered one is not.
7. UI: `/club/absence-notices?groupId=` (`GroupAbsencesPage`), the link widget `club-group-absences` on `vereino:club:group:actions`, the Today card `club-today-absences`.
8. Integration tests TEST-AN06, AN08, AN09, AN12; reruns of TEST-AN13, ISSUE-629, ISSUE-628, ISSUE-483.

## Decisions

- **Group "tab" is a page.** The group page and its tabs belong to `groups`, which may not import `activities`; the existing `vereino:club:group:actions` spot carries "Absences (N open)" to an `activities` page. Same taps (Groups → group → Absences). "Add a notice" for a roster child stays on the attendance list (the form has no roster picker).
- **Push parameters.** The web push allow-list test pinned "only session changes take parameters"; the spec (REQ-AN09, D-053) asks for "Nieobecność: Jan, wt 17:00", so the absence entry is the one named exception (first name, date, time) and the test now also forbids `lastName`, `category` and `note` for every entry.
- **Retention also clears the withdrawal reason** (free text, encrypted, may hold health data like the note).
- **Reminder and retention use native updates** so `updated_at` (the client's version) does not move and an open form stays valid.
- A reminder whose reporter has no account is counted `unreachable` and recorded as asked (keeps the weekly pace).

## Files changed

`activities`: `lib/absence-notices.ts` (+ tests), `services/absence-notices.ts`, `services/absence-notice-notify.ts`, `services/absence-notices-daily.ts`, `services/all-clubs-contribution.ts`, `commands/absence-notices.ts`, `data/validators.ts`, `api/shared.ts`, `api/absence-notices/route.ts`, `notifications.ts`, `lib/club-jobs.ts`, `cli.ts`, `workers/absence-notices-daily.ts`, `subscribers/notify-absence-notice-{created,updated}.ts`, `components/club/{GroupAbsencesPage.tsx,absence-notice-client.ts,AbsenceNoticesSection.tsx}`, `frontend/club/absence-notices/page*.ts(x)`, `widgets/injection/club-{group,today}-absences/*`, `widgets/injection-table.ts`, i18n en/pl. `web_push`: `lib/categories.ts`, `lib/push-copy.ts` (+ tests), i18n. QA: four new specs, `ISSUE-629` count.

## Commands and results

- `yarn typecheck`: passed (after one sort-callback typing fix).
- Unit: `jest src/modules/activities/lib src/modules/web_push/lib` — 56 suites, 622 tests passed; `lib/absence-notices.ts` 100 % lines/branches/functions. First run of the new push-copy test failed on the date format (`Tue, Dec 15`, not `Tue, 15 Dec`); the expectation was corrected.
- Integration (local, one id per run): TEST-AN06, TEST-AN08, TEST-AN09, TEST-AN12 passed; reruns TEST-AN13, ISSUE-629 (2 tests, `SWEEP_SCHEDULES` 36), ISSUE-628 (isolation, TEST-AN10) and ISSUE-483 (no refused call on Today) passed.

## Slips

- One `yarn generate` output was redirected to `/tmp/null` (a shared directory); the file (mode 600) was deleted at once and later runs used `$TMPDIR`.

## Open problems / next steps

- PR #1431 opened (labels review, feature, needs-qa, priority-medium, risk-medium); `yarn verify` 27/27 passed, `yarn guard` clean. The first gate run failed at `qa-texts:check` (two regexes over API codes read as UI texts) and was fixed with string checks.
- Production enablement waits for the lawyer's answers on Q-AN05 and Q-AN06 (not part of this run).
