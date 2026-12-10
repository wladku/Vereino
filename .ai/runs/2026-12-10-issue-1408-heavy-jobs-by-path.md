# Run: heavy CI jobs on PRs only when their files change (#1408)

- **Trigger:** cezar run `b955e48a-d51c-4ea4-a2e0-ec69ed6c0ef6` (`vereino-issue`, `om-auto-fix-issue 1408`), 2026-12-10.
- **Issue:** #1408 (owner, `enhancement`, `priority-high`, `risk-medium`); owner decision of 2026-12-10 on #1405 / PR #1407, option 3.
- **Branch:** `ci/issue-1408-heavy-jobs-by-path`.
- **Spec:** none (CI change; `direct` route). No new dependency, no migration, no contract change.

## Goal

`image-smoke`, `vps-smoke`, `enterprise-overlay` and `perf` (none of them required) run on every PR. Run them on every
push to `main` and `merge-train/**`, and on a PR only when it changes the files the job covers.

## Steps and decisions

1. Duplicate guard: no other queued/running run for 1408. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. PR #1407 (which adds `scripts/ci-scope.mjs` and rewrites the `classify` step of `changes`) is still open, so its path
   filters cannot be reused. Added a separate classifier `scripts/ci-heavy-jobs.mjs` and a separate step `heavy` in
   the `changes` job, so the two PRs touch different lines of `ci.yml` (only the `outputs:` block is adjacent) and
   whichever merges second rebases trivially. It reuses `changedPaths` and `isDocsPath` of `scripts/ci-changes.mjs`.
3. Path sets (`HEAVY_JOBS`), read from what each job runs:
   - all four: `ci.yml`, both classifiers, the dependency manifests (`package.json`, `yarn.lock`, `.yarnrc.yml`,
     `.yarn/`, `.nvmrc`, `packages/*/package.json`);
   - both smoke jobs: the runner image (`Dockerfile`, `.dockerignore`, framework link and overlay scripts,
     `next.config.ts`, `src/instrumentation.ts`, `src/bootstrap*.ts`, the container start, `/api/healthz`, every
     module's `migrations/`);
   - `image-smoke`: `scripts/image-smoke.sh`, `scripts/smoke.mjs`, the Railway scripts, `railway.toml`;
   - `vps-smoke`: `scripts/vps-smoke.sh`, the `vereino-*` start scripts, `deploy/vps/`, `docker/vault/`,
     `docker/backup/`, the TLS gate (`tls-ask`);
   - `enterprise-overlay`: the overlay script, its fixture, the `ENT-TEST-*` specs, the licence and forbidden-package
     checks, the module checks it runs on the overlay, `modules.ts`, `next.config.ts`, `globals.css` and app files
     named `*enterprise*`;
   - `perf` (Lighthouse on `/login`): `src/app/`, `src/components/`, top-level `src/*` files, `public/`,
     `next.config.ts`, `postcss.config.mjs`, `vereino-ephemeral.mjs`, `packages/ui/src/`.
   Documentation paths never count; an empty diff runs all four (fail open). Any event but `pull_request` runs all four.
4. The jobs' `if:` is now `code == 'true' && <job> == 'true'`, so a skipped job shows as skipped. Required checks
   (`gate`, `integration`, `browser-smoke`) are untouched.
5. Documented the rule in `SDLC.md` ("Validation gate", after the docs-only paragraph) and in the `ci.yml` header.

## Files changed

- `scripts/ci-heavy-jobs.mjs` (new), `packages/app/scripts/__tests__/ci-heavy-jobs.test.mjs` (new)
- `.github/workflows/ci.yml`, `SDLC.md`, this log

## Commands and results

- `node --test --experimental-test-coverage … ci-heavy-jobs.test.mjs`: 16 tests pass, 100 % lines/branches/functions.
- `actionlint` 1.7.12 (the pinned, checksum-verified release of `ops-lint`) on `ci.yml`: no findings.
- `yarn verify`: all 27 steps passed (`test:scripts` with the new suite at 100 %, `build` 68 s).
- `yarn guard`: no blocking findings (1 warning: `ci.yml` is an agent rule file; reviewed).

## Open problems / next steps

- Two days after merge, record before/after heavy jobs per PR run on #1044 (acceptance item 3; for the owner or a
  follow-up run, it needs the merged workflow's history).
- If #1407 merges first, rebase: keep both the `classify` and `heavy` steps and both sets of `outputs`.
