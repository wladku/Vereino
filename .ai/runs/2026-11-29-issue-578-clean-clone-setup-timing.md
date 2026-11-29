# Run: issue #578 — Linux clean-clone timing re-run after #914 (ENG-TEST-19)

- **Goal and trigger:** cezar task 3473e856 (om-auto-fix-issue) for #578, re-queued by the owner on 2026-11-29. PR #914 (#912) is merged, so repeat the Linux timing on current `main` through a completed superadmin sign-in and record it. The Windows 11 half stays with the owner.
- **Spec:** `.ai/specs/2026-10-21-engineering-standards-and-patterns.md`, ENG-AC-05 / ENG-TEST-19.
- **Branch:** `docs/issue-578-time-clean-clone-setup`. The PR uses `Refs #578`, not `Closes`.

## Steps

1. Claimed #578 (assignee, `in-progress`, 🤖 claim comment naming this run). The earlier claim (task 374c9a71) had been released.
2. Cloned `main` @ `2221065a` over SSH into a private directory under `$HOME/tmp` with `umask 022`, in 13 s. Ran `corepack enable` (installed into the run's own directory) and `yarn setup`, with an empty `COREPACK_HOME` and `YARN_CACHE_FOLDER`, the global cache off, and the ports moved through the process environment (PostgreSQL 55578, Redis 56578, app 3578). Every line was timestamped.
3. A first `yarn setup` attempt had no timestamps. It was stopped during the install, and its cache and `node_modules` were deleted before the timed attempt.
4. `yarn setup`: every step ran (58 s in total; the database step pulled both images, 21 s). Then `yarn dev` stopped at the inotify preflight, with `yarn setup` exiting 1. The dependencies step took 8 s because Yarn filled the empty cache from the user's global mirror. A cold `yarn install` again with `YARN_ENABLE_MIRROR=false` and a new cache took 46 s (fetch 39 s).
5. The host's limits cannot be raised by this agent, so `node scripts/dev-runtime.mjs` was started directly, as the earlier runs did. Warmup: `/login` 200 in 10.7 s, `POST /api/auth/login` 200, `/backend` skipped for the second factor, `Login flow warmed in 14.3s`.
6. Signed in through the browser (Playwright, Chromium) as the superadmin from the *initialize* box: the password led to `/login/second-factor`, `yarn dev:mail --to <superadmin e-mail>` printed the code, and the code led to `/backend` 13 s after opening `/login`. No page errors. The dashboard showed an *Access denied* toast and two failing widgets (403s, 401 from feature-check); filed as #938.
7. Cleanup: stopped the runtime by its process group, ran `docker compose down -v` on the run's own project (`vereino-cc578`) and deleted the clone and caches. Redacted logs and screenshots went to the cockpit artifacts.
8. Recorded the run in `docs/ops/clean-clone-setup.md` and fixed `CONTRIBUTING.md`.

## Decisions

- **Ports through the environment, not by editing `.env`.** `yarn setup` reads the process environment before `packages/app/.env`, and so does Docker Compose. The clone stayed exactly as cloned, and no environment on the host was touched.
- **Cold install re-timed separately** rather than restarting the whole run. The other steps do not depend on the cache.
- **Dev runtime started directly.** Raising inotify limits is a host setting (`sudo`), outside this run's scope. Since #815 `yarn dev` stops at that point instead of falling back.
- **Dashboard 403s filed (#938), not fixed here.** They are a product bug outside a docs run, and this is the second run that saw them.

## Files changed

- `docs/ops/clean-clone-setup.md`: new table row and section for 2026-11-29
- `CONTRIBUTING.md`: the low-limits paragraph no longer describes the webpack fallback that #815 removed
- `.ai/lessons/cold-yarn-timing-needs-the-mirror-off.md` (new)
- `.ai/specs/changelog/2026-10-21-engineering-standards-and-patterns/2026-11-29-issue-578-eng-test-19-linux-rerun.md` (new)
- `.ai/runs/2026-11-29-issue-578-clean-clone-setup-timing.md` (this file)

## Commands and results

- `git clone -q` over SSH from GitHub: `real 0m13.218s`.
- `yarn setup` summary: `done dependencies`, `done env … read them with: yarn dev:mail`, `done database started postgres and redis with docker compose`, `done generate`, `done migrate`, `done initialize`, then `❌ Linux file-watch limits are too low for Turbopack.` (`max_user_watches: 1003690 < 4194304`, `max_user_instances: 128 < 4096`, `max_queued_events: 16384 < 65536`), `EXIT 1`.
- Cold `yarn install`: `YN0013: │ 1997 packages were added to the project (+ 1.57 GiB).`, `Completed in 38s 619ms` (fetch), `Done with warnings in 45s 417ms`.
- Runtime: `📄 Warmed /login in 10.7s (200)`, `🔐 Warmed POST /api/auth/login in 3.6s (200)`, `🔑 Skipped authenticated /backend: the warmup account needs a second-factor code (read it with: yarn dev:mail)`, `🚪 Login flow warmed in 14.3s`.
- Browser: `1.0s login form ready`, `5.6s after password: /login/second-factor`, `6.2s yarn dev:mail printed a code: true`, `13.0s landed: /backend`, `page errors: []`.
- `git status` in the clone after `yarn dev`: clean.
- `yarn lessons:check`, `yarn spec-changelogs:check`: valid. `yarn verify`: see the PR.

## Open problems / next steps

- The Windows 11 re-run stays with the owner (#578 stays open).
- #938: dashboard widgets and toast for the superadmin on a fresh install.
