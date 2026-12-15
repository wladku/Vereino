# Run: issue #1593 — job-completed hook of a bot-branch job removes the test databases of concurrent shards

- **Trigger:** cezar task `0429560f` (workflow `vereino-issue`, issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1593 (bug, priority-high, opened by the owner). Route: `debugging` + `direct` (bug fix, no spec).
- **Branch:** `fix/issue-1593-job-completed-hook-test-databases`.

## Goal

The self-hosted runner hook `job-completed.sh` (written by `scripts/ci-runner-setup.sh`, #1238) removed, after a
dependency-bot job, every container of the shared rootless Docker daemon created since that job started. All slots
share that daemon, so the first finishing shard of a Renovate run dropped the Testcontainers PostgreSQL of every shard
running next to it (its own run's and other runs', feature PRs included). Narrow the container removal to what the job
owns; keep the image, volume, network and build-cache prunes (they remove nothing in use).

## Steps

1. Duplicate guard: no other queued or running run for #1593. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the hook, the slot unit, `reset-slot`, `check-ci-runners.mjs` and the Testcontainers starts
   (`vereino-ephemeral.mjs`, `vereino-ephemeral-vault.mjs`; Ryuk already removes a process's containers when it ends).
3. Ownership mark: the slot unit sets `CI_RUNNER_SLOT=%i` (also written into the slot's `.env` by `reset-slot`), and
   the harness labels its PostgreSQL and Vault containers `ci-runner.slot=<slot>` through the new `ciSlotLabels` in
   `packages/app/scripts/vereino-container-start.mjs`.
4. Hook: lists the other running `Runner.Worker` processes of the runner user (start time, slot from the path
   `runners/<slot>/bin/Runner.Worker`). For each container created since this job started, or carrying a slot label:
   removed when labelled with this job's slot; kept when another running worker started before it and runs on the slot
   its label names (or it has no label, or the worker's slot is unknown); otherwise removed (also labelled orphans of
   ended jobs). Prints removed and kept counts.
5. `ci-runners:check` now also requires the unit's `CI_RUNNER_SLOT` and the hook's label read (`SETUP_ISOLATION`).
6. Docs: `docs/ops/ci-runners.md` bot-branch paragraph; lesson
   `database-drop-at-the-same-moment-in-several-jobs-is-runner-infra` gets the general rule (scope clean-up of the
   shared daemon by owner, not by a time window).

## Decisions

- **Label + running-job check, not a daemon per slot.** A rootless daemon per slot would split the image cache and
  need new sockets, subordinate IDs and AppArmor handling; the label needs one environment variable and one
  `withLabels` call. The label alone is not enough: the job's code sets it, so an unlabelled container is judged by
  whether a job still running could own it.
- **Conservative when unsure.** A worker whose slot cannot be read protects every container created after it started;
  when the hook cannot find its own worker, every container is a candidate, but those a running job could own stay.
- **Residual (documented):** a bot job that labels a container with another running job's slot keeps it until a later
  bot job's hook finds that slot's job ended.

## Verification

- Generated the hook from the script and ran it against fake `docker`, `ps` and `readlink` (in `$TMPDIR`, deleted):
  - A (bot job on slot 2, jobs running on slots 1 and 5): removed its own container, a forged slot-5 label older than
    slot 5's job, a slot-7 orphan and an unknown slot 9; kept slot 1's database, an unlabelled container of slot 1's
    time and slot 5's database. `removed: 4 … kept 3`.
  - B (own worker not found): every candidate, but kept the 4 a running job could own.
  - C (no other job running): everything created since its start plus labelled orphans (7 of 8; an old unlabelled one
    stays for the daily prune).
  - D (another worker with an unreadable path): kept everything created after that worker started.
  - Non-bot branch: nothing removed.
- `node --test` of `vereino-container-start`, `vereino-ephemeral`, `vereino-ephemeral-vault`: 60 pass;
  `check-ci-runners`: 16 pass; `node scripts/check-ci-runners.mjs`: ok.
- First `yarn verify`: every step passed up to `test:scripts`, which failed 2 tests of
  `packages/app/scripts/__tests__/ci-runner-setup.test.mjs` (a file I had missed):
  - `another instance writes only its own names` — `AssertionError: libexec/job-completed.sh … expected: /vereino/i`:
    another runner instance's files must not name Vereino, so the variable and label were renamed from
    `VEREINO_CI_SLOT` / `vereino.ci.slot` to the instance-neutral `CI_RUNNER_SLOT` / `ci-runner.slot`.
  - `after a bot-branch job the hook removes …` — the expected `docker inspect` call changed (label in the format).
  Updated the stubs (`ps -u`, `readlink`, labels per container), and added the test `a bot-branch job removes its own
  containers and keeps those of the jobs still running next to it (#1593)`. While at it, the hook now reads an
  `inspect` line without a label part as no owner (it took the creation time as the owner before). 28 pass.
- `yarn verify --from format:check`: all 21 steps passed; then a full `yarn verify`: all 27 steps passed.
- `CI_RUNNER_SLOT=9 yarn test:integration:vereino --filter ISSUE-1152`: 1 passed (2.1 min); while it ran, `docker ps --filter label=ci-runner.slot=9` listed the real PostgreSQL (`pgvector/pgvector:pg17-trixie`) and Vault containers, both labelled; none left afterwards.
- No integration test added or changed (the harness change only adds a label; the integration suite exercises it on
  every run).

## Files changed

- `scripts/ci-runner-setup.sh`, `scripts/check-ci-runners.mjs`
- `packages/app/scripts/vereino-container-start.mjs`, `vereino-ephemeral.mjs`, `vereino-ephemeral-vault.mjs` and their
  tests
- `packages/app/scripts/__tests__/ci-runner-setup.test.mjs`
- `docs/ops/ci-runners.md`, `.ai/lessons/database-drop-at-the-same-moment-in-several-jobs-is-runner-infra.md`

## Open / next

- Owner action after merge: rerun `sudo scripts/ci-runner-setup.sh install` on cezar-ws so the new hook, unit and
  `reset-slot` reach the slots. Until then the old hook still drops databases; rerun the failed shards.
