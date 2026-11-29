# Clean-clone setup timing (ENG-TEST-19)

How long a new contributor takes from a clean clone to a running app by following
[`CONTRIBUTING.md`](../../CONTRIBUTING.md) → *Local setup*, and which steps went wrong. This is ENG-TEST-19 of the
engineering standards spec ([`2026-10-21-engineering-standards-and-patterns.md`](../../.ai/specs/2026-10-21-engineering-standards-and-patterns.md),
ENG-AC-05; issue #578). The target is **at most 30 minutes** on Linux or WSL2 and on Windows 11.

| Platform | Date | Commit | Result | Time to a running app |
|---|---|---|---|---|
| Linux (cezar-ws, agent run) | 2026-11-26 | `main` @ `1e45a949` | **Failed as documented**, passes with the inotify step now in `CONTRIBUTING.md` | about 2.5 min (setup steps 97 s; see below) |
| Linux (cezar-ws, agent run) | 2026-11-28 | `fix/issue-912-clean-clone-sign-in-email` @ `927eec1a` | **Passes**: the superadmin signs in with the e-mailed code read by `yarn dev:mail` (#912) | setup steps 37 s with a warm Yarn cache (see below) |
| Linux (cezar-ws, agent run) | 2026-11-29 | `main` @ `2221065a` | **Passes** through a completed superadmin sign-in in the browser (e-mailed code read with `yarn dev:mail`); `yarn dev` stops at the inotify preflight on this host, as documented | about 2.5 min with an empty Yarn cache and Docker images pulled (see below) |
| Windows 11 | — | — | not run yet: needs a person on a Windows 11 machine (owner, #578). The Windows run of 2026-11-27 (#578) found #912 | — |

## Linux run, 2026-11-26

**Host.** cezar-ws: Linux 7.0 x86-64, 32 cores, 121 GB RAM, NVMe disk. Node.js 24.22.3 through fnm and Docker were
already installed (the guide lists them as requirements). Inotify limits at the distribution default
(`max_user_watches=1003690`, `max_user_instances=128`), and no password-less `sudo`.

**Method.** `git clone` from GitHub into an empty directory, then the two commands of *Local setup*: `corepack enable`
and `yarn setup`. Yarn and Corepack ran with **empty caches** (`YARN_ENABLE_GLOBAL_CACHE=false` with a new
`YARN_CACHE_FOLDER`, and a new `COREPACK_HOME`), so every package was downloaded. The Docker images
`pgvector/pgvector:pg17-trixie` (673 MB) and `redis:7-alpine` (58.5 MB) were **already pulled** on the host and
were not deleted (other environments on the host use them); on a fresh machine add their download. The compose project was
named after the clone directory, so its containers and volumes were the run's own; they were removed afterwards.
Every output line was timestamped.

### Run 1 — the guide as written (`main` @ `1e45a949`)

| Step | Duration | Result |
|---|---|---|
| `git clone` (GitHub, SSH) | 14 s | ok |
| `corepack enable` | < 1 s | ok (Yarn 4.17.1) |
| `yarn setup` → dependencies (`yarn install`, cold cache: fetch 1.6 GB 38 s, link 10 s) | 49 s | ok |
| → env (copy `.env.example`) | < 1 s | ok |
| → database (`docker compose up --wait postgres redis`) | 11 s | ok |
| → generate | 8 s | ok |
| → migrate | 3 s | ok |
| → initialize (prints the superadmin e-mail and password) | 11 s | ok |
| → `yarn dev` | 11 s | **FAIL** |
| **Total until the failure** | **108 s** | |

`yarn dev` could not raise the inotify limits, printed *"Linux inotify limits could not be raised; continuing with
Next.js Webpack"* and exited:
`TypeError: An error occurred while loading instrumentation hook: createRequire is not a function`
(`src/instrumentation.ts:20`).

### Run 2 — finding out how far webpack gets

A second clean clone (same commit, empty caches again) repeated the setup steps in 84 s (dependencies 48 s, database
11 s, generate 9 s, migrate 2 s, initialize 12 s). With the instrumentation hook patched in a throwaway commit, the
dev server started, but `GET /login` answered **500** (`node:crypto` reached a client bundle through
`payments/lib/bank-matching.ts`). With that patched too, the next 500 came from global CSS in
`react-big-calendar`, imported by the platform's `ScheduleCalendar`. The webpack fallback does not run this app;
the patches were dropped and the defect is #808.

On the same clone, Turbopack (`next dev --turbopack`, which `yarn dev` starts once the limits are high enough):

| Step | Duration | Result |
|---|---|---|
| dev server ready | 0.1 s | ok |
| first `GET /login` (compile) | 14 s | **200** |
| sign in as the superadmin from the *initialize* box, land on `/backend` (Playwright) | 19 s | ok, no page errors |

`yarn dev` itself adds about 10 s before the server starts (migrations check, generated artifacts), as measured in
both runs.

### Result

- **Time to a running app on Linux: about 2.5 minutes** (clone 14 s + setup steps 84–97 s + `yarn dev` start about
  10 s + first `/login` 14 s + sign-in 19 s), well inside 30 minutes. A slower link and disk add the 1.6 GB Yarn
  download and the 0.7 GB of Docker images. The time assumes raised inotify limits: raising them was not done on
  this run, because the agent may not change host settings. Turbopack was therefore started directly, without the
  `yarn dev` limit check.
- **Deviation, fixed in `CONTRIBUTING.md`:** the guide did not say that Linux and WSL2 need higher inotify limits.
  Without them `yarn dev` falls back to webpack and the app never runs. *Local setup* now asks to run
  `node packages/app/scripts/fix-wsl-inotify.mjs` before `yarn setup`, and says what to do after the webpack warning.
- **Also added to `CONTRIBUTING.md`:** where to sign in (`http://localhost:3000/login`, the superadmin from the
  *initialize* box), and that the ports 3000, 5432 and 6379 must be free.
- **Follow-up:** #808: the webpack fallback of `yarn dev` (three failures listed there).
- **Observed, not investigated:** right after the superadmin signs in, the dashboard shows an *Access denied* toast
  and the *Departure requests* widget says *Could not load the requests*. The banner *The club has no
  administrator yet* is expected (README → *Getting started*).

Logs, the screenshot after sign-in and the raw webpack output are in the run's cockpit artifacts (cezar task
374c9a71); the run log is [`.ai/runs/2026-11-26-issue-578-clean-clone-setup-timing.md`](../../.ai/runs/2026-11-26-issue-578-clean-clone-setup-timing.md).

## Linux re-run after the staff second factor, 2026-11-28 (#912)

**Why.** Since the staff second factor (#736, PR #831) the superadmin needs a code sent by e-mail. A fresh
`packages/app/.env` had no e-mail transport, so sign-in answered 503 (`second_factor_unavailable`) and the dev warmup
reported "Warmup failed". The Windows run of 2026-11-27 found it (#578). The fix turns on the local e-mail capture
(`OM_TEST_MODE=1`) in the `.env` that `yarn setup` creates, and adds `yarn dev:mail` to read the code.

**Method.** `git clone` of the fix branch into an empty private directory, then `yarn setup --no-dev`. The Yarn cache
was warm, so this run does not measure the download. PostgreSQL ran on port 55912 under its own compose project, and
the app on port 3912, so that no other environment on the host was touched. The host's inotify limits are still below
what `yarn dev` requires, and this run may not raise them, so the dev runtime (`packages/app/scripts/dev-runtime.mjs`,
which owns the warmup) was started directly, as in the run of 2026-11-26.

| Step | Duration | Result |
|---|---|---|
| `yarn setup` → dependencies (warm cache) | 10 s | ok |
| → env | < 1 s | ok, prints `local e-mails (sign-in codes) go to …/packages/app/.mercato/email-capture.jsonl, read them with: yarn dev:mail` |
| → database, generate, migrate, initialize | 25 s | ok (PostgreSQL started by hand, see below) |
| dev runtime: warmup of `/login` and the login POST | 17 s | ok: `🔑 Skipped authenticated /backend: the warmup account needs a second-factor code`, then `🚪 Login flow warmed` |
| sign in as the superadmin: password → `yarn dev:mail` code → verify → `GET /backend` | seconds | **200** |

- `.env` after the env step: `OM_TEST_MODE=1` and `OM_TEST_EMAIL_CAPTURE_PATH=<clone>/packages/app/.mercato/email-capture.jsonl`.
- `yarn dev:mail --to <superadmin e-mail>` printed the code e-mail and `Sign-in code: ……`. The login answered
  `secondFactor.method=email_code`, the verify call answered a full token, and `/backend` answered 200.
- Negative check: the same runtime with `OM_TEST_MODE=0` (an `.env` from before the fix) warmed `/login`, then stopped
  at once without retries: `⚠️ Warmup incomplete: login warmup failed: the sign-in code e-mail could not be sent: set
  OM_TEST_MODE=1 in packages/app/.env (local runs only), restart yarn dev and read the code with: yarn dev:mail`.
- **Not a product finding:** the clone sat in a private (`0700`) temp directory, so the Redis container could not read
  its bind-mounted `docker/redis/redis.conf` and the database step failed. PostgreSQL was then started alone with
  `docker compose up -d --wait postgres`, and `yarn setup` went on. A clone in an ordinary directory does not hit this.

The run log is [`.ai/runs/2026-11-28-issue-912-clean-clone-sign-in-email.md`](../../.ai/runs/2026-11-28-issue-912-clean-clone-sign-in-email.md).

## Linux re-run on `main` after #914, 2026-11-29

**Why.** PR #914 (#912) merged on 2026-11-28; the owner asked for the Linux timing to be repeated on current `main`
through a completed superadmin sign-in (#578, comment of 2026-11-29). The run of 2026-11-28 had used the fix branch
and a warm Yarn cache.

**Host.** cezar-ws as on 2026-11-26: Node.js 24.22.3, Docker, inotify limits at the distribution default
(`max_user_watches=1003690`, `max_user_instances=128`, `max_queued_events=16384`), no password-less `sudo`.

**Method.** `git clone` (GitHub, SSH) into an empty directory with `umask 022` (an ordinary contributor's file modes;
see the Redis note of 2026-11-28), then `corepack enable` and `yarn setup` exactly as *Local setup* says. Corepack and
Yarn had new, empty `COREPACK_HOME` and `YARN_CACHE_FOLDER` with the global cache off. Other environments run on this
host, so the ports were moved through the process environment, which `yarn setup` and Docker Compose prefer over the
`.env` file: `POSTGRES_PORT=55578`, `REDIS_PORT=56578`, `DATABASE_URL` on 55578, `PORT=3578`. No file of the clone was
edited. Every output line was timestamped.

| Step | Duration | Result |
|---|---|---|
| `git clone` (SSH, 58 MB `.git`) | 13 s | ok |
| `corepack enable` | < 1 s | ok (Yarn 4.17.1) |
| `yarn setup` → dependencies | 8 s | ok, but served from the user's Yarn mirror (fetch 1 s); re-timed cold below |
| → env | < 1 s | ok, prints the capture path and `yarn dev:mail` |
| → database (pulls `pgvector/pgvector:pg17-trixie` and `redis:7-alpine` by digest, 21 s, then waits for health, 10 s) | 32 s | ok |
| → generate | 6 s | ok |
| → migrate | 2 s | ok |
| → initialize (prints the *Users created* box) | 10 s | ok |
| → `yarn dev` | < 1 s | **stops as documented**: `❌ Linux file-watch limits are too low for Turbopack`, the three values and the `sudo sysctl` commands; `yarn setup` exits 1 |
| **`yarn setup` in total** | **58 s** | |
| cold `yarn install` again (mirror off, new empty cache: fetch 1.57 GiB 39 s, link 7 s) | 46 s | ok |

The limits could not be raised (a host setting this agent may not change), so the dev runtime was started directly
(`node scripts/dev-runtime.mjs` in `packages/app`, which `yarn dev` starts after the preflight), as in the earlier
runs:

| Step | Duration | Result |
|---|---|---|
| app artifacts, Next.js 16.4.6 (Turbopack) ready | 8 s | ok |
| warmup: `/login` | 10.7 s | **200** |
| warmup: `POST /api/auth/login` | 3.6 s | 200, then `🔑 Skipped authenticated /backend: the warmup account needs a second-factor code (read it with: yarn dev:mail)` and `🚪 Login flow warmed in 14.3s` |
| browser sign-in (Playwright, Chromium): `/login` form → password → `/login/second-factor` | 5.6 s | ok |
| `yarn dev:mail --to <superadmin e-mail>` | < 1 s | printed `Sign-in code: ……` |
| code typed → `/backend` | 7 s | **landed on `/backend`, no page errors** |

### Result

- **Time to a signed-in superadmin on Linux: about 2.5 minutes** with an empty Yarn cache and the Docker images
  pulled (clone 13 s + setup 58 s with the dependencies step at its cold 46 s instead of 8 s, so 96 s + runtime and
  warmup 21 s + sign-in 13 s), well inside 30 minutes. It assumes raised inotify limits; raising them takes one
  `sudo` command and is not timed.
- **The sign-in now works from a clean clone** (#912 fixed): the `.env` from `yarn setup` captures the code e-mail
  and `yarn dev:mail` prints the code.
- **Deviation, fixed in `CONTRIBUTING.md`:** the guide said that with low limits `yarn dev` "warns continuing with
  Next.js Webpack". Since #808 (PR #815) there is no webpack fallback: `yarn dev`, and so the end of `yarn setup`, stops
  with the limits message. The paragraph now says so.
- **Seen, not part of setup:** the dashboard after sign-in shows an *Access denied* toast; *Departure requests* says
  *Could not load the requests*, and *Bank statements and cash* fails the same way. The browser recorded `403` from
  `/api/people/departure-requests`, `/api/payments/dashboard` and `/api/facilities/rentals/requests`, plus `401` from
  `/api/auth/feature-check` and `404` from `/api/people/me` (the superadmin is linked to no person, as its banner says).
  The 2026-11-26 run saw the same toast; it is filed as #938.
- On Linux the first `yarn dev` left the clone clean (`git status` empty); the `tsconfig.json` rewrite seen on Windows
  did not happen here.

The redacted logs and the two screenshots are in the run's cockpit artifacts (cezar task 3473e856); the run log is
[`.ai/runs/2026-11-29-issue-578-clean-clone-setup-timing.md`](../../.ai/runs/2026-11-29-issue-578-clean-clone-setup-timing.md).
