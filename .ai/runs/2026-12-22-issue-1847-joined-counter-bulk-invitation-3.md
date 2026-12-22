# Run: PR #1865 merge-train failure, second time (issue #1847)

- **Trigger:** cezar `vereino-pr` run (`om-auto-fix-pr`), PR #1865 labelled `merge-train-failed` again (`merge-train/verdict` = "broke a batch on its own" on `b60aa78d3`).
- **Branch:** `feat/issue-1847-joined-counter-bulk-invitation`, worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:<branch>`.

## Steps

1. Duplicate guard: no other queued or running run for 1865/1847.
2. Read the batch commit `aecd7214c` (`merge-train: batch #1865`, base `fe46e3672`), CI run 51072863223. The only failed job was `integration (shard 3/10)`:
   ```
   ##[error]Timed out waiting 3000s for the test suite to run
   2 did not run
   76 passed (50.0m)
   ✘  77 .ai/qa/tests/web_push/ISSUE-1136-web-push-follow-ups.spec.ts:22:1 › ISSUE-1136-web-push-01 … (18.3s)
   ```
   No assertion failed. The shard hit the 50-minute Playwright global cap (`PW_GLOBAL_TIMEOUT_MINUTES`), and ISSUE-1136 was cut off while it ran. Shard durations on recent runs of `main`, the train and other PRs are 45–57 minutes. This is the known shard-plan drift of #1868, which the open PR #1871 fixes (twelve shards). This PR adds no test to shard 3's files and does not touch web_push.
3. Merged `origin/main` (5 commits: #1844, #1866, #1869, #1883, #1884) into the PR head. The merge was clean. `yarn generate` and `yarn typecheck` were green.
4. `yarn verify --from entity-tables:check` and the integration tests of the PR plus the overlapping people invitation tests from `main` (see Results).

## Decisions

- I did not change CI, shard plans or the test: the timeout is a suite-wide infra problem that #1871 owns. The PR needs a new commit for the train to retry, and merging `main` gives it one.

## Results

- `yarn generate`, `yarn typecheck`: green.
- `yarn verify --from entity-tables:check`: `[verify] all 26 step(s) passed`.
- `yarn test:integration:vereino --filter <ID>` on the merge result, one id per run: TEST-FI05 `1 passed (1.6m)`, TEST-FI06 `1 passed (1.6m)`, TEST-FI08 `1 passed (1.5m)`, TEST-N04 `2 passed (1.9m)`, TEST-FI07 (invitation reminder from `main`, same area) `1 passed (1.7m)`.

## Open problems / next

- The shards stay close to the 50-minute cap until #1871 (#1868) lands, so any batch can time out again for reasons unrelated to its PRs.
- The train picks the PR up again on the new head. Nothing for this PR is owed beyond that.
