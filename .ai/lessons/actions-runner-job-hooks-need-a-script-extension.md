---
title: "The Actions runner runs a job hook only from a path ending in .sh, .ps1 or .js"
modules: ["platform"]
areas: ["debugging", "architecture"]
topics: ["ci-runners", "self-hosted", "github-actions", "shell"]
---

# The Actions runner runs a job hook only from a path ending in .sh, .ps1 or .js

**Context**: #1336 (third failure, 2026-12-08). `scripts/ci-runner-setup.sh` installed the root-owned hooks as
`/usr/local/libexec/vereino-ci/job-started` and `job-completed` and pointed `ACTIONS_RUNNER_HOOK_JOB_STARTED` and
`_COMPLETED` at them (unit `Environment=` and the slot `.env`). Once the slots ran, the first job failed in *Set up job*:
`… job-started is not a valid path to a script. Make sure it ends in '.sh', '.ps1' or '.js'.`

**Problem**: Runner 2.338.2 picks the hook's interpreter from the file extension and refuses any other path, so every job
on every slot fails before its first step. The unit tests rendered and ran the hooks with `bash <file>` and never saw it;
only a real job does.

**Rule**: A runner job hook path ends in `.sh` (or `.ps1`, `.js`). When a hook is renamed, the installer deletes the old
file, rewrites every place that names it (unit, slot `.env`), and the slots are restarted, because an idle runner keeps the
environment it started with. `audit_hooks` in `install` and `status` warns about a hook path without such an extension and
about a leftover extensionless hook; a unit test asserts every hook line the runner reads ends in `.sh`.

**Applies to**: `scripts/ci-runner-setup.sh` (`install_helpers`, `install_units`, `reset-slot`, `audit_hooks`),
`scripts/check-ci-runners.mjs` (`SETUP_ISOLATION`), any future runner hook (`ACTIONS_RUNNER_HOOK_*`).
