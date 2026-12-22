# Run: #1867 — check four components for the stale row lock token after a write

- **Trigger**: cezar run `88518559-d7fc-4da2-bb2c-527cfbfcf5e0` (workflow `vereino-issue`), skill `om-auto-fix-issue`, 2026-12-22.
- **Issue**: #1867 (bug, priority-low, risk-low; follow-up of PR #1814 / #1795).
- **Branch**: `fix/issue-1867-stale-row-lock-token-checks`.
- **Spec**: none; this is a bug fix (`direct`).

## Goal

PR #1814 named four components that release their buttons (`setBusy(false)`) before `await refresh()`: `SessionLifts`, `GuardianshipsPanel`, `RolesPanel`, `ClubSessionPage`. Check each one: does it send a row lock token, and can a second click between the write and the refresh send a spent one? Fix the affected ones with the #1814 pattern.

## Findings

| Component | Lock token | Affected | Path to the 409 |
|---|---|---|---|
| `people/components/GuardianshipsPanel.tsx` | `updatedAt` in `x-om-…` header (`PUT /api/people/guardianships`, `POST …/{id}/end`) | yes | The editor stays open until `save()` returns, which awaits the refresh; Save is enabled again earlier, so a second Save sends the spent token. |
| `activities/components/club/ClubSessionPage.tsx` | declaration `updatedAt` (`POST /api/activities/attendance/declare`, `…/guardian-decision`) | yes | "Not attending" is still not the current answer until the refresh, so a second click sends the spent token. |
| `lifts/components/SessionLifts.tsx` | request/offer `updatedAt` in the body (`POST /api/lifts/requests/{id}/{action}`, offer withdraw) | yes | The decision card with "Accept"/"Decline" stays until the refresh; a second click sends the spent token. |
| `people/components/RolesPanel.tsx` | none in its own write | no | Its own write is `POST /api/people/role-assignments` (a create, no token). Edit and End run in `RoleAssignmentDialog`, which sends `row.updatedAt` but closes on success; a stale token would need the dialog reopened, filled and submitted inside the refetch, which is not a quick second click. |

`ImageConsentStaff` (inside `GuardianshipsPanel`) awaits `onDone()` before `onClose()`, so it is already safe.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1867. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. Fix (same pattern as #1814): `busy` stays until the refresh has finished (`try { await refresh() } finally { setBusy(false) }`) and a ref refuses a write that starts before React re-renders `busy`. In `SessionLifts` the ref check guards only the row actions (`runRowAction`): the sheet has its own `pending` that already covered its refresh, and a refused write from `run` would show a refusal text in the sheet.
3. No `setQueriesData` with the write's answer: the three write routes answer different shapes and the refresh-gated buttons already close the window; kept minimal.
4. Regression spec `packages/app/.ai/qa/tests/people/ISSUE-1867-quick-second-click-lock-tokens.spec.ts`: three tests, one per affected component, each clicks a write twice without waiting. The first version (no delay) passed for two of three components against the old code: a local refetch takes milliseconds and Playwright re-checks a disabled button after 20/100/500 ms, so it missed the window. The spec now delays API reads by 1.5 s after the first click (a slow connection), which makes the window reliable.
5. Lesson `release-row-buttons-after-the-refresh-not-before` updated with the #1867 results (double click as the simplest trigger; dialog pattern).

## Commands and results

- `yarn workspace @vereino/app typecheck:qa` — exit 0.
- Old code, spec without the delay: `1 failed, 2 passed` (only guardianships caught: the conflict text showed).
- Old code, spec with the delay: `3 failed` — guardianships and session page show "This record was modified by someone else"; lifts recorded `POST /api/lifts/requests/<id>/accept` answered `409`.
- With the fix: `3 passed (2.2m)`.
- `yarn verify`: `all 28 step(s) passed` (first run, lint with 1 warning, no error).
- `yarn guard`: `No blocking findings.`

## Files changed

- `packages/app/src/modules/people/components/GuardianshipsPanel.tsx`
- `packages/app/src/modules/activities/components/club/ClubSessionPage.tsx`
- `packages/app/src/modules/lifts/components/SessionLifts.tsx`
- `packages/app/.ai/qa/tests/people/ISSUE-1867-quick-second-click-lock-tokens.spec.ts`
- `.ai/lessons/release-row-buttons-after-the-refresh-not-before.md`
- this run log

## Open problems / next steps

None. No route, schema or contract changed.
