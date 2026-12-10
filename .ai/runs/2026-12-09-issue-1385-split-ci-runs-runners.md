# Run: split every CI run between cezar-ws and GitHub-hosted runners (#1385)

- **Trigger:** cezar `vereino-issue` run on the `cezar` label of #1385 (owner issue, 2026-12-09).
- **Skill:** `om-auto-fix-issue` with the repo-local override; route `direct` (CI workflow and tooling change, no spec, no Ask First item: no dependency, migration or product contract).
- **Branch:** `feat/issue-1385-split-ci-runs-runners`.

## Goal

With `CI_SELF_HOSTED=true` one CI run sent all 13 heavy jobs to the 8 cezar-ws slots (133 jobs queued at 19:42Z on 2026-12-09) while GitHub's 20-job pool sat partly idle. Every run should use both pools, with the split tuned by a repository variable.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1385. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `.github/workflows/ci.yml`: `integration-shard` gets the self-hosted expression narrowed by `matrix.shard <= fromJSON(vars.CI_SELF_HOSTED_SHARDS || '4')`; `gate`, `browser-smoke`, `image-smoke` and `perf` now run on `ubuntu-latest` (the issue's recommended default). The trusted-event allow-list (push or same-repository PR) is unchanged, so fork PRs never reach the server.
   - *Why the four short jobs go to GitHub without a variable of their own:* the issue asks for one tuning knob (shards); their self-hosted adjustments (free ports, no sudo, Lighthouse on Playwright's Chromium) stay in the steps, so moving one back is a two-line change.
   - *Default `'4'` through `||`:* an unset variable is the empty string, which is falsy; `'0'` is a non-empty string, so `0` sends no shard to the server.
3. `scripts/check-ci-runners.mjs`: `SELF_HOSTED_JOBS` is now `['integration-shard']`, `SELF_HOSTED_RUNS_ON` the split expression (default from `SELF_HOSTED_SHARDS_DEFAULT = 4`), and the expression is refused on any other job of `ci.yml` (new error text names the allowed job).
4. Tests (`packages/app/scripts/__tests__/check-ci-runners.test.mjs`): the expression carries the shard clause and default; the real `ci.yml` has exactly one non-hosted `runs-on` (the shards); an unsplit or tampered expression, a hosted shard job, a missing shard job, and the expression on `gate`/`perf` or at top level all fail.
5. Docs: `docs/ops/ci-runners.md` (what runs where, the expression, the check, a new section *Every run uses both pools* with the 2026-12-09 measurements, tuning, re-measuring and a `runner_name` check command; the re-install-restarts-slots warning from the issue; capacity note), `docs/ops/github-settings.md` (new variable), `SDLC.md` ("Where CI runs").

## Commands and results

- `node scripts/check-ci-runners.mjs` → `ci-runners:check: 8 workflow(s); self-hosted runners only for trusted events in ci.yml; runner instances isolated`.
- `node --test --experimental-test-coverage … scripts/__tests__/check-ci-runners.test.mjs` → 15 tests pass, `check-ci-runners.mjs` 100 % lines, branches, functions.
- `yarn verify`: first run stopped at `format:check` (`packages/app/scripts/__tests__/check-ci-runners.test.mjs is not formatted`); after `yarn format`, `yarn verify --from format:check` → `all 21 step(s) passed` (test:scripts 976 tests, 100 % coverage). The steps before `format:check` had passed on the same code before the formatting change.
- `yarn guard --base origin/main` → no blocking findings (warning: agent rule file `ci.yml` changed).
- Integration tests: none added or edited, and the change touches no app code, so no local `test:integration:vereino` run.

## Open problems / next steps (owner)

- Acceptance criteria that need a live run: after merge, with `CI_SELF_HOSTED=true`, check `runner_name` of every job of one PR run (command in `docs/ops/ci-runners.md`); a fork PR gets no self-hosted job.
- Repository variables are the owner's: set `CI_SELF_HOSTED=true` and, if 4 is not wanted, `CI_SELF_HOSTED_SHARDS`. Re-measure after a day with the #1039 method.
- Re-install the runners only while no job runs on cezar-ws (`install` restarts the slots).
