# Run: PR #969 merge-train failure (midnight-crossing integration run)

- **Trigger**: cezar `vereino-pr` task, `om-auto-fix-pr 969`. The PR carries `merge-train-failed`; `merge-train/verdict` = failure on head `23fa324b` ("broke a batch on its own").
- **Issue / PR / branch**: #968 / #969 / `docs/issue-968-pilot-club-seed-spec` (worked on a detached HEAD, pushed with `git push origin HEAD:docs/issue-968-pilot-club-seed-spec`).
- **Date**: 2026-12-01

## Steps

1. Duplicate guard: no other queued or running run for 969/968.
2. Read the PR comments: the train comment points to batch commit `222c5856` (`merge-train/batch` run 46528058030, base `e906769e`).
3. Failed jobs: `integration (shard 4/8)` and `integration (shard 6/8)`.
   - shard 6: `TEST-C14-scheduled-jobs.spec.ts:390`: expected `{ due: false, reason: 'before_first_month' }`, received `{ due: true, period: '2026-12' }`.
   - shard 4: `ISSUE-628-cross-club-isolation.spec.ts`: `5 isolation problem(s) in 7010 calls` (`/api/facilities/today`, `/api/payments/group-charges`, `/api/payments/cash`, `/api/people/persons` ×2: "the answer changed after club B was seeded").
4. Root cause: the run went from 22:32 to 23:08 UTC on 2026-11-30, i.e. it crossed midnight in Europe/Warsaw at the end of November. The database was migrated at 23:34 club time (`migrationAppliedOn` = November, `payments-rules.ts` `before_first_month`), and the assertions ran in December. ISSUE-628 read club A before and after midnight. The unrelated PR run 46528980083 (#974) failed TEST-C14 the same way in the same window. #969 is docs-only (a spec, its changelog file and a run log) and could not have caused it.
5. Merged `origin/main` (`e906769e`) into the PR head: no conflicts. The new commit makes the train retry the PR.
6. Filed #989 to make TEST-C14 and ISSUE-628 independent of a midnight crossing (out of scope for a docs PR).
7. Added lesson `ci-run-crossing-club-midnight-marks-a-batch-of-one-culprit`; `node scripts/check-lessons.mjs`: "Lessons catalog is valid".

## Decisions

- No test change on this PR: the PR is a spec-only design PR. The flaky tests belong to #989.
- No local integration run: the PR changes no code or test. The failing tests depend on the time of day, and a local run now (after midnight) would not reproduce or disprove the crossing.
- The spec stays `Draft` and the PR keeps its labels. Q-PL02–Q-PL04 still wait for the owner, and the train decides on its own retry.

## Files changed

- `.ai/lessons/ci-run-crossing-club-midnight-marks-a-batch-of-one-culprit.md` (new)
- `.ai/runs/2026-12-01-pr-969-merge-train-midnight.md` (this log)
- merge of `main` (no conflicts)

## Open problems / next steps

- #989: fix TEST-C14 and ISSUE-628 so a run crossing club-zone midnight passes.
- The owner answers Q-PL01–Q-PL09 on #969 before phase 1.
