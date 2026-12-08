# Run: security M-12 (partly) — Docker state of bot-branch jobs and image digests on the self-hosted runners

- **Trigger:** cezar `vereino-issue` run for #1238 (`om-auto-fix-issue`), 2026-12-06.
- **Issue / refs:** #1238; finding M-12 of the security report over the merges since 2026-11-29 (#1208, PR #1226); owner decision on #1223 (partial fix).
- **Branch:** `fix/issue-1238-ci-docker-state` from `main` at `a290b758`.

## Goal

Owner's partial fix of M-12: on the self-hosted runners, clean the Docker state between the jobs of bot branches, and pin the integration PostgreSQL image by digest. Repository files only; the runners are not installed and `CI_SELF_HOSTED` stays unset.

## Steps

1. Duplicate guard: the only other run for 1238 (`e3ecab88…`, queued) was created after this one; claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the M-12 entry (`docs/compliance/sec-report-since-2026-11-29.md` on `docs/issue-1208-security-report-merges`), `scripts/ci-runner-setup.sh`, `scripts/check-ci-runners.mjs`, `docs/ops/ci-runners.md`, `renovate.json`.
3. `scripts/ci-runner-setup.sh`: new root-owned `job-completed` hook (`ACTIONS_RUNNER_HOOK_JOB_COMPLETED` in the runner unit and the slot `.env`). For a job of a `renovate/*` or `dependabot/*` branch, or with actor / triggering actor `renovate[bot]` / `dependabot[bot]`, it removes every container created since the job's `Runner.Worker` started (all containers when that process is not found), then unused images, volumes, networks and the whole build cache. `PATH` (new setting `HOOK_PATH`, validated) and `DOCKER_HOST` are written into the hook, not taken from the job. A failed step warns and fails the job.
4. `scripts/check-ci-runners.mjs`: three more required setup lines (hook in the unit, bot-branch match, build-cache prune).
5. `packages/app/scripts/vereino-ephemeral.mjs`: `DEFAULT_POSTGRES_IMAGE` pinned to the index digest of `pgvector/pgvector:pg17-trixie` that `deploy/vps/compose.yml` runs (`sha256:8994…`, checked with `docker buildx imagetools inspect` today); new `DEFAULT_RYUK_IMAGE` (Ryuk 0.14.0, the version testcontainers 12 asks for, digest checked the same way) set as `RYUK_CONTAINER_IMAGE` when the caller set none.
6. Tests: `ci-runner-setup.test.mjs` runs the rendered hook with stub `docker`/`ps` (non-bot jobs untouched; bot jobs remove only the new container and prune; missing `Runner.Worker` removes all; failures fail the hook; a `docker` the job puts on `PATH` and a job `DOCKER_HOST` are ignored); `check-ci-runners.test.mjs` and `vereino-ephemeral.test.mjs` cover the new lines and pins.
7. Runbook `docs/ops/ci-runners.md`: *Bot branches* bullet with cost and what stays uncovered; pinned images.

## Decisions

- **Clean up after the bot job, not around it.** All slots share one rootless daemon, so a bot job running beside a trusted job still shares it; the owner chose the partial fix on #1223. Removing only *unused* images/volumes/networks keeps running jobs' containers; containers are matched by the daemon's creation time against the `Runner.Worker` start, which a job cannot fake. Cost: a concurrent job may lose a container created in that window or an unstarted image and fails visibly (rerun); documented.
- **Bot detection from `GITHUB_HEAD_REF`, `GITHUB_ACTOR`, `GITHUB_TRIGGERING_ACTOR`:** a step cannot overwrite `GITHUB_*` variables, while the event payload file is writable by the job. Generic `[bot]` actors are not matched, so merge-train pushes by an app keep their caches.
- **Ryuk pinned too:** same pattern (mutable tag, shared daemon) and it holds the Docker socket; one constant, no new dependency.
- No Renovate custom manager for the `.mjs` digests (the existing `dev-service-modes.mjs` pins have none either); the runbook says to move the PostgreSQL digest with `deploy/vps/compose.yml`.

## Files changed

- `scripts/ci-runner-setup.sh`, `scripts/check-ci-runners.mjs`
- `packages/app/scripts/vereino-ephemeral.mjs`
- `packages/app/scripts/__tests__/ci-runner-setup.test.mjs`, `check-ci-runners.test.mjs`, `vereino-ephemeral.test.mjs`
- `docs/ops/ci-runners.md`
- `.ai/runs/2026-12-06-issue-1238-ci-docker-state.md`

## Commands and results

- `node --test scripts/__tests__/ci-runner-setup.test.mjs`: 16 pass; `check-ci-runners.test.mjs`: 11 pass; `node scripts/check-ci-runners.mjs`: ok.
- `yarn verify`: first run failed at `format:check` (`ci-runner-setup.test.mjs is not formatted`); after `yarn format`, `yarn verify --from format:check` passed all remaining 20 steps (the 6 steps before it had passed).
- `yarn test:integration:vereino --filter ISSUE-1152`: `[ephemeral] starting PostgreSQL (pgvector/pgvector:pg17-trixie@sha256:8994…)`, 1 passed (1.8 min).

## Owner actions (on #1238)

- When the runners are installed: rerun `sudo scripts/ci-runner-setup.sh install` so the hook and unit change land.
- Still open from M-12: whether bot branches use the self-hosted runners at all, or a daemon per slot; and the live-server audit the report recommends.

## Open problems / next steps

- None in the repository beyond the owner actions above.
