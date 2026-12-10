# Run: PR #1407 — merge-train batch failure (issue #1405)

- **Trigger:** cezar `vereino-pr` run `3e4e679c-528e-48ee-aab4-7f06221b6001`: PR #1407 carries `merge-train-failed`; `merge-train/verdict` = failure on head 5a9295581 ("broke a batch on its own").
- **Issue / PR / branch:** #1405 / #1407 / `ci/issue-1405-scoped-integration-tests` (worked on a detached HEAD at the origin branch, pushed with `git push origin HEAD:ci/issue-1405-scoped-integration-tests`).

## Steps

1. Duplicate guard: no other queued or running run for 1407/1405.
2. Read the failed batch run 48603263148 (`merge-train/batch`, head fe98c178b = this PR alone on main 41b75edb4). Only `integration (shard 9/9)` failed (and the `integration` roll-up because of it). Shards 1–8, `gate`, `browser-smoke` and all four heavy jobs passed.
3. Shard 9 failed about a minute in, before any test, in `npx playwright install --with-deps chromium`:
   `E: Unable to locate package fonts-unifont` … `Package 'fonts-freefont-ttf' has no installation candidate` → `Failed to install browsers`, exit code 100. The `apt-get update` that Playwright runs printed no `Hit:`/`Get:` lines (shard 8, with the same image `ubuntu-26.04 20261207.23.1` and agent `20261207.648`, read `azure.archive.ubuntu.com resolute*` normally).
4. The same error also failed `main` runs 48603051126, 48557083916 and 48470590459, and batches 48557259844 and 48448174973 today. Issue #1414 already tracks it ("integration shards fail in playwright install --with-deps on hosted runner agent 20261207.648 (no apt sources)"). The owner approved it, and cezar run `7a03f486` has claimed it on branch `fix/issue-1414-integration-shards-playwright-deps`.
5. Merged `origin/main` (41b75edb4) into the PR head: clean, no conflicts.

## Decisions

- No code change in this PR. The failing step is not touched by the PR's diff (the PR changes the shard matrix, `VEREINO_SPECS` and the heavy-job conditions, not the Playwright install step). The fix belongs to #1414, which is claimed by another run. Adding it here would make two branches edit the same `ci.yml` lines.
- The new merge commit gives the train the new head it needs to batch this PR again.

## Commands and results

- `yarn test:scripts` → exit 0; 1039 tests, 1039 pass; coverage 100 % for all files (`ci-scope.mjs` included).
- `yarn guard` → exit 0, no blocking findings (one warning: `.github/workflows/ci.yml` agent rule file changed).
- `EVENT_NAME=pull_request PR_LABELS= node scripts/ci-scope.mjs origin/main HEAD` → `full=true`, `shards=[1..9]`, `heavy` = all four jobs (single-PR train rule).
- Integration tests: none run. The PR adds or edits no spec, and the merge of `main` had no conflicts.

## Open problems / next steps

- The batch can fail again in the same way until #1414 lands, whenever a shard lands on hosted agent `20261207.648` without apt sources.
- The PR still needs green required checks on the new head.
