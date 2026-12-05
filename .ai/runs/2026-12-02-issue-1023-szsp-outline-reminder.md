# Run: issue #1023 — SZSP copy view phase 4 (outline reminder for higher levels)

- **Trigger:** cezar run `08a9ab05-3bea-4f40-9c83-e46700a2e573` (workflow `vereino-issue`), issue #1023 labelled `cezar` again after the first run (`7e636b57`) stopped without a claim (phase 1 and phase 3 not ready).
- **Spec:** `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`, phase 4 (REQ-SZ10; TEST-SZ07, TEST-SZ08 outline window).
- **Branch:** `feat/issue-1023-szsp-outline-reminder`, stacked on PR #1025 (phase 3, `feat/issue-1022-attendance-szsp-copied-mark`); phase 1 is on `main` (#1024).
- **Approvals:** the additive migration (Q-SZ08) by the owner on #1017, 2026-12-02 (`## Owner decision`), as the issue records.

## Steps

1. Duplicate guard: no other queued or running run of #1023 (the earlier one was `done`). Phase 1 merged as #1024. Phase 3 was open as #1025 with conflicts against `main`, and run `a0ad08f4` was fixing them, so I started on `main` plus the phase-3 commit (`942cb709`, cherry-picked) and claimed the issue.
2. Pure logic `activities/lib/szsp-outline.ts`: outline deadline (start − 3 h, none at green), reminder window (start in (now + 3 h, now + 27 h], Q-SZ07), due rule (planned, not reminded), per-recipient digests with the coach/coordinator perspective of the first session. Idempotency key `szsp-outline:{personId}:{hash}` in `lib/szsp-fingerprint.ts`. Unit tests in `lib/__tests__/szsp-outline.test.ts` (100 %).
3. `training` resolver `trainingOutlinePresence` (`training/services/outline-presence.ts`, DD-SZ13): which sessions have their own outline or a series outline. Ids in, ids out. Registered in `training/di.ts`. `activities` resolves it with `hasRegistration`, so the outline reminder is off without `training`.
4. Column `szsp_outline_reminded_at` on `activities_occurrences`: entity, `yarn db:generate` → `Migration20261202073103_activities` (one nullable column), restyled with `lock_timeout`. Not applied anywhere.
5. Outline part `services/szsp-outline-reminders.ts`: re-reads under its own club advisory lock, queues one digest per recipient and stamps the column in one transaction, without touching `updated_at`. `services/szsp-deadline-reminders.ts` now runs the lock part, then the outline part; a failure in either counts in `failed` and the other still runs. Counts gain `outlineSessions` and `outlineReminded`.
6. Notification type and e-mail template `activities.szsp_outline_due`. The link opens the first session's page (`?as=coach` for a group leader, else `?as=coordinator`), where the outline widget is. en/pl texts. Club job description updated.
7. Tests: new TEST-SZ07. TEST-SZ06 and the `_fixtures/szsp.ts` run type expect the two new count fields.
8. Run `a0ad08f4` pushed #1025 with `main` merged in. I rebased my two commits onto that head without conflicts; the base changed only by #1025's run log.

## Decisions

- **The outline part is a separate service file and transaction.** This keeps the stacked diff away from phase 3's lines and makes the two reminder kinds fail independently.
- **The presence resolver also counts a series outline** (`activity_id` set, `occurrence_id` null), as the spec's due rule says ("no outline for the session or its series"). Normally each session already has its own copy.
- **The digest links one session page.** Each person gets one digest per run, and the hourly window rarely holds more than one session per team. The page is where an outline is created or attached (J-SZ05).

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/szsp-outline.test.ts --coverage`: 6 passed, 100 % on `szsp-outline.ts`.
- `yarn db:generate`: `activities: generated Migration20261202073103_activities.ts`, other modules no changes.
- `yarn generate`, `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter TEST-SZ07`: 1 passed. `--filter TEST-SZ06`: 1 passed.
- `yarn verify`: see the PR.

## Open problems and next steps

- Merge after #1025 (phase 3). This PR's base is #1025's branch.
- Not covered by an integration test: a club without `training` (the module is always enabled in this app), so that path is checked only by review (`hasRegistration` guard).
- Phase 2 (#1021) still waits for Q-SZ01; the spec stays `In progress`.
