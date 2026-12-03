# Run: issue #1062 — triage the high and critical `yarn npm audit` advisories

- **Trigger:** Cezar run (`om-auto-fix-issue`, workflow `vereino-issue`), issue labelled `cezar` on 2026-12-02.
- **Issue:** #1062. **Branch:** `fix/issue-1062-audit-advisories` (from `main` at `f8aa814f`).
- **Spec:** none (dependency fix, `direct`); pin rules P4–P6 of `.ai/specs/2026-10-21-engineering-standards-and-patterns.md`.

## Goal

Each advisory `yarn npm audit` reports at `main` is resolved, recorded as an accepted risk with its reason, or waits for upstream with a link; no unexplained high or critical entry is left.

## Steps and decisions

1. Duplicate guard (`/api/v1/runs`): no other run for #1062. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Baseline `yarn npm audit --all --recursive --severity moderate`: critical `cross-spawn` 7.0.6 and `websocket-driver` 0.7.5; high `engine.io` 6.6.11, `tar` 7.5.22 (16), `ws` 8.21.3/8.22.0; moderate `glob`, `minimatch`, `tar`, `uuid`. The issue's list of `ws` dependents (`react-email`, `@newrelic/security-agent`, `happy-dom`, `jsdom`) had already narrowed to `engine.io`, `socket.io-adapter` and `storybook`.
3. Lockfile only, inside the dependents' declared ranges (no new `resolutions`, no manifest change): `yarn up -R engine.io ws websocket-driver tar cross-spawn socket.io-adapter glob minimatch uuid` → `engine.io` 6.6.13, `socket.io-adapter` 2.5.9 (its 2.5.8 pinned `ws ~8.21.0`), `ws` 8.23.0, `websocket-driver` 0.8.1 (+ `websocket-extensions` 0.3.0), `tar` 7.5.24, `glob` 13.0.7. This clears every `engine.io`, `ws` and `websocket-driver` advisory, so their production reachability no longer matters.
4. `cross-spawn`: the fix (7.1.0, 2026-11-28; 7.1.2, 2026-11-29) is younger than the 5-day `npmMinimalAgeGate`. Not taken with `--no-time-gate`: a first release after two years is exactly the window the cooldown guards, and the flaw is Windows-only while Vereino builds and runs on Linux. `^7.0.6` already allows 7.1.x, so lock-file maintenance takes it after 2026-12-04.
5. `tar`: fixes only in tar 8; node-gyp 13.1.0 (latest) still depends on `^7.5.7`; upstream nodejs/node-gyp#3395 and PR #3396 are open. A resolution to tar 8 would force a major on node-gyp, so it is left as waiting for upstream; risk accepted because node-gyp only extracts Node.js header archives from nodejs.org at install time.
6. Moderates accepted with reasons (`glob`, `minimatch`: repository-authored patterns in tooling; `uuid`: google-gax calls `v4()` without `buf`).
7. Recorded every remaining advisory in a new `CONTRIBUTING.md` table *Open `yarn npm audit` advisories*; corrected the stale `node-forge` resolutions row (1.4.3 → 1.4.4, set by #1019).

## Commands and results

- Audit after the change: only `cross-spawn` (1250823), `tar` (16 high + 1251113), `glob`, `minimatch`, `uuid` — each one a row in the table.
- `yarn verify`: all 25 steps passed (incl. test, test:scripts, build). `yarn guard`: no blocking findings.
- Smoke: `ws`, `websocket-driver`, `faye-websocket`, `socket.io`, `engine.io` load from `packages/app`; a `faye-websocket` client round-trips a message through a `ws` 8.23.0 server.
- Integration: no route, command, page or test changed; none run.

## Files changed

- `yarn.lock`, `CONTRIBUTING.md`, this run log.

## Open problems / next steps

- After 2026-12-04: lock-file maintenance moves `cross-spawn` to 7.1.x; delete its row.
- When node-gyp ships tar ≥ 8.0.2: refresh the lockfile and delete the `tar` row.
