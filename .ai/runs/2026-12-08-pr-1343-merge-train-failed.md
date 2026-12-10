# Run: PR #1343 back onto the merge train (merge-train-failed)

- **Date:** 2026-12-08
- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1343 (issue #1342), which carried `merge-train-failed` with every required check (gate, integration shards, browser-smoke) red.
- **Branch:** `feat/issue-1342-szsp-default-dictionary` (worked on a detached HEAD at `origin/feat/issue-1342-szsp-default-dictionary`, pushed with `git push origin HEAD:feat/issue-1342-szsp-default-dictionary`).

## Goal

Find why every required check of #1343 failed, fix the cause, bring the branch up to date with `main` and leave it merge-ready. Never merge.

## Steps

1. Duplicate guard: no other queued or running run for PR 1343 or issue 1342.
2. CI run 48128232559 (head `099471df0`): every job on a self-hosted `cezar-ws-*` runner (`gate`, all nine integration shards, `browser-smoke`, `image-smoke`, `perf`) failed within a minute at `Run corepack enable` with `corepack: command not found` (exit 127). The jobs on GitHub-hosted runners (`changes`, `ops-lint`) passed.
3. Cause: the self-hosted runner outage of #1336 (fourth failure, recorded there 2026-12-08 18:18Z). The slot unit never applied the slot `PATH`, so steps ran without `node`/`corepack`. PR #1337 (commit 44c684a82) makes `run-slot` export the PATH; the owner installed it, and `CI_SELF_HOSTED` was set back to `true` at 18:48Z. A newer run (48135990674, `gate` on `cezar-ws-4`) passed `corepack enable` and `yarn verify`, so the runners work again.
4. Branch vs `main`: `git log HEAD..origin/main` is empty; the branch already contains the current `main`, and no merge was needed.
5. Reviewed the PR diff (new default dictionary version `2026-12-08-pzpn-manual`, kind defaults, topics, tests, spec changes). No other code references the retired codes (`trening_regularny`, `trening_mecz`, `mecz_ligowy`). It adds no migration, dependency or contract change. No findings.
6. `npx jest src/modules/activities/lib/__tests__/szsp-dictionary.test.ts`: 30 passed.
7. Cancelled the stuck first attempt of 48128232559 and reran it (attempt 2 started on the self-hosted runners). Then committed this log, so the train sees a new head and CI runs on it.

## Decisions

- No code change: the red checks came from runner infrastructure, which #1336/#1337 track. Nothing in this PR caused them.
- One commit (this log) instead of only a rerun: AGENTS.md wants a committed run log, and a new commit clears `merge-train-failed`.

## Files changed

- `.ai/runs/2026-12-08-pr-1343-merge-train-failed.md` (this log)

## Commands and results

- `gh api repos/wladku/Vereino/actions/jobs/147696992967/logs`: `Run corepack enable` → `##[error]Process completed with exit code 127.`
- `gh api repos/wladku/Vereino/actions/jobs/147701083420/logs`: `corepack: command not found`.
- `gh api repos/wladku/Vereino/actions/runs/48135990674/jobs`: `gate` steps `Run corepack enable`, `Run yarn verify` and `Guard` all `success` on `cezar-ws-4`.
- Dictionary unit tests: `Tests: 30 passed, 30 total`.

## Open problems / next steps

- #1337 still has to merge so `main` matches the installed runner setup.
- CI on the new head must go green; the merge train then retries #1343.
