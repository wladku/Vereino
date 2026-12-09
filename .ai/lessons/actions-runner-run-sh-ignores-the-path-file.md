---
title: "The Actions runner's run.sh never reads .path; only the svc.sh service wrapper does"
modules: ["platform"]
areas: ["debugging", "architecture"]
topics: ["ci-runners", "self-hosted", "github-actions", "shell", "systemd"]
---

# The Actions runner's run.sh never reads .path; only the svc.sh service wrapper does

**Context**: #1336 (fourth failure, 2026-12-08, CI run 48128232559, job 147696992967 on `cezar-ws-4`). The slot units of
`scripts/ci-runner-setup.sh` start the runner with `run-slot` → `./run.sh --jitconfig …`. `reset-slot` wrote the job
`PATH` (`<slot>/.node/bin:/usr/local/bin:/usr/bin:/bin`) into the slot's `.path`, as `config.sh`/`env.sh` would. The
first step of the first self-hosted job, `corepack enable`, failed with `corepack: command not found` (exit 127).

**Problem**: In runner 2.338.2 only `bin/runsvc.sh` (the wrapper `svc.sh install` puts into its own systemd unit) runs
`export PATH=$(cat .path)`; `run.sh` and `run-helper.sh` never read `.path` (the listener does load `.env`). A unit that
starts `run.sh` and sets no `Environment=PATH` hands every step systemd's default `PATH`, which lacks the slot's Node.
The unit tests only checked that `.path` was written; nothing ran the runner's start path.

**Rule**: A runner started through `run.sh` gets its `PATH` from its own environment: export it in the start script (here
`run-slot`, from `SLOT_PATH`) instead of relying on `.path`. Test it by running the rendered start script with a stub
`run.sh` that prints `PATH` and resolves the tool the first workflow step needs, starting from systemd's default `PATH`.

**Applies to**: `scripts/ci-runner-setup.sh` (`SLOT_PATH`, `run-slot`, `reset-slot`), any other self-hosted runner
started without `svc.sh`.
