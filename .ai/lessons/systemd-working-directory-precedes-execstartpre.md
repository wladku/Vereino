---
title: "systemd changes to WorkingDirectory before every ExecStartPre, also the + ones"
modules: ["platform"]
areas: ["debugging", "architecture"]
topics: ["systemd", "ci-runners", "self-hosted", "shell"]
---

# systemd changes to WorkingDirectory before every ExecStartPre, also the + ones

**Context**: #1336. The self-hosted runner unit (`scripts/ci-runner-setup.sh`) set `WorkingDirectory=$home/runners/%i`
and let `ExecStartPre=+…/reset-slot %i` create that directory. On a fresh install every slot failed with
`status=200/CHDIR`, and `start` (under `set -e`) stopped after slot 1. With the directory present, `reset-slot` then
deleted the directory it was running in and `corepack enable` failed with `process.cwd failed … uv_cwd` (ENOENT).

**Problem**: The `+` prefix lifts sandboxing and the user switch, not the working directory: systemd chdirs before each
command line. A unit can therefore never start when only its own pre-step creates its working directory. And a script
that removes its own working directory leaves every child (Node above all) with a dead cwd. Unit tests that only render
the unit and grep it do not see either problem.

**Rule**: A unit whose working directory is built or rebuilt by a pre-step uses `WorkingDirectory=-<path>` (missing is
not fatal) and the installer also creates the directory. A helper that deletes or replaces its directory starts with
`cd /` and enters the new directory before running anything that reads its cwd. A loop that starts several units
collects failures and reports each one instead of stopping at the first. Prove systemd ordering with a transient unit
(`systemd-run --user --wait --collect -p WorkingDirectory=… -p ExecStartPre=+…`), not by reading the unit.

**Applies to**: `scripts/ci-runner-setup.sh` (runner unit, `reset-slot`, `run-slot`, `cmd_start`), any future systemd
unit or helper the repository writes (VPS scripts, alert jobs).
