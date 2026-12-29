# Run: PR #2109, integration shard 1/12 timed out

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr), started because the required check `integration (shard 1/12)` failed on PR #2109.
- **Issue / PR / branch:** #2096 / #2109 / `feat/issue-2096-start-of-the-club-training-schedule` (worked on a detached HEAD, pushed with `HEAD:<branch>`).
- **Goal:** get the required checks of #2109 green without changing what it tests.

## Steps

1. Duplicate guard: no other queued or running run for #2109 or #2096.
2. Read the failed job log (run 52416833370, job 162144666350). No test failed: `59 passed (50.0m)`, `11 did not run`, then `Timed out waiting 3000s for the test suite to run`. The shard stopped at the 50-minute Playwright cap (`PW_GLOBAL_TIMEOUT_MINUTES`). Slowest file: `ISSUE-628-cross-club-isolation.spec.ts` (13.5 min).
3. Compared with `main`:
   - the latest `main` run (52397161499, "spec close-outs, round 3 (#2071)") failed shard 1 the same way: `41 passed (50.0m)`, `33 did not run`, ISSUE-628 cut off at 9.2 min;
   - a green `main` run (52375999004) finished shard 1 in 32.1 min (`74 passed`), with TEST-A10 at 34.0 s; in the failing run TEST-A10 took 1.1 min.
   So every test ran about twice as slow on the self-hosted runner. The PR's own tests in this shard (`ISSUE-1845-start-checklist-payments`) passed. Classification: infra (runner load), not a defect of #2109.
4. `git merge origin/main`: already up to date, nothing to resolve.
5. Waited for the rest of run 52416833370, then pushed this log, which starts a fresh CI run.

## Decisions

- No code or test change: the failure names no test, and changing the cap or skipping tests would be green by cheating.
- No review pass in this run: it was triggered by the CI failure only. The PR still needs its review (`review` label).

## Files changed

- `.ai/runs/2026-12-29-pr-2109-shard-1-timeout.md` (this log).

## Open problems

- Shard 1 (with ISSUE-628) is close to the 50-minute cap whenever the runner is loaded; `main` is red on it too. If it keeps happening, rebalancing shard 1 or splitting ISSUE-628 is a separate issue.
