# Run: issue #1607 — late coach correction follow-ups

- **Trigger:** cezar `vereino-issue` run on #1607 (label `cezar`), 2026-12-15; skill `om-auto-fix-issue` (route `direct`, bug fix).
- **Issue:** #1607 (QA follow-up of #1587 / #1582). **Branch:** `fix/issue-1607-late-coach-correction-history`.

## Goal

Three small defects of the late coach correction found in manual QA:

1. The phone session history shows no reason; the panel record does.
2. A 409 version conflict in "Correct coach" (panel dialog and phone sheet) closes it and loses the typed reason.
3. The Polish lines "{next} za {prev}" and "{substitute} za {coach}" need an inflected surname.

## Steps and decisions

- Duplicate guard: no other queued or running run for #1607. Claimed with assignee, `in-progress` and the `🤖` comment.
- (1) The `GET /api/activities/calendar/{id}?as=coach|coordinator` read already returns each entry's `reason`
  (`substitutionHistory`). Members (`as=self|guardian`) never get `substitutions`. So the fix only renders it:
  `CoachSessionBlock`'s `HistoryLine` shows "Reason: …" under the line, with the panel's key
  `activities.substitutions.history.reason`. The phone history is read by the same scope as the panel record
  (`SCHEDULE_READ_KINDS`: the group's coach, the assigned coach, the coordinator, the administrator), and parents never see it.
- (2) `useAssignCoach` in `correct` mode now handles an optimistic-lock 409 (`extractOptimisticLockConflict`) inside the
  picker: the coach and the reason stay, the problem line says what happened, Save is disabled and "Reload" refetches
  the session (new lock token) and the options. The panel dialog was keyed by `updatedAt` and so remounted on reload;
  the correction dialog is now keyed by the session id. The assign mode keeps the platform conflict bar (out of scope).
- (3) PL wording without inflection: "{next} (zamiast: {prev})" and "{substitute} (zamiast: {coach})", as the issue
  proposes. EN stays "{next} for {prev}". The E06-S13 test's literal regex now uses `uiText`.

## Files changed

- `packages/app/src/modules/activities/components/club/CoachSessionBlock.tsx`, `components/club/club-client.ts`
- `packages/app/src/modules/activities/components/useAssignCoach.ts`, `components/CoachPickerFields.tsx`,
  `components/AssignCoachDialog.tsx`, `components/club/AssignCoachSheet.tsx`, `components/OccurrenceRecord.tsx`
- `packages/app/src/modules/activities/i18n/en.json`, `i18n/pl.json`
- `packages/app/scripts/vereino-ui-texts.baseline.json` (E06-S13 entry 3 → 2)
- `packages/app/.ai/qa/tests/activities/TEST-CS05-closed-by-and-coach-correction.spec.ts`,
  `E06-S13-coach-absence-substitutes.spec.ts`

## Commands and results

- `yarn test:integration:vereino --filter TEST-CS05`: 1 passed (2.5 min; the new 409 steps on the phone sheet and the
  panel dialog, and the reason in the phone history).
- `yarn test:integration:vereino --filter E06-S13`: 1 passed (2.2 min; the `forLine` check now through `uiText`).
- `yarn verify`: first run failed at `format:check` (two files unformatted; `yarn format`), then at `qa-texts:check`
  ("E06-S13 … has 2 hardcoded UI text(s) now; lower its entry to 2"; baseline lowered from 3 to 2); resumed runs
  passed every step, and a final full run passed (below).

## Open problems / next steps

None known.
