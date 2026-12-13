# Run: #1526 — SZSP attendance lock from the session end (Q-SZ06) and "Turniej" in the camp subtypes

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1526 (epic #1016). **Spec:** `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`.
- **Branch:** `feat/issue-1526-szsp-attendance-lock-camp`.
- **Route:** `module-data` (activities pure logic + services), `spec-pr` (spec update); no migration, no contract change (the `lockAt` field of `GET /api/activities/szsp/sessions` keeps its shape; only its value moves by the session length).

## Goal

1. Count SZSP's attendance lock from the session end (`end_at + 216 h` green, `end_at + 72 h` higher levels) in the view, the "locked" flag and the lock reminder, with a start-based fallback for a session without an end.
2. Add "Turniej" under "Obóz sportowy (zgrupowanie)" as a new default dictionary version, reached through "Update to the new default" (#1306).
3. Spec: Q-SZ06 answered, DD-SZ11 reversed, Q-SZ01 screenshot note, Q-SZ03 answered (owner comment on #1526); changelog file.

## Steps and decisions

- Duplicate guard: no other queued/running run for #1526. Claimed the issue (assignee, `in-progress`, 🤖 comment naming this run).
- `activities/lib/szsp-attendance.ts`: new `szspLockBase({ startAt, endAt })` — the end when it is after the start, else the start (fallback; `end_at` is NOT NULL today, so the fallback only guards callers that lack it). `szspAttendanceLockAt`, `szspAttendanceLocked` and `szspLockReminderDue` now take the session times instead of the start; `szspLockReminderWindow` is now a window on `end_at`.
- `services/szsp-deadline-reminders.ts`: the due-session query filters `endAt` in the window (was `startAt`); the in-code `szspLockReminderDue` still decides. No stored timestamp needs recomputing: `szsp_lock_reminded_at` only records that a reminder went out. The reminder keeps its 24 h lead before the (new) lock.
- `services/szsp-view.ts`: `lockAt` / `locked` from the session times.
- `activities/lib/szsp-dictionary.ts`: `SZSP_DICTIONARY_VERSION = '2026-12-12-camp-tournament'`, new entry `oboz_turniej` ("Turniej", parent `oboz`, kind `match`, not billable, position 89); the previous `2026-12-08-pzpn-manual` frozen as a literal in `SZSP_DEFAULT_HISTORY`. Seeded clubs are not touched; the update plan offers only `oboz_turniej` as added.
- Q-SZ03 (owner comment): checked `szspReminderPeriod` / `szspPlanningDeadlineDay` — green reminds from the Saturday (2 days before Monday), higher levels from 8 days before the 1st; matches the answer, no code change.
- Integration tests updated in the same PR: TEST-SZ05 (lock from `endAt`), TEST-SZ06 (timeline rebuilt on A's end; the first run at end + 70.5 h, which the old start-based rule already called locked), TEST-SZ10 (current default version and codes).

## Files changed

- `packages/app/src/modules/activities/lib/szsp-attendance.ts`, `lib/szsp-dictionary.ts`
- `packages/app/src/modules/activities/lib/__tests__/szsp-attendance.test.ts`, `__tests__/szsp-dictionary.test.ts`
- `packages/app/src/modules/activities/services/szsp-deadline-reminders.ts`, `services/szsp-view.ts`
- `packages/app/.ai/qa/tests/activities/TEST-SZ05-szsp-attendance.spec.ts`, `TEST-SZ06-szsp-lock-reminders.spec.ts`, `TEST-SZ10-szsp-default-update.spec.ts`
- `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`, `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/2026-12-12-issue-1526-lock-from-end-camp-tournament.md`

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/szsp --coverage=false` → 4 suites, 71 tests passed (after fixing the PZPN-manual subtype assertion to include "Turniej").
- `yarn verify` → first run failed at `typecheck:qa`: `TEST-SZ05-szsp-attendance.spec.ts(101,104): error TS2339: Property 'endAt' does not exist on type '{ id: string; status: string; updatedAt: string; startAt: string; coachPersonId: string | null; }'` (the attendance list's occurrence carries no `endAt`); the test now reads it with `getOccurrence`. `yarn verify --from typecheck:qa` → all 24 steps passed (generate, typecheck, typecheck:packages had passed before).
- `yarn test:integration:vereino --filter TEST-SZ05` → 1 passed (1.8m); `--filter TEST-SZ06` → 1 passed (1.9m); `--filter TEST-SZ10` → 1 passed (1.8m).
- `yarn guard` → no blocking findings.

## Open problems / next steps

- Billable flags of the SZSP entries are still Vereino's guess (Q-SZ01, out of scope).
