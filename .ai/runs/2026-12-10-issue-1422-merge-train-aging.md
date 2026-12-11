# Run: merge train ages old PRs above priority-medium (#1422)

- **Trigger:** cezar `vereino-issue` run `4356b3c1-c3fd-4e57-885b-ff5b33897d74`, issue label event on #1422 (owner decision, 2026-12-10, recorded in the issue body).
- **Issue:** #1422 — `priority-low` PRs starved while new `priority-medium`/`priority-high` PRs kept arriving.
- **Branch:** `feat/issue-1422-merge-train-age-priority`
- **Spec:** none needed (`direct`): a small change to the train's ordering whose rule the owner fixed in the issue.

## Steps

1. Duplicate guard: no other queued or running run for #1422. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `scripts/merge-train-plan.mjs`: `parseAgingHours` (`MERGE_TRAIN_AGING_HOURS`, 1–720, default 24), `openHours` (whole hours since `createdAt`), `queueRank` (high 0, aged 1, medium 2, rest 3), `byQueueOrder` now takes the aging settings, `trainQueue(prs, skipLabels, { now, agingHours })` also answers `aged` (`{ pr, hours }`, the PRs aging moved up; an aged `priority-high` PR is not listed), `agedLine` formats the log line. `planMergeTrain` and `planBatch` accept `now` and `agingHours` and pass them on; their answers keep their shape.
3. `scripts/merge-train.mjs`: reads `MERGE_TRAIN_AGING_HOURS`, stores `createdAt: pull.created_at` on each PR, passes `agingHours` to every plan and `trainQueue` call, prints the aging hours in the start line and the `aged above priority-medium: #N aged (H h), …` line after each queue read.
4. `.github/workflows/merge-train.yml` passes `vars.MERGE_TRAIN_AGING_HOURS` like `MERGE_TRAIN_BATCH_MAX_AGE_MINUTES`; `SDLC.md` (queue order) and `docs/ops/github-settings.md` (section 6a) describe the rule.
5. Unit tests in `packages/app/scripts/__tests__/merge-train-plan.test.mjs` (`queue aging`): aged low before fresh medium (both plans), fresh high before aged low, two aged PRs oldest first, configured hours and unreadable `createdAt`, the `aged` list and its log line, the defaults, `openHours`, and `parseAgingHours` bounds and invalid values.

## Decisions

- "Oldest first within a rank" stays the PR number, as before; `createdAt` only decides whether a PR has aged.
- A PR without a readable `createdAt` never ages, so existing callers and tests without it keep today's order.
- The plans' answers are unchanged in shape (many tests compare them whole); the aged list comes from `trainQueue`, which the runner already calls.

## Commands and results

- `yarn test:scripts` → `tests 1006, pass 1006, fail 0`; `merge-train-plan.mjs` coverage 100/100/100.
- Read-only dry run against the live repository (`MERGE_TRAIN_DRY_RUN=1`, owner token): `aged above priority-medium: #1299 aged (67 h), #1301 aged (63 h), #1317 aged (55 h), … #1379 aged (24 h)`; `plan: merge #1363`. Nothing was changed (dry run skips every write).
- `yarn verify` → all 21 steps passed (first run stopped at `format:check` on the new test file; `yarn format`, then `yarn verify --from format:check` green). `yarn guard` → no blocking findings (warning: `.github/workflows/merge-train.yml` changed).

## Open problems / next steps

- Per BT-D05 this PR changes `scripts/merge-train*` and `.github/`, so it rides in a batch alone.
