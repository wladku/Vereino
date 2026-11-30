---
title: "A step time limit kills the step's whole process group, never only the yarn process"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["verify", "timeouts", "child-processes", "tooling"]
---

# A step time limit kills the step's whole process group, never only the yarn process

**Context**: #970 capped every `yarn verify` step in wall-clock time after a runaway `vitest` worker in a sibling project on the same build server grew to 25 GB over 13 hours. The obvious fix, `spawnSync('yarn', args, { timeout })`, sends its kill signal to the `yarn` process only.

**Problem**: `yarn run` starts the script (jest, `node --test`, next build) in child processes. Killing `yarn` leaves them orphaned and still running: the gate reports a timeout while the leak goes on eating memory. A `node --test` or Jest per-test timeout does not help either: a synchronous endless loop blocks the timer, so only an outside kill stops it. And a step started in its own process group no longer receives the terminal's Ctrl+C.

**Rule**: Run a step that may be stopped with `spawn(..., { detached: true })` on POSIX and stop it with `process.kill(-pid, signal)` (the group); on Windows use `taskkill /pid <pid> /T /F`. Forward SIGINT/SIGTERM to the group while it runs, and remove the handlers after. Cap memory inside the test runners themselves (`NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=…"` in the workspace script, which the yarn shell runs on every OS and which reaches Jest workers and `node --test` file processes), so a leak dies with V8's "heap out of memory" in seconds instead of waiting for the step limit.

**Applies to**: `scripts/verify.mjs`, the `test` / `test:scripts` scripts of every workspace, any new script that runs a child under a time limit.
