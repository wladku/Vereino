# Run: owner decision on PR #1407 (scoped CI, heavy jobs on push)

- **Trigger**: cezar `vereino-pr` run `e3d67e74-1148-4f17-b962-2eb577e0e8fd` (`om-auto-fix-pr 1407`), after the owner's comment "Owner decision (2026-12-10)" on PR #1407 (comment 7582656119; it supersedes the earlier one of the same day, 7582627646, which kept the transitive rule).
- **Issue**: #1405 · **PR**: #1407 · **Branch**: `ci/issue-1405-scoped-integration-tests` (worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:ci/issue-1405-scoped-integration-tests`; no force-push).
- **Spec**: none (CI change; `direct` route). First run's log: `.ai/runs/2026-12-10-issue-1405-scoped-ci-integration.md`.

## Goal

Apply the owner decision in this PR: (1) `DEPENDENTS_DEPTH = 0`, with SDLC.md, unit tests and the projection updated; (2) `image-smoke`, `vps-smoke`, `enterprise-overlay` and `perf` run on every `push` only, and on a `pull_request` only when the PR changes their own paths, derived from the code. The safety property (every push runs the full suite and all four jobs) stays unit-tested.

## Steps

1. Duplicate guard: only this run for #1405/#1407. Claimed the PR (assignee, `in-progress`, 🤖 comment). Merged `origin/main` into the branch (clean).
2. `scripts/ci-scope.mjs`: `DEPENDENTS_DEPTH = 0`; new `HEAVY_JOBS`, `jobBlock`, `codeOf`, `wideDir`, `namedPaths`, `heavyJobPaths`, `heavyJobsFor`; `readRepo` adds `heavyJobPaths` read from `.github/workflows/ci.yml`; `planScope` returns `heavy`; `main` logs it and writes `heavy=<JSON>`.
3. `ci.yml`: `changes` outputs `heavy`; each heavy job runs `if: contains(fromJSON(needs.changes.outputs.heavy), '<job>')`. Header comment updated.
4. SDLC.md "Validation gate": the scoped rule now says changed modules only; new paragraph "The heavy jobs run on push".
5. Unit tests: fixture workflow with the four jobs; depth-0 defaults; push/`merge_group`/`ci-full`/batch-size-1 run every heavy job; docs-only runs none; scoped PR runs only the job whose paths it changes; the derived paths of each fixture job; the real `ci.yml` wiring and the real derived paths (no `packages/app/src/` path in any job's own files).
6. Projection recomputed over the PRs merged 2026-12-07..10.

## Decisions

- **Own paths come from the code**: `namedPaths` reads the job's block in `ci.yml` and every script, Dockerfile, `bin/` file and spec it names, transitively (relative imports included); `docker build … <ctx>` adds `<ctx>/Dockerfile` and `.dockerignore`; `--filter <ID>` adds the spec. Left out: comments (the first pass pulled in `docs/` and `.ai/specs` from comments), documentation, absolute (container) paths, bare words without a dot (a bare `Dockerfile` in `vereino-ephemeral-vault.mjs` would have tied `perf` to the runner image), and directories that would name the whole app (`wideDir`: any directory without `/`, anything under `packages/` except `.ai/qa/fixtures/`, `.ai/`, `docs/`, `node_modules`). `.github/workflows/ci.yml` counts for every heavy job (their definitions live there).
- **When all four run on a PR**: `ci-full` and `MERGE_TRAIN_BATCH_SIZE` below 2 (the one-PR train merges on the PR's own checks; no batch would run them first), and an empty diff. A full integration suite for a shared path does not by itself run the heavy jobs: only their own paths do.
- Derived own paths on 2026-12-10: `image-smoke` — `scripts/image-smoke.sh`, `scripts/smoke.mjs`, `scripts/railway-*.sh`, `Dockerfile`, `.dockerignore`, the files the Dockerfile copies by name (`package.json`, `yarn.lock`, `.yarnrc.yml`, the workspaces' `package.json`, `docker/scripts/*`, `packages/app/{next.config.ts,tsconfig.json,postcss.config.mjs,components.json}`, …), `deploy/vps/`, `.nvmrc`, `ci.yml`; `vps-smoke` — the same plus `scripts/vps-smoke.sh`, `deploy/vps/`, `docker/vault/`, `docker/backup/`, the backup scripts; `enterprise-overlay` — `scripts/enterprise-overlay.mjs`, `packages/app/.ai/qa/fixtures/enterprise-overlay/`, `ENT-TEST-03`, `yarn.lock`, `.nvmrc`, `ci.yml`; `perf` — `packages/app/scripts/vereino-ephemeral.mjs` and its imports, `docker/vault/Dockerfile`, `yarn.lock`, `.nvmrc`, `ci.yml`.

## Projection (67 PRs merged 2026-12-07..10: 5 docs-only, 62 code)

| rule | scoped code PRs | avg shards per code PR (today 9) |
|---|---|---|
| transitive dependents | 5 | 8.4 |
| one step (`1`) | 12 | 8.1 |
| **changed modules only (`0`, shipped)** | **20** | **6.8** |

Heavy jobs on code PRs: today 4 per code PR; with this rule 0.94 (21 of 62 code PRs run at least one: `image-smoke` 16, `vps-smoke` 17, `enterprise-overlay` 10, `perf` 15).

## Files changed

`scripts/ci-scope.mjs`, `packages/app/scripts/__tests__/ci-scope.test.mjs`, `.github/workflows/ci.yml`, `SDLC.md`, `.ai/lessons/module-dependents-closure-is-the-whole-app.md`, this log.

## Commands and results

- `node --test --experimental-test-coverage --test-coverage-include=../../scripts/ci-scope.mjs scripts/__tests__/ci-scope.test.mjs` (in `packages/app`): 39 pass, 0 fail; `ci-scope.mjs` 100 % lines, branches, functions.
- `yarn verify`: see the PR result comment.

## Open problems / next steps

- After merge: measure 2 days of PR minutes, heavy jobs per PR and batch queue wait; post on #1044.
