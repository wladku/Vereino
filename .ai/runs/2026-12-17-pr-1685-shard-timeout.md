# Run: PR #1685 — integration shard 6 timeout (merge-train-failed)

- **Trigger**: cezar `vereino-pr` run e4c15669, `om-auto-fix-pr 1685`. The required check `integration (shard 6/9)`
  failed and the PR carries `merge-train-failed`.
- **Issue / PR / branch**: #1683 / #1685 / `feat/issue-1683-messages-public-page` (worked on a detached HEAD at
  `origin/feat/issue-1683-messages-public-page`, pushed with `git push origin HEAD:feat/issue-1683-messages-public-page`).

## Steps

1. Duplicate guard: no earlier queued or running run for 1685.
2. Read the failing log (run 49987532833, job 154083231462). It ends with `Timed out waiting 3000s for the test suite
   to run`, `9 did not run` and `84 passed (50.0m)`. No test failed. The other eight shards passed.
3. Compared with the `main` push run 49980967234: shard 6 finished in 37 min there. The PR's run gave shard 6 different
   files, because its three new spec files change the longest-first plan. Sum of test times in PR shard 6: about
   35 min for the files the duration table knows, against 24 min planned. 20 of its 65 files were missing from
   `packages/app/.ai/qa/shard-durations.json` (last refreshed 2026-12-04, #1157) and were weighed at the mean of
   about 30 s, while they took 38-60 s each. The PR made no test slower; the plan had drifted.
4. `main` was already contained in the branch (0 commits behind), so there was nothing to merge.
5. Downloaded the nine `playwright-report-shard-*` artifacts of run 49980967234 and ran
   `node scripts/vereino-shard-plan.mjs update <9 × results.json>`: `616 file(s), 282.6 min`. `show 9` now plans
   31.4 min per shard (68-69 files). Only the PR's three new specs are unknown to the table.
6. The files of the old shard 6 that did not run: `platform/E20-S13-notices-and-checkboxes`,
   `platform/ISSUE-744-cross-site-api-check`, `web_push/ISSUE-1123-web-push-delivery`,
   `web_push/ISSUE-1260-web-push-audit-secrets`. Ran them locally, plus the PR's new specs TEST-SV06, TEST-SV07 and
   TEST-SV10 (results below).
7. Added lesson `shard-plan-drift-runs-a-shard-into-the-playwright-timeout`.

## Decisions

- Refreshed the table from one green full `main` run only. `update` sums every report it gets, so mixing in the PR's
  run would double the times.
- Did not add a tenth shard. The refreshed plan is 31.4 min per shard, well under the 50 min Playwright timeout.

## Files changed

- `packages/app/.ai/qa/shard-durations.json`
- `.ai/lessons/shard-plan-drift-runs-a-shard-into-the-playwright-timeout.md`
- `.ai/runs/2026-12-17-pr-1685-shard-timeout.md`

## Commands and results

- `yarn lessons:check`: catalog valid.
- Local integration runs (`yarn test:integration:vereino --filter <ID>`, first with a build, the rest `--no-build`):
  ISSUE-1123 7 passed (2.9m); ISSUE-1260 1 passed (1.9m); E20-S13 1 passed (2.2m); ISSUE-744 3 passed (1.9m);
  TEST-SV06 1 passed (2.0m); TEST-SV07 2 passed (2.2m); TEST-SV10 1 passed (2.0m). All exit 0.

## Open problems / next steps

- The merge train retries the PR on its next pass; nothing in the PR's own code needed a change.
