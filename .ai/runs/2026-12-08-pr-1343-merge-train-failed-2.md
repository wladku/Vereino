# Run: PR #1343 merge-train-failed again (runner outage, fifth failure of #1336)

- **Date:** 2026-12-08
- **Trigger:** cezar `vereino-pr` run `9658ee11` (om-auto-fix-pr) for PR #1343 (issue #1342), labelled `merge-train-failed` after CI run 48138090946 (head `cfe0f1b4b`) failed the integration shards, `browser-smoke`, `image-smoke` and `perf` at 19:30Z.
- **Branch:** `feat/issue-1342-szsp-default-dictionary`, worked on a detached HEAD at its origin tip and pushed with `git push origin HEAD:feat/issue-1342-szsp-default-dictionary`.
- **Previous run:** `.ai/runs/2026-12-08-pr-1343-merge-train-failed.md`.

## Goal

Find why the required checks failed, fix the cause if it is in this PR, bring the branch up to date with `main`, and verify the PR's integration tests locally. Never merge.

## Steps

1. Duplicate guard: the only queued or running run for 1343/1342 is this one.
2. Failed job logs of run 48138090946:
   - integration shards 1 and 5 and `perf`: `Could not find a working container runtime strategy` (Testcontainers); shard 1 also `Error: connect ENETUNREACH 2603:1061:14:34::1:443`.
   - `image-smoke`: `ERROR: failed to connect to the docker API at unix:///run/user/999/docker.sock`.
   - `browser-smoke`: `Install dependencies` → `Error: The onCancel handler was attached after the promise settled.`, exit 1.
   `gate` (yarn verify + guard) was green on that run.
3. Cause: the self-hosted runner outage of #1336 (its fifth failure: `ProtectHome=tmpfs` hides `/run/user` inside the slot units, so rootless Docker is unreachable). The fix is on PR #1337 (`53b163bb2`, `547ea6095`), still open at 20:30Z. Nothing in this PR causes it.
4. `git rev-list --count HEAD..origin/main` = 0: the branch already contains the current `main`; no merge needed.
5. Reviewed the diff again: the retired codes (`trening_regularny`, `trening_mecz`, `mecz_ligowy`) appear only in the dictionary comment and in the unit test that asserts they are gone; `szsp.test.ts` uses the old label only as a plain fixture string.
6. Local verification (below), then committed this log.

## Decisions

- No code change: every failure is runner infrastructure (#1336/#1337).
- Pushed only this log, so the PR has a new head for the train once the runners work. CI on it will stay red on the Docker jobs until #1337 is installed on the runners; after that, rerunning the failed jobs (or the train's own retry) is enough.

## Files changed

- `.ai/runs/2026-12-08-pr-1343-merge-train-failed-2.md` (this log)

## Commands and results

- `yarn workspace @vereino/app jest src/modules/activities/lib/__tests__/szsp-dictionary.test.ts --coverage=false`: `Tests: 30 passed, 30 total`.
- `yarn test:integration:vereino --filter TEST-SZ04`: `✓ TEST-SZ04 SZSP type and subtype ... (16.0s)`, `1 passed (1.6m)`.
- `yarn test:integration:vereino --filter TEST-SZ02`: `✓ TEST-SZ02 Do SZSP list ... (10.9s)`, `1 passed (1.5m)`.

## Open problems / next steps

- #1337 must merge and be installed on the runners (`sudo scripts/ci-runner-setup.sh install`); then rerun the failed jobs of this PR's latest CI run so the merge train picks #1343 up again.
