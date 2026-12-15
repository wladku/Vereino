# Run: PR #1595 (`@ai-sdk/openai` 4.0.128 → 4.0.132, lockfile) red CI

- **Trigger:** cezar `vereino-pr` task, skill `om-auto-fix-pr` on PR #1595 (Renovate, no issue); required check `integration (shard 1/9)` failed.
- **Branch:** `renovate/ai-sdk-openai-4.x-lockfile`, worked on a detached HEAD at `origin/renovate/ai-sdk-openai-4.x-lockfile` and pushed with `git push origin HEAD:renovate/ai-sdk-openai-4.x-lockfile` (no force push).

## Steps

1. Duplicate guard: no other queued or running run for #1595.
2. Base: the branch already contained `origin/main` (0 commits behind), so no merge was needed.
3. CI failure (run 49212238846, job 151399931061): 72 tests passed, then at 05:37:04 every pool connection of the app and the queue workers ended with `Connection terminated unexpectedly`, the queue worker exited with code 1 (`[server] Shutting down...`), and the following CLI fixture calls failed with `ECONNREFUSED 127.0.0.1:33311`. The 7 failed tests (TEST-N16, TEST-PR08, four ISSUE-1311 tests, ISSUE-1125-web-push-07) were the ones running at that moment or after it. The log shows no application error before the connection loss, so the Testcontainers PostgreSQL container on the self-hosted runner went away: an infrastructure failure.
4. The PR changes only `yarn.lock` (`@ai-sdk/openai` `^4.0.50` resolves to 4.0.132 with `@ai-sdk/provider-utils` 5.0.90). That is a patch bump inside the declared range, so it is no new dependency and no Ask First item, and it cannot end a database container.
5. Ran each of the failed specs locally against this head; all pass.

## Decisions

- No code change: the failure was not caused by the PR. Pushing this log gives CI a new head and a full fresh run.

## Files changed

- `.ai/runs/2026-12-14-pr-1595-ai-sdk-openai-ci.md`

## Commands and results

- `yarn install --immutable`, `yarn generate`, `yarn typecheck`: pass.
- `yarn test:integration:vereino --filter TEST-N16`: 1 passed (2.5m).
- `yarn test:integration:vereino --filter TEST-PR08`: 1 passed (1.9m).
- `yarn test:integration:vereino --filter ISSUE-1311`: 4 passed (2.4m).
- `yarn test:integration:vereino --filter ISSUE-1125`: 2 passed (2.3m).

## Open problems / next steps

- CI must go green on the new head; the merge train then takes the PR. If the PostgreSQL container keeps dropping mid-shard on the self-hosted runner, that is a runner problem (Docker or memory pressure), not a PR problem.
