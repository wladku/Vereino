# Self-hosted CI runners on the factory server

The heavy CI jobs can run on the factory server (cezar-ws) instead of GitHub's 2-core hosted runners (#834). GitHub Free runs at most 20 jobs at once and one CI run is 13 jobs, so jobs waited a median 11.6 min for a runner and a CI run took a median 82 min (measured 2026-11-26). The factory server has 32 cores and runs at a load of about 1.4.

The switch is off until the owner turns it on, and it can be turned off at any time without a workflow change.

## What runs where

| Event | `integration (shard N/16)` with N ≤ `CI_SELF_HOSTED_SHARDS` (default 4) | Every other job: the other shards, `gate`, `browser-smoke`, `image-smoke`, `perf`, … |
|---|---|---|
| `push` to `main`, with `CI_SELF_HOSTED=true` | self-hosted, label `vereino-ci` | `ubuntu-latest` |
| `push` to `merge-train/**` (a merge-train batch, #2008) | `ubuntu-latest` | `ubuntu-latest` |
| `pull_request` whose head branch is in `wladku/Vereino`, with `CI_SELF_HOSTED=true` | self-hosted, label `vereino-ci` | `ubuntu-latest` |
| `pull_request` from a fork | `ubuntu-latest` | `ubuntu-latest` |
| any other event (`pull_request_target`, `workflow_run`, `schedule`, …) and every other workflow | `ubuntu-latest` | `ubuntu-latest` |
| `CI_SELF_HOSTED` unset or anything but `true` | `ubuntu-latest` | `ubuntu-latest` |

The deploy workflow (`.github/workflows/deploy.yml`, VPS spec phase 3, #955) runs on `ubuntu-latest` only: its jobs
reach the hosts through Tailscale with an ephemeral auth key ([`vps.md`](vps.md)), so no runner needs to sit on the
tailnet or on an address list, and the factory server never holds a host's deploy key.

Only the `integration-shard` job of `.github/workflows/ci.yml` may leave `ubuntu-latest`. Its `runs-on` expression is an allow-list of trusted events, narrowed to the first shards of the matrix:

```yaml
runs-on: ${{ vars.CI_SELF_HOSTED == 'true' && (github.event_name == 'push' || (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository)) && !startsWith(github.ref, 'refs/heads/merge-train/') && !startsWith(github.head_ref, 'renovate/') && !startsWith(github.head_ref, 'dependabot/') && !contains(fromJSON('["renovate[bot]","dependabot[bot]"]'), github.actor) && !contains(fromJSON('["renovate[bot]","dependabot[bot]"]'), github.triggering_actor) && matrix.shard <= fromJSON(vars.CI_SELF_HOSTED_SHARDS || '4') && fromJSON('["self-hosted","vereino-ci"]') || 'ubuntu-latest' }}
```

`yarn ci-runners:check` (a step of `yarn verify`, `scripts/check-ci-runners.mjs`) fails when any workflow uses another runner value, when another workflow than `ci.yml` or another job than `integration-shard` uses the expression, when `integration-shard` does not, when any other line names `self-hosted` or `vereino-ci`, or when `scripts/ci-runner-setup.sh` loses one of the lines that keep runner instances apart (see "Another repository on the same machine"). Required check names do not change, so the `main` ruleset and the merge train keep working.

### Every run uses both pools (#1385)

Until #1385, `CI_SELF_HOSTED` moved all 13 heavy jobs of a run (`gate`, 9 shards, `browser-smoke`, `image-smoke`, `perf`) to one pool. Neither pool is big enough on its own. Measured on 2026-12-09 with `CI_SELF_HOSTED=true` (16:55Z–19:43Z), each job ran as fast as or faster than on GitHub (shards 26–34 min against 31–40), but 8 slots for 13 heavy jobs per run queued 133 jobs at 19:42Z (average wait 57 min, maximum 103) while GitHub used only 14 of its 20 concurrent jobs; the server stayed at a load of about 32 on 32 cores. With every job on GitHub, the 20-job limit queued 182 jobs on 2026-12-08 (#1335).

So every run now splits its work:

- **On cezar-ws:** shards 1 to `CI_SELF_HOSTED_SHARDS` (default **4**). Two runs at a time fit in the 8 slots.
- **On GitHub:** the remaining shards, `gate`, `browser-smoke`, `image-smoke`, `perf` and the light jobs: about 16 heavy jobs per run with the default since the sixteenth shard (#2194; 15 with `CI_SELF_HOSTED_SHARDS=5`, against 11 on twelve shards), and a merge-train batch runs all 16 shards there, so two runs at a time pass the 20-job limit and the last jobs of the second run queue behind the first; raising `CI_SELF_HOSTED_SHARDS` moves shards back to the server.

### Merge-train batches stay on GitHub (#2008)

Every shard of a `merge-train/**` push runs on `ubuntu-latest` (`!startsWith(github.ref, 'refs/heads/merge-train/')` in the expression). On 2026-12-25 batch run 51764509281 waited more than three hours: its shard 4/12 got a server slot only at 13:03, three hours after the job was queued at 09:58, and only after eleven PR runs were cancelled by hand. Neither pool gives a job a place in a queue. Over the week 2026-12-18 to 12-25 (466 CI runs, 9,111 jobs), 63 % of the GitHub-hosted jobs that queued and 42 % of the server jobs that queued were overtaken by a job queued later.

The same week, measured (minutes from a job's queue time to its start; median / p90 / max):

| Run | GitHub-hosted shards | Server shards |
|---|---|---|
| merge-train | 18.4 / 52.8 / 164 | 0.0 / 13.7 / 105 |
| `main` | 45.9 / 125 / 329 | 0.0 / 26.8 / 94 |
| PR | 25.7 / 83.7 / 309 | 0.0 / 33.9 / 139 |

GitHub's pool ran 148k job-minutes (`main` 51k, PR 64k, train 33k): on average 14 of its 20 jobs, and at least 19 jobs at once for about 95 of the 141 busy hours. The server ran 27k job-minutes, about 54 % of its 8 slots. A shard takes a median 42 minutes on GitHub and 31 on the server.

A replay of that week puts every job back into its pool at its real queue time, with its real run time (× 0.73 on the server), 20 GitHub and 8 server slots, and a random pick from the queue. For today's rule it gives what happened: 11.8 % of batches had a shard wait over 60 minutes, against 11.4 % measured. Each cell below is the wait of a run's slowest shard, as median / p90 / share over 60 minutes:

| Server shards per run (batch, PR, `main`) | Batch | PR | `main` |
|---|---|---|---|
| 4, 4, 4 (before #2008) | 6.5 / 67 / 11.8 % | 21 / 130 / 29 % | 24 / 88 / 25 % |
| 0, 4, 4 (batch moved only) | 14.8 / 86 / 21.5 % | 24 / 123 / 32 % | 35 / 96 / 31 % |
| **0, 5, 5** | 12.6 / 70 / 13.0 % | 32 / 164 / 33 % | 36 / 97 / 31 % |
| 0, 6, 6 | 9.4 / 56 / 6.1 % | 57 / 235 / 48 % | 64 / 155 / 53 % |

Moving the batch alone adds four shards per batch to a GitHub pool that is already full, so PR and `main` runs must give GitHub room back through the server. With **`CI_SELF_HOSTED_SHARDS=5`** batches wait about as long as before, but none waits hours behind PR shards on the server, and PR runs wait a little longer. With 6, batches wait less but PR and `main` waits about double. With 7 or more the server saturates. Starting fewer shards per PR run at once (`max-parallel` 6–8) did not shorten the batch's waits in the replay, because `main` and the PR jobs other than shards still fill GitHub's pool. Re-measure a week after any change. The variable applies to PR runs and to pushes to `main` only.

**Tuning.** *Settings → Secrets and variables → Actions → Variables*: set the repository variable `CI_SELF_HOSTED_SHARDS` to a whole number from `0` to `16` (`0` sends no shard to the server, `16` all of them). Unset, it means 4. The next run uses the new value; no code change. A value that is not a number makes every run fail to start with an expression error, so change it with care. `CI_SELF_HOSTED` stays the main switch: while it is not `true`, the shard variable is ignored and every job runs on `ubuntu-latest`.

**Re-measure before you change it.** After a day, repeat the #1039 measurement over the PR runs (per job `started_at − created_at` for the wait and `completed_at − started_at` for the run time, split by `runner_name`): raise the value when GitHub jobs wait and cezar-ws slots sit idle, lower it when `vereino-ci` jobs wait (`scripts/ci-runner-wait.mjs` alerts on those).

**Check a run.** With `CI_SELF_HOSTED=true` and the default, the jobs `integration (shard 1/16)` to `(shard 4/16)` of a PR run name a runner `<host>-<slot>-…` and every other job a `GitHub Actions N` runner:

```bash
gh api "repos/wladku/Vereino/actions/runs/<run id>/jobs?per_page=100" --jq '.jobs[] | [.name, .runner_name] | @tsv'
```

`gate`, `browser-smoke`, `image-smoke` and `perf` keep the self-hosted adjustments below (free ports, no `sudo`, Playwright's Chromium for Lighthouse), so moving one of them back to the server needs only its `runs-on` and `SELF_HOSTED_JOBS` in `scripts/check-ci-runners.mjs`.

Why fork PRs never reach the server: the repository is public (owner, 2026-11-26, #823), and a fork PR runs code nobody with write access has read. Only people with write access push to this repository, so a push or a same-repository PR runs code a maintainer or a maintainer's agent wrote.

**The `runs-on` expression is routing, not a security boundary.** A `pull_request` run uses the workflow file of the PR's own merge commit, so a fork PR that edits `ci.yml` picks its runner itself, and `yarn ci-runners:check` runs inside that same PR. Three things outside the PR keep fork code off the server:

1. **Repository setting:** *Settings → Actions → General → Fork pull request workflows from outside collaborators* = **Require approval for all external contributors** (`docs/ops/github-settings.md`). No fork run starts before a maintainer has read it.
2. **The runner refuses it:** every slot runs the root-owned job-started hook `/usr/local/libexec/vereino-ci/job-started.sh` (`ACTIONS_RUNNER_HOOK_JOB_STARTED`, set in the systemd unit and in the slot's `.env`; the runner runs a hook only from a path ending in `.sh`, `.ps1` or `.js`, #1336). It fails the job before its first step unless `GITHUB_REPOSITORY` is `wladku/Vereino` and the event is a `push`, or a `pull_request` whose `head.repo.full_name` in the event payload is `wladku/Vereino`. A PR cannot change the hook: it is not in any checkout and the runner user cannot write it.
3. **Nothing survives a job:** before every job, `reset-slot` (as root) rebuilds the slot directory from the root-owned runner release, gives it a fresh copy of the root-owned Node and an empty `HOME`, so a job cannot plant a tool, a cache or a runner file that a later trusted job (a push to `main`) would use. Docker images are the exception: they stay in the shared rootless Docker daemon, so the jobs pin the images they depend on by digest, and the Docker state of a dependency-bot job is removed when it ends (see *Bot branches* below).

What the jobs do differently on a self-hosted runner, so they work when several jobs share one host:

- `browser-smoke` and `perf` start the ephemeral app on a free port (`findFreePort` of `packages/app/scripts/vereino-ephemeral.mjs`) instead of 5001; the integration shards already did.
- No job uses `sudo`: Playwright installs Chromium without `--with-deps` (the setup installs the system libraries), and `perf` points Lighthouse at Playwright's Chromium (`CHROME_PATH`), because the server has no Google Chrome.
- Testcontainers, `image-smoke` and `docker build` use the runner user's rootless Docker (`DOCKER_HOST` in the runner's `.env`), never the system Docker socket.

## How the runners are isolated

`scripts/ci-runner-setup.sh` builds everything below; it is idempotent.

- **Dedicated user.** `vereino-ci` is a system user with no login shell, no sudo and no supplementary group (the script refuses to continue if it has one, the `docker` group above all). Its home is `0750`, and the runners' work directories (checkouts, Yarn cache, build output) live in it, so no other user, another runner instance's included, can read them.
- **Hidden homes.** Each runner slot runs with `ProtectHome=tmpfs` and its own home bound back in, `PrivateTmp=yes` and `ProtectSystem=full`: a job sees no other home (the owner's, `~/.cezar`, the Claude login, `~/vereino-alerts`, the sandboxes of the owner, Ola and Kacper). `ProtectHome=tmpfs` also covers `/run/user` (and `/root`) with an empty file system, and the rootless Docker socket lives in the runner user's runtime directory `/run/user/<uid>/docker.sock` (`DOCKER_HOST`, `XDG_RUNTIME_DIR`). So the unit binds back `/run/user/<uid>` of the runner user (`BindPaths=/run/user/<uid>`, next to the home) and nothing else under `/run/user`: the other users' runtime directories (their D-Bus, agent and Docker sockets) stay hidden (#1336). `ci-runners:check` in `yarn verify` fails when the script loses that bind or binds `/run/user` as a whole; `install` and `status` warn when the installed unit lacks it, and `status` looks into every running slot for the socket. Rootless Docker runs outside those namespaces, so a job could mount into a container anything the `vereino-ci` user may read: every other home must be closed to "others" (`chmod o-rwx`). `install` and `status` audit this and print a warning for each open home: every home of a uid of 1000 or more, and every home under `/home` of a system user, which covers the other runner instances.
- **Rootless Docker.** The runner user's own Docker daemon (`dockerd-rootless-setuptool.sh`, package `docker-ce-rootless-extras`), with its own range of 65536 subordinate user and group IDs (the first free block at or above 1000000 in `/etc/subuid` and `/etc/subgid`; `install` and `status` warn when it overlaps another user's). Containers run in that user's user namespace and cannot reach the system Docker daemon, the sandbox containers (`vereino-sandbox-db`, `vereino-ola-db`, `vereino-kacper-db`) or their volumes. On Ubuntu, which denies unprivileged user namespaces to unconfined programs, the script adds two AppArmor profiles that allow them for `rootlesskit` and for the Chromium builds under the runner's home, and for nothing else. The `rootlesskit` profile is left out when another profile already attaches to `/usr/bin/rootlesskit` (recent Ubuntu releases ship one, and two profiles for one binary conflict).
- **Fresh slot per job.** `ExecStartPre=+reset-slot %i` deletes the slot directory and rebuilds it from `/opt/vereino-ci/actions-runner` and `/opt/vereino-ci/node` (both root-owned), with `HOME` set to an empty `runners/<slot>/home`; `run-slot` starts the runner with the slot's `.node/bin` first on `PATH` (the runner's `run.sh` never reads the slot's `.path` file, only its `svc.sh` service wrapper does, #1336). Earlier versions kept one Node copy under the runner user's home, first on every job's `PATH`, which a job could rewrite for every later job; `install` removes it. The one thing the empty `HOME` gets is a copy of `/opt/vereino-ci/corepack` (root-owned), the corepack cache with the repository's pinned `packageManager` (Yarn), as `~/.cache/node/corepack`: `corepack enable` and setup-node's `yarn --version` find the release there and never download it (#1336, below). The cost: Yarn, Playwright and npm caches are downloaded again by every job (a shared read-only cache maintained by root is a possible later improvement). Docker images stay in the user's rootless Docker between jobs (pruned after two days), so pin container images by digest where a job depends on them: the integration database and Testcontainers' Ryuk are pinned in `packages/app/scripts/vereino-ephemeral.mjs` (`DEFAULT_POSTGRES_IMAGE`, `DEFAULT_RYUK_IMAGE`), the Vault image by its Dockerfile, and the deployed images' bases by `dockerfiles:check` (#1238). Renovate does not read the `.mjs` file: move the PostgreSQL digest together with `deploy/vps/compose.yml`.
- **Bot branches (#1238).** A pull request from a dependency-bot branch (`renovate/*`, `dependabot/*`, or a run whose actor or re-running actor is `renovate[bot]` or `dependabot[bot]`) runs third-party code published days before. The root-owned job-completed hook `/usr/local/libexec/vereino-ci/job-completed.sh` (`ACTIONS_RUNNER_HOOK_JOB_COMPLETED`, set like the job-started hook) runs at the end of every job and, for such a job only, removes from the shared Docker daemon the containers the job left, then every unused image and tag, volume and network and the whole build cache. The other slots run jobs in the same daemon at the same time, so a container goes only when this job owns it or no job still running can (#1593; before, the hook removed every container created since the job's start, which dropped the test databases of every integration shard running next to it, of its own run and of others). The slot's unit sets `CI_RUNNER_SLOT=<slot>` (also in the slot's `.env`), and the integration harness labels its PostgreSQL and Vault containers `ci-runner.slot=<slot>` (`ciSlotLabels` in `packages/app/scripts/vereino-container-start.mjs`). The hook removes every container labelled with its own slot; it keeps a container labelled with another slot, or with none, while an other `Runner.Worker` of the runner user still runs that could have created it (started before it, on the slot its label names, or with an unknown slot; the slot comes from the worker's path `runners/<slot>/bin/Runner.Worker`); it removes every other container created since its own `Runner.Worker` started (every container when it cannot find that process), and every container whose slot label names no job still running (left by an ended job). It prints how many it removed and how many it kept. Residual: a bot job that labels a container with the slot of a job still running keeps it until a later bot job's hook finds that slot's job ended, and a container another running job could own is not removed. A new container a CI job starts carries the label too (`ciSlotLabels`). A planted image, tag, cache layer or left-over container therefore does not reach a later job, such as a push to `main` whose result is a required check. The hook takes `PATH` and `DOCKER_HOST` from the setup script (`HOOK_PATH`), not from the job, and the branch and actor from the runner's `GITHUB_*` variables, which a job step cannot change. A failed clean-up step fails the job with a warning that names it. Other jobs keep their images, so their pulls stay cached.
  - *Bot branches stay off the server (2026-12-14).* The CI expression keeps every run of a `renovate/*` or `dependabot/*` branch, or of the actor or re-running actor `renovate[bot]` / `dependabot[bot]`, on `ubuntu-latest` (`scripts/check-ci-runners.mjs` enforces it). The hook removed every container created since the bot job started from the one rootless daemon all slots share, so it also killed the containers of other jobs that started later: on 2026-12-13/14 a Renovate shard ending at 23:58 and 01:43 UTC took the PostgreSQL and app containers of PR #1578's shards with it (`ECONNREFUSED`, `no such container`). The hook stays as the second line of defence for a bot run that reaches the server anyway.
  - *What it still does not cover.* A Docker daemon per slot would also isolate trusted jobs from each other; it is not in place.
- **Job-started hook.** `/usr/local/libexec/vereino-ci/job-started.sh` (root-owned) refuses every job that is not a push to this repository or a pull request from it (see above).
- **Ephemeral runners.** Each slot asks GitHub for a just-in-time (JIT) runner configuration when it starts, runs exactly one job and exits; systemd starts it again with a new registration. Nothing of a job's runner registration survives the job. The token that asks for JIT configurations is readable by root only (`ExecStartPre=+` runs as root); the runner user gets only the single-use configuration of its own slot.
- **Repository only.** `wladku` is a personal account, and runner groups exist only for organizations: a runner registered on the repository is usable by this repository only, which is what a runner group limited to `wladku/Vereino` would give. If the repository moves to an organization, create a runner group limited to `wladku/Vereino`, put its id into `runner_group_id` of `jit-config` and rerun `install`.
- **Ports.** Jobs use 5001–5999 for the ephemeral app and random ports for containers (started again when the host already uses one, see *Shared rootless Docker* below); the sandboxes use 4200–4202, 5442, 6441 and 6442.

## Capacity

- **Applies only after #1049.** Keep `CI_SELF_HOSTED` unset and register no slot until #1049 is closed (owner, 2026-12-02, on #1039). On 2026-12-02 the runners were not installed (no `vereino-ci` user, no registered runner), so every PR CI job still ran on `ubuntu-latest`.
- **Since #1385** a run sends only its first `CI_SELF_HOSTED_SHARDS` shards (default 4) to the server, so the slot arithmetic below, written for 13 heavy jobs per run on the server, describes the state before the split; with the 8 slots of 2026-12-09, two runs fit at once.
- **12 slots** (`SLOTS=12`, #1039; 6 under #834). One full PR run has 13 heavy jobs: `gate`, 9 integration shards, `browser-smoke`, `image-smoke` and `perf`. 12 slots run the 9 shards and 3 short jobs at once; the fourth short job takes the first slot that frees, after about 5 minutes. A second PR run started at the same time waits for one shard length (about 15 minutes). With 6 slots, every full run would wait for a second round of shards, so a lone run would take about 30 minutes and could not meet MT-AC-01 as it stood then (30 minutes; the target is 60 minutes since 2026-12-17, see *Evidence*).
- **Why 12, measured 2026-12-02** (`.ai/runs/2026-12-02-issue-1039-ci-runner-capacity.md`):
  - *Queueing dominates.* Over the last 20 successful PR runs, jobs waited 7,057 minutes for a hosted runner and ran for 5,228. The median run took 100.5 minutes; a shard waited 30 minutes at the median and 70 at p90. A full run that started with nothing else in the queue took 34–39 minutes.
  - *One shard on this server.* `yarn test:integration:vereino --shard 1/9` ran in 14.7 minutes (31 on a hosted runner) and used 1.5 cores on average. Its process tree peaked at 8 GiB of RSS during `next build` and stayed at 4–5 GiB while the tests ran. The PostgreSQL container used about 0.2 GiB.
  - *Host headroom (sysstat, 2026-11-25 to 2026-12-02, runners off).* The daily mean load was 0.7–7.9 and the highest 10-minute load was 22.1 of 32 cores. Available memory never fell below 81 GiB of 121, so peak use was about 40 GiB with the Cezar builds and the sandboxes.
- **One cap for all of it.** The slots run in the runner user's slice (`user-<uid>.slice`), next to its rootless Docker and every container the jobs start. A drop-in on that slice caps them together: `CPUQuota=1600%` (16 of 32 cores), `MemoryHigh=56G`, `MemoryMax=64G` and `TasksMax=16384`.
  - *CPU.* 12 slots at about 1.5 cores each need about 18 cores, so the cap stretches a burst of builds slightly. With CI at its 16 cores, a typical load leaves the Cezar builds and the sandboxes 16 cores. At the observed peak load of 22, the two contend for a few minutes.
  - *Memory.* 12 slots at about 5 GiB need about 60 GiB during tests. At their start, the 12 builds can peak together above `MemoryHigh`, which throttles them by reclaiming memory instead of killing them. The observed peak of about 40 GiB plus the 64 GiB cap is 104 GiB, which leaves about 17 GiB.
  - *Overcommit.* The Cezar service's own limit (96 GiB) plus this cap is more than the 121 GiB the server has. Both fit only because Cezar's real use stays far below its limit. If Cezar's memory use ever comes near 57 GiB, lower `MEMORY_MAX` and `SLOTS` together; this change does not touch Cezar's settings.
  - *Without overcommit.* The #834 values (`SLOTS=6 CPU_QUOTA=1200% MEMORY_HIGH=20G MEMORY_MAX=24G`) fit under Cezar's limit at its maximum but leave every full run waiting for a second round of shards.
- Change a cap: rerun `sudo SLOTS=8 CPU_QUOTA=1200% MEMORY_MAX=40G scripts/ci-runner-setup.sh install` (each setting is an environment variable named in the script's header). Raise or lower `SLOTS` and the memory caps together, at about 5 GiB per slot.
- **Check after the switch.** For the first day, watch `systemctl status user-<uid>.slice` (memory against `MemoryHigh`) and the Cezar build times. Then repeat the measurement under "Evidence" and record MT-AC-01 in the merge-throughput spec.
- **Network (#1336).** When the 12 slots first ran, jobs that started together failed while downloading: corepack fetching Yarn (`ConnectTimeoutError` to the registry's Cloudflare address) and `yarn install` in *Install dependencies* (Yarn 4.17.1's `onCancel handler was attached after the promise settled`, a timeout surfacing as an internal error). Two changes, no new dependency and no fewer slots:
  - *Yarn is pre-provisioned.* `install` runs `corepack install` for the `packageManager` of the checkout's `package.json` (or `PACKAGE_MANAGER`) with corepack's own hash check into `/opt/vereino-ci/corepack`, and `reset-slot` copies that cache into each slot's `HOME`. No job downloads Yarn. A pull request that changes `packageManager` still works (its jobs download the new release, as before); rerun `install` once it is on `main`.
  - *Gentler installs.* Every job gets `YARN_NETWORK_CONCURRENCY=16` (Yarn's default is 50, so 12 installs opened up to 600 connections at once), `YARN_HTTP_TIMEOUT=120000` (default 60 s) and `YARN_HTTP_RETRY=5` (default 3), from the unit and the slot's `.env`. A job that installs from a warm Yarn cache downloads little either way.
  - *Not chosen.* Fewer slots (`SLOTS`) would also spread the downloads, but every full run would wait for a second round of shards (see above); it stays the fallback if timeouts persist: `sudo SLOTS=8 scripts/ci-runner-setup.sh install`.
- **Disk.** `vereino-ci-prune.timer` removes Docker images, containers and build cache older than two days, every day at 04:30. Package caches do not persist: each job starts with an empty `HOME` and a fresh slot (see *Fresh slot per job*).

## Another repository on the same machine

`wladku` is a personal account, so GitHub registers runners per repository: a second repository needs its own runner instance. `scripts/ci-runner-setup.sh` builds one instance per `INSTANCE` (default `vereino-ci`, which is everything above), and every name comes from it:

| `INSTANCE=<name>` gives | |
|---|---|
| user and home | `<name>`, `/home/<name>` (`0750`; `CI_USER` overrides the user name) |
| runner label | `self-hosted`, `Linux`, `X64`, `<name>` |
| paths | `/opt/<name>`, `/usr/local/libexec/<name>`, `/run/<name>` |
| GitHub token | `/etc/<name>/github-token` (`TOKEN_FILE` overrides it) |
| systemd | `<name>-runner@<n>.service`, `<name>-prune.timer`, caps in `user-<uid>.slice.d/50-<name>.conf` |
| AppArmor | `<name>-rootlesskit`, `<name>-browsers` |
| subordinate IDs | the next free 65536 block (`SUBID_START` sets the first ID) |

Set for the other instance, from this checkout:

```bash
export INSTANCE=<name> REPO=<owner>/<repository>   # REPO is required for any INSTANCE but vereino-ci
export REPO_ROOT=<checkout of that repository>      # or NODE_MAJOR=<major> and PLAYWRIGHT_VERSION=<x.y.z>
export SLOTS=2 CPU_QUOTA=400% MEMORY_HIGH=6G MEMORY_MAX=8G
scripts/ci-runner-setup.sh config                   # prints every name and version; changes nothing
sudo -E scripts/ci-runner-setup.sh install          # then the token, start and status, as in the owner steps below
```

- **Toolchain.** Node comes from `$REPO_ROOT/.nvmrc` unless `NODE_MAJOR` is set; Playwright's browser libraries come from `@playwright/test` in `$REPO_ROOT/packages/app/package.json` unless `PLAYWRIGHT_VERSION` is set, and are skipped when neither exists.
- **Token.** A fine-grained token limited to that repository, in that instance's token file; never reuse this repository's token.
- **Workflows.** That repository's jobs ask for `runs-on: [self-hosted, <name>]`, behind its own guard against untrusted events (as in "What runs where").
- **Caps add up.** Every instance has its own slice, its own CPU and memory caps and its own prune timer. Keep the sum of every instance's `CPU_QUOTA` and `MEMORY_MAX` below what the machine has left after the Cezar service (96 GiB) and its parallel builds; with the Vereino caps (12 cores, 24 GiB) that leaves little room, so lower the caps of both instances before adding slots.
- **Isolation.** Each instance's user cannot read another instance's home or work directories (homes are `0750`, and each slot sees only its own home). `status` of any instance audits every home and its own subordinate ID range; `yarn ci-runners:check` fails when the setup script loses one of the lines that keep instances apart.
- **Alerts.** `node scripts/ci-runner-wait.mjs --repo <owner>/<repository> --label <name>` checks that instance's waiting jobs.
- Every command takes the same variables: `sudo -E scripts/ci-runner-setup.sh status|start|stop` acts on that instance only.

## Owner steps

The agents wrote the workflow change, the script and this runbook; they never run `sudo`, register a runner or change repository settings. These steps are the owner's.

### 1. Install (once, and after a change to the script, `.nvmrc` or the Playwright version)

On the factory server, from an up-to-date checkout of `main`:

```bash
sudo scripts/ci-runner-setup.sh install
sudo scripts/ci-runner-setup.sh status
```

`status` lists the slots (none running yet), the slice's caps, `rootless docker: [name=seccomp,… name=rootless …]` and the home-directory audit. Close every home it warns about (`sudo chmod o-rwx /home/<user>`).

### 2. The GitHub token

The slots register themselves, so the server needs a credential that may create runners. A registration token from the web UI expires after one hour and cannot re-register an ephemeral runner after each job; a fine-grained personal access token can:

1. GitHub → *Settings → Developer settings → Fine-grained tokens → Generate new token*: resource owner `wladku`, repository access **Only select repositories → `wladku/Vereino`**, repository permission **Administration: Read and write** (nothing else), an expiry you will renew.
2. On the server, without leaving it in the shell history:

   ```bash
   sudo install -m 0600 -o root -g root /dev/null /etc/vereino-ci/github-token
   sudo editor /etc/vereino-ci/github-token   # paste the token, save
   ```

The token stays readable by root only. Before it expires, replace the file; running slots pick it up at their next registration.

### 3. Start the runners

```bash
sudo scripts/ci-runner-setup.sh start
```

Within a minute, *Settings → Actions → Runners* lists 12 idle runners named `<host>-<slot>-<epoch>` with the labels `self-hosted`, `Linux`, `X64` and `vereino-ci`. If none appears: `journalctl -u 'vereino-ci-runner@1' -n 50`.

`start` tries every slot: a slot that does not start is named with its `journalctl` command, the others still start, and `start` then exits 1 with the list of failed slots.

**After `status=200/CHDIR`, `uv_cwd` … `ENOENT` or `is not a valid path to a script` on an older install (#1336).** Before the fix a slot unit could fail on its first start with `Failed at step CHDIR spawning …/reset-slot` (its working directory did not exist yet) and, once the directory existed, with `process.cwd failed … uv_cwd` from `corepack enable` (`reset-slot` deleted the directory it was running in); `start` also stopped after the first failing slot. Once the slots ran, every job failed before its first step with `/usr/local/libexec/vereino-ci/job-started is not a valid path to a script. Make sure it ends in '.sh', '.ps1' or '.js'.`: runner 2.338.2 runs `ACTIONS_RUNNER_HOOK_JOB_STARTED` and `_COMPLETED` only from such a path, and the hooks had no extension. They are now `job-started.sh` and `job-completed.sh`; `install` writes them, points the unit and every slot's `.env` at them and deletes the old extensionless files. On a machine installed before the fix, keep `CI_SELF_HOSTED` unset, pull the fixed checkout and run:

```bash
sudo scripts/ci-runner-setup.sh install                 # rewrites the hooks, reset-slot, run-slot and the unit, creates runners/1..12
sudo scripts/ci-runner-setup.sh stop                    # an idle slot still runs with the old hook paths
sudo systemctl reset-failed 'vereino-ci-runner@*'       # clears the failed state and the start limit of every slot
sudo scripts/ci-runner-setup.sh start                   # reset-slot writes each slot's .env with the new paths
sudo scripts/ci-runner-setup.sh status                  # no "names a job hook without .sh" or "older install" warning
```

Then set `CI_SELF_HOSTED` = `true` again and check that the next job passes *Set up job* on a runner `<host>-<slot>-…`. `install` and `status` warn when the runner unit or a slot's `.env` still names a hook without `.sh`, `.ps1` or `.js`, or an extensionless hook is left in `/usr/local/libexec/vereino-ci`.

A `cd /` added by hand to `/usr/local/libexec/vereino-ci/reset-slot` as a workaround is overwritten by `install`, which is intended.

**After `corepack: command not found` (exit 127) in the first step `Run corepack enable` (#1336).** The slots ran and passed *Set up job*, but no job saw the slot's Node: `reset-slot` wrote `runners/<slot>/.path` (`<slot>/.node/bin:/usr/local/bin:/usr/bin:/bin`), yet only the runner's service wrapper `bin/runsvc.sh` (used by `svc.sh install`) reads that file; `run-slot` starts `run.sh`, which does not, so every step ran with systemd's default `PATH` and no `node`, `npm` or `corepack`. `run-slot` now exports that `PATH` itself before it starts `run.sh`. On a machine installed before the fix, keep `CI_SELF_HOSTED` unset, pull the fixed checkout and run:

```bash
sudo scripts/ci-runner-setup.sh install                 # rewrites run-slot (and reset-slot, the hooks and the unit)
sudo scripts/ci-runner-setup.sh stop                    # an idle slot still runs the old run-slot's runner
sudo systemctl reset-failed 'vereino-ci-runner@*'       # clears the failed state and the start limit of every slot
sudo scripts/ci-runner-setup.sh start
grep -n 'export PATH=' /usr/local/libexec/vereino-ci/run-slot   # export PATH="$PWD/.node/bin:/usr/local/bin:/usr/bin:/bin"
sudo scripts/ci-runner-setup.sh status
```

Then set `CI_SELF_HOSTED` = `true` again and check that the next job passes *Run corepack enable* and *Setup Node* on a runner `<host>-<slot>-…`.

**After `dial unix /run/user/<uid>/docker.sock: no such file or directory` or Testcontainers' `Could not find a working container runtime strategy` (#1336).** The runner user's rootless Docker was running and its socket existed on the host (`/run/user/999/docker.sock`, owner `vereino-ci`), yet no job saw it: the slot unit's `ProtectHome=tmpfs` covers `/run/user` with an empty file system too, and `BindPaths=` brought back only the home, so `XDG_RUNTIME_DIR` was empty inside every slot. The unit now also binds `/run/user/<uid>` of the runner user (and no other user's). The same run hit download timeouts with 12 slots installing at once; `install` now pre-provisions Yarn and sets Yarn's network limits (*Capacity → Network*). On a machine installed before the fix, keep `CI_SELF_HOSTED` unset and run, as the owner, from a fresh clone of the fixed branch (or of `main` once it is merged):

```bash
cd ~
rm -rf /tmp/vereino-ci-fix
git clone --depth 1 --branch fix/issue-1336-slot-units-chdir-first-start https://github.com/wladku/Vereino.git /tmp/vereino-ci-fix
cd /tmp/vereino-ci-fix
sudo scripts/ci-runner-setup.sh install                 # rewrites the unit (BindPaths=/run/user/<uid>), reset-slot, /opt/vereino-ci/corepack
grep -n '^BindPaths=' /etc/systemd/system/vereino-ci-runner@.service   # BindPaths=/home/vereino-ci and BindPaths=/run/user/<uid>
sudo scripts/ci-runner-setup.sh stop                    # a running slot keeps its old mount namespace
sudo systemctl reset-failed 'vereino-ci-runner@*'       # clears the failed state and the start limit of every slot
sudo scripts/ci-runner-setup.sh start
sudo scripts/ci-runner-setup.sh status                  # "Docker socket: seen by all 12 running slot(s)", no "does not bind" warning
pid="$(systemctl show -p MainPID --value vereino-ci-runner@1.service)"
sudo nsenter -t "$pid" -m ls -l /run/user/"$(id -u vereino-ci)"/docker.sock          # srw-rw---- … vereino-ci … docker.sock
sudo nsenter -t "$pid" -m ls /run/user                                               # only the runner user's uid
sudo -u vereino-ci ls /home/vereino-ci/runners/1/home/.cache/node/corepack/v1/yarn   # the pinned Yarn version
cd ~ && rm -rf /tmp/vereino-ci-fix
```

Then set `CI_SELF_HOSTED` = `true` again and check that the next integration shard passes *Run integration tests* (its PostgreSQL container starts) and that *Install dependencies* downloads no Yarn release on a runner `<host>-<slot>-…`.

### 4. Switch CI over

*Settings → Secrets and variables → Actions → Variables → New repository variable*: `CI_SELF_HOSTED` = `true`. The next CI run sends its first `CI_SELF_HOSTED_SHARDS` integration shards (default 4) to the runners and every other job to GitHub (see *Every run uses both pools*); open a shard's log and check *Set up job* names a runner `<host>-<slot>-…`.

Re-install (`scripts/ci-runner-setup.sh install`) only while no CI job runs on the server: it restarts the runner slots, and a job running on a slot is cancelled with "The runner has received a shutdown signal" (on 2026-12-09 at 18:00:29Z a re-install cancelled 7 integration shards of one run, #1385).

### 5. Alert on waiting jobs

GitHub never moves a job to another runner: while no `vereino-ci` runner is online, the job waits, for up to 24 hours. `scripts/ci-runner-wait.mjs` lists the queued jobs that ask for `vereino-ci` and have waited 10 minutes or more, and exits 1 when there is one (0 when none, 2 when GitHub could not be read):

```bash
node scripts/ci-runner-wait.mjs            # --minutes 10 and --repo wladku/Vereino by default
```

Add it to the factory alerts job (`~/vereino-alerts`, every 10 minutes) so an exit code 1 mails the owner its output. It reads GitHub with the caller's `gh` login and needs read access to Actions only.

### 6. Rehearsal (with #823)

From a fork account, open a pull request that **edits `.github/workflows/ci.yml` so one heavy job asks for `[self-hosted, vereino-ci]` unconditionally** (the attack the runner-side guard exists for). Expected: the run waits for a maintainer's approval (repository setting). Approve it once for the rehearsal: the job that reaches a `vereino-ci` runner fails in *Set up job* with `self-hosted runner refused this job: pull request from <fork>`, and no step of the PR runs on the server. Then close the PR. A second rehearsal with an unmodified workflow checks that the hosted fallback still works (`GitHub Actions N`).

Before turning `CI_SELF_HOSTED` on again after any earlier use, audit the server for leftovers of earlier jobs: `sudo scripts/ci-runner-setup.sh install` (removes the old Node copy under the runner home and rebuilds the slots), then remove `~vereino-ci/.cache`, `~vereino-ci/.yarn`, `~vereino-ci/.npm` and old Docker images (`docker system prune --all` as the runner user).

## Turning it off

1. Delete the repository variable `CI_SELF_HOSTED` (or set it to anything but `true`). Every job of every new run goes to `ubuntu-latest`, no slower than before #834. To keep the switch on but use the server less, lower `CI_SELF_HOSTED_SHARDS` instead (`0` sends nothing there). Runs already queued for `vereino-ci` still wait: cancel and rerun them.
2. Optionally stop the slots: `sudo scripts/ci-runner-setup.sh stop`. GitHub removes the offline ephemeral registrations by itself.

Never stop the slots while the variable is still `true`: every heavy job would wait for up to 24 hours.

## Shared rootless Docker: what jobs must allow for (#1351)

After the runners first carried full CI runs (2026-12-08), three jobs failed on the slots and passed on `ubuntu-latest`. Every cause lies in the jobs, not in the server, so the fix needs no `install` and no owner step:

- **Published host ports can be taken (integration shards, `browser-smoke`, `perf`).** A container with a published port failed to start with `(HTTP code 500) server error - failed to set up container networking: driver failed programming external connectivity … RootlessKit PortManager.AddPort(): listen tcp4 0.0.0.0:<port>: bind: address already in use` (runs 48157654466, 48168951474, 48209420153). The rootless daemon picks a random host port from the ephemeral range (32768–60999) of RootlessKit's own network namespace, where it cannot see that the host uses the same port, for example for one of its own outgoing connections. Its allocator then moves on to the next port, so a second start succeeds. `startWithPortRetry` (`packages/app/scripts/vereino-container-start.mjs`) starts PostgreSQL and Vault of the ephemeral app (and with them Testcontainers' Ryuk) up to 5 times, only on that error; `scripts/image-smoke.sh` starts its app container up to 3 times the same way. Any other start failure still fails at once.
- **Bind mounts from `/tmp` are empty (`image-smoke`, `POST /api/auth/login 503`).** Every slot has a private `/tmp` (`PrivateTmp=yes`, see *Hidden homes*), and the rootless daemon runs outside it. A directory that a job creates under `/tmp` and mounts into a container (`docker run -v /tmp/x:/y`) does not exist for the daemon, which mounts an empty directory of its own that the container user cannot write. `image-smoke` mounted its e-mail capture that way, so the second-factor e-mail could not be written and every sign-in answered 503. It now creates the directory under `RUNNER_TEMP` (the slot's work directory, which the job and the daemon see at the same path). Any new bind mount in a job must come from `RUNNER_TEMP` or the checkout, never from `/tmp` or `os.tmpdir()`; copying files into the container (`withCopyFilesToContainer`, `docker cp`) is not affected.
- **Yarn crashes on a retried download inside `docker build` (`image-smoke`).** `yarn workspaces focus @vereino/app --production` in the runner stage of the `Dockerfile` failed with `Error: The onCancel handler was attached after the promise settled` (Yarn 4.17.1's HTTP client crashes this way instead of retrying a failed download; runs between 20:11 and 21:32 UTC, when many jobs started together). Yarn network settings in a job's environment (such as those of #1336) do not reach a `RUN` step of a build. `image-smoke` now builds again, from the cached layers, up to 3 times, only when the build output shows that crash. The `Dockerfile` (the production image) is unchanged.
- **Not chosen.** Running `image-smoke` on `ubuntu-latest` would have hidden the `/tmp` mount problem rather than fixed it. A different RootlessKit port driver (`slirp4netns`) also listens on the host and has the same conflict. Changing the host's `ip_local_port_range` is a machine-wide setting outside the runner instance.

## Evidence

One week after the switch, a run log under `.ai/runs/` repeats the measurement of #834 over 24 hours: CI run wall time (median, max), job wait for a runner (median, p90, max) and integration shard time (median, max), without host details. Target: a median CI run of 30 minutes or less and a median job wait under 1 minute (the #834 target). MT-AC-01 of the merge-throughput spec asks for a CI p50 of 60 minutes or less over the 10 latest successful PR runs (`updatedAt − startedAt`; owner decision on #1039, 2026-12-17, met at 53.5 minutes): with the batch train and the hybrid split of #1385, merge throughput is enough. Look at runner capacity again when more than 10 open PRs wait for the train for a full day or that p50 goes above 60 minutes. If the median wall time does not improve by at least 40 % (82 → 49 min or less), turn the switch off as above and revert #834.

## Open choices

- **Separate VM per runner** (Q3 of #834): stronger isolation than rootless Docker, more setup. Revisit when the repository gets outside contributors with write access.
- **More slots**: 12 since #1039; raise `SLOTS` and the caps together only when the Cezar builds stay unaffected and the measurement under "Capacity" still shows the headroom.
