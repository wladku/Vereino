# Run: apply the owner review to the operator usage statistics spec (PR #1390, #1389)

- **Trigger**: cezar run `b962b0e1` (`vereino-pr`), task "1390": apply the owner review comment "Owner review (2026-12-09): changes needed before Ready" on PR #1390 and the owner answers on #1389; set the spec to Ready.
- **Branch**: `docs/issue-1389-operator-usage-statistics` (worked on a detached HEAD at its origin tip; pushed with `git push origin HEAD:docs/issue-1389-operator-usage-statistics`).
- **Skill**: `om-auto-fix-pr` with the repo-local override; docs only.

## Goal

Every change of the owner review and every owner answer in the spec, D-060 and the brief; spec status Ready for implementation; no blocking Open Questions.

## Steps

1. Duplicate guard: no other queued or running run of #1390/#1389. PR head is in this repository (not a fork); claimed the PR (`in-progress`, `🤖` comment).
2. Detached at `origin/docs/issue-1389-operator-usage-statistics`; it already contained the tip of `main` (`defe907a4`), so the merge of `main` was a no-op at the start.
3. Read the owner review (PR comment 7566448670, `OWNER`) and the owner answers on #1389 (20:45Z, `OWNER`).
4. Read the pilot register code the new parts rest on: `operator-scope.ts` (`isProductionInstance`), `reminders.ts` (operator e-mail, dispatch `idempotencyKey`), `operator-scope-init.ts`, the `end` action, `foundation` `registerModuleSchedule` and the scheduled-job scope guard.
5. Rewrote the spec: staging pilots (REQ-US06, DD-US11, J-US06, TEST-US08, two columns and a `POST …/staging-pilot` action), quiet start/reminder/back e-mails with keys per spell and reminder number (REQ-US07, TEST-US05), the weekly summary (REQ-US13, DD-US12, TEST-US09, US-AC-13), retention without pruning and with rows kept after a club's deletion (REQ-US10, DD-US13, TEST-US07), the billing basis CSV removed and listed in Non-goals, Open Questions turned into a Resolved Questions table, status Ready.
6. Updated D-060 (first version as decided, status confirmed) and the brief (operator stakeholder line, Scope line D60, Decisions row D60).
7. Added the changelog file `2026-12-09-owner-review-ready.md`.

## Decisions

- Charts: the owner's answer 6 on #1389 said "small SVG trend lines and bars drawn by our own components"; the later PR review approved Q-US13 "use the platform `LineChart` / `BarChart`, no new dependency". The spec follows the later, explicit answer (DD-US10 records both); both agree on no new dependency.
- The staging pilot mark is refused on a counted row and on a production instance: #1389 says the mark is for a club "on a non-production instance", and a counted row already has the full statistics. This also keeps a staging copy of the production database free of marks, so it never e-mails.
- The weekly summary is a scheduled job of the operator organization (`registerModuleSchedule` + the scheduled-job scope guard), reading only the operator scope's register and usage rows: no system-scope read, no club scope. It is not a club job key, so `SWEEP_SCHEDULES` does not change; the build checks that `retire-club-schedules` leaves it alone.
- Staging pilot columns go into phase 1 (today's pilots are on staging, so the first list needs them); the weekly summary goes into phase 2 with the quiet e-mails; phase 3 keeps the backfill and the retention change only, as the review asked.
- Withdrawn identifiers (REQ-US08, J-US04, TEST-US06, US-AC-08, DD-US09) are not reused, so references in comments stay unambiguous.
- `quiet_notified_at` became `quiet_last_notice` (integer): the reminder number is what the idempotency key and the "only the latest due reminder" rule need.

## Files changed

- `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`
- `.ai/specs/research/decisions/D-060-operator-usage-statistics.md`
- `.ai/specs/product-brief.md`
- `.ai/specs/changelog/2026-12-09-vereino-operator-usage-statistics/2026-12-09-owner-review-ready.md` (new)
- `.ai/runs/2026-12-09-issue-1389-operator-usage-statistics-owner-review.md` (this log)

## Commands and results

- `yarn format:check`, `secrets:check`, `glossary:check`, `spec-changelogs:check`, `spec-questions:check`, `lessons:check`: all exit 0.
- `yarn guard`: no blocking findings (compared with `defe907a4`).
- `yarn verify`: all 27 steps passed (exit 0).
- `origin/main` (`defe907a4`) already in the branch at push time.

## Open problems and next steps

- After the merge: file the build stories E45-S02…S04 (phases 1–3).
