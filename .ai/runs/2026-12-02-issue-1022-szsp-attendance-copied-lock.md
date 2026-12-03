# Run: issue #1022 — SZSP copy view phase 3 (attendance in SZSP terms, copied mark, lock reminders)

- **Trigger:** cezar run `b92921da-e315-45e9-8929-80ea33e7db10` (workflow `vereino-issue`), issue #1022 labelled `cezar`.
- **Spec:** `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`, phase 3 (REQ-SZ07, REQ-SZ08, REQ-SZ09; TEST-SZ05, TEST-SZ06, TEST-SZ08).
- **Branch:** `feat/issue-1022-attendance-szsp-copied-mark`, stacked on the phase 1 branch `feat/issue-1020-certification-setting-do-szsp` (#1020).
- **Approvals:** the additive migrations (Q-SZ08) and the meaning of "excused" (Q-SZ02) by the owner on #1017, 2026-12-02 (`## Owner decision`).

## Steps

1. Duplicate guard: no other run of #1022. Phase 1 (#1020, run `a65a94eb`) had only its `club_core` commit and no PR, so the first session stopped without a claim and said why on the issue.
2. Resumed when the phase 1 branch had its view, marks and planning job (`96db7be6`); stacked the branch on that commit, claimed the issue.
3. Pure logic `activities/lib/szsp-attendance.ts` (statuses, mapping through `pzpnAttendanceStatus`, override, lock times, reminder window and due rule, player order, lock digests) and the copied fingerprint and lock key in `lib/szsp-fingerprint.ts`; unit tests `lib/__tests__/szsp-attendance.test.ts` (TEST-SZ08, phase 3 functions).
4. Entities and migration `Migration20261202055532_activities` (`szsp_copied_at/_by_person_id/_fingerprint`, `szsp_lock_reminded_at` on `activities_occurrences`; `szsp_status_override` on `activities_attendances`), generated with `yarn db:generate`, reviewed (two tables, additive, nullable), restyled with `lock_timeout` like phase 1's. Not applied anywhere.
5. View (`services/szsp-view.ts`): per held session the players (roster participants on the day plus anyone with a row — the CSV list) by surname in SZSP's terms, the copied mark with its fingerprint and change flag, `lockAt`/`locked`, and `canOverride` on the page.
6. Marks command: `copied` handled like `planned` (own columns, fingerprint of the statuses, refused for a cancelled session); the unreleased `szsp_mark_unavailable` code removed. Undo snapshots name the mark kind (phase 1 entries default to `planned`).
7. Override: command `activities.szsp.attendance_override` + `PUT /api/activities/szsp/attendance-override` (coach 403 `scope_denied`, outside grant 404, no row 404 `szsp_attendance_not_found`, version 409), audited and undoable; never touches `actual`/`declared`.
8. Hourly club job `activities:szsp-deadline-reminders` (lock part): service `services/szsp-deadline-reminders.ts`, command `activities.szsp.deadline_reminders`, worker, CLI `activities szsp-deadline-reminders --now`, notification type and e-mail template `activities.szsp_attendance_lock_due`.
9. UI (`ClubSzspList.tsx`): collapsible attendance per card, lock time, override select for coordinators, copied tick, "attendance changed since marked", "locked in SZSP"; en/pl catalog keys.
10. Tests: isolation probes for the copied mark and the override route; TEST-SZ05 (browser), TEST-SZ06 (job); ISSUE-629's sweep count 26 → 27.
11. Phase 1 opened PR #1024 (head `877915f8`, which also moved the view reads of `activities.szsp.mark` out of the write transaction, #728): rebased onto it; one conflict in `commands/szsp.ts`, resolved by keeping phase 1's read-before-write order and choosing the fingerprint by mark kind there.
12. TEST-SZ05's axe scan found a `definition-list` violation in phase 1's copy rows (the copy button was a direct child of the `dl` row): moved the button inside the `dd`.
13. Screenshots at 375 px showed the override select squeezing the player names and the select text running under its arrow: the row now puts name and status on one line and the select full-width below on phones (`sm:` side by side).

## Decisions

- **Stacked on an unpublished phase 1 commit** instead of waiting for its PR: the issue allows a stacked PR, and the phase 1 commit already held every seam phase 3 needs. The PR names the base and is rebased when phase 1 changes.
- **Pure logic in a new `lib/szsp-attendance.ts`** instead of growing phase 1's `lib/szsp.ts`, to keep the stacked diff away from lines phase 1 may still change.
- **One transaction per club run for the lock digests** (advisory lock, re-read, enqueue, stamp `szsp_lock_reminded_at`): a failure rolls back the whole run and the next hour retries; never a reminder without the stamp or the reverse.
- **`canOverride` comes from the server** (reports.view and a coordinator or administrator grant on the team), so the page makes no extra feature-check call and shows no control the route would refuse.
- **The override bumps the attendance row's `updated_at`** (it is the row's version, the spec's 409); the copied fingerprint changes with the status, so "changed since marked" follows.
- **TEST-SZ05 sets the two declarations' `declared_at` in SQL** (as E27-S01 does): a declaration before a session that has already started cannot be made through the API in one test run.

## Files changed

See the PR diff; main areas: `packages/app/src/modules/activities/{lib,services,commands,api/szsp,components/club,workers,emails,i18n,data,migrations}`, `packages/app/.ai/qa/tests/{_fixtures,activities,foundation}`, the spec's Q-SZ02 row and its changelog entry.

## Commands and results

- `npx jest lib/__tests__/szsp-attendance.test.ts lib/__tests__/szsp.test.ts`: 25 passed.
- `yarn db:generate`: `activities: generated Migration20261202055532_activities.ts`, other modules no changes.
- `yarn typecheck`: clean.
- `yarn verify`: first run failed at `format:check` (fixed with `yarn format`), then `glossary:check` ("zajęcia" is a retired term in Polish texts; reworded to "termin"), then `test` (`club_core/lib/__tests__/error-codes.test.ts` expected phase 1's new codes — fixed by phase 1 in `877915f8`), after the rebase `lint` on a leftover Playwright HTML report in `.ai/qa/test-results` (deleted). Final: `[verify] all 19 step(s) passed`.
- `yarn test:integration:vereino --filter <ID>`, one per run, all `1 passed` (ISSUE-629 `2 passed`): TEST-SZ05, TEST-SZ06, TEST-SZ02, ISSUE-628, ISSUE-629, TEST-O08. TEST-SZ05 first failed with `locator.uncheck: Clicking the checkbox did not change its state` (the tick is controlled and changes after the save and reload; the test now clicks and waits), then on the axe `definition-list` finding (fixed in the list); rerun after the layout change: passed.
- Screenshots (375 px override, desktop light and dark) from a temporary, uncommitted copy of TEST-SZ05, attached to the PR.

## Open problems and next steps

- This PR is stacked on #1024 (phase 1); it merges after it, and is rebased when #1024 changes.
- Phase 2 (#1021, PZPN type and subtype) still waits for Q-SZ01; phase 4 (#1023) can reuse the hourly job and its advisory lock for the outline part.