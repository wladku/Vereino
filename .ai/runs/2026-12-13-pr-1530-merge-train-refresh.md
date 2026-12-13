# Run: refresh spec PR #1530 after a merge-train failure (#1529)

- **Goal and trigger:** cezar `vereino-pr` run (2026-12-13): PR #1530 carries `merge-train-failed` although its own checks pass; read the train's failure, fix or refresh the PR, never merge.
- **Branch:** `docs/issue-1529-club-access-state-spec` (detached HEAD at its origin tip, pushed with `git push origin HEAD:docs/issue-1529-club-access-state-spec`).

## Steps

1. Duplicate guard: no other queued or running run for #1529/#1530.
2. Read the train comment (2026-12-13 14:08, "broke a batch on its own") and the failed batch run `CI merge-train/batch` 49113538702: only `integration (shard 5/9)` failed, at the start of `yarn test:integration:vereino --shard 5/9`, with `[ephemeral] starting the key store (Vault)` → `(HTTP code 404) no such container - No such image: hashicorp/vault:1.21@sha256:4e33b126…`. That is a Docker image pull failure on the runner (infra), before any test ran; the PR changes only `.ai/` docs.
3. Merged `origin/main` into the PR head (no conflicts), giving the train the new commit it needs before it takes the PR again.
4. `yarn spec-changelogs:check`, `yarn guard`, `yarn verify`, push.

## Decisions

- No code or doc change beyond the base merge: the failure was not caused by the PR. A flaky image pull is the CI's problem, not something a spec PR can fix.

## Files changed

- `.ai/runs/2026-12-13-pr-1530-merge-train-refresh.md` (plus the merge of `main`)

## Commands and results

- `yarn spec-changelogs:check`: valid.
- `yarn guard`: no blocking findings.
- `yarn verify`: all 27 steps passed.

## Open problems / next steps

- The train must take the PR again on the new head; the `merge-train-failed` label belongs to the train and is left alone.
