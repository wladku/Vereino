---
title: "A module CLI command exits non-zero by throwing; before Open Mercato 0.10 the mercato runner dropped process.exitCode"
modules: ["platform", "club_core"]
areas: ["module-data", "testing"]
topics: ["mercato-cli", "exit-code", "integration-tests"]
---

# A module CLI command exits non-zero by throwing; before Open Mercato 0.10 the mercato runner dropped process.exitCode

**Context**: `club_core create-club` (#630) set `process.exitCode = 1` for invalid options and refusals, as the platform's own `auth setup` does. TEST-M01 saw exit 0 for a reserved slug.

**Problem**: `@open-mercato/cli` runs a module command with `await cmd.run(rest); return 0`, and `bin.js` then calls `process.exit(code)`, so a `process.exitCode` set inside `run` never reaches the shell. Only a thrown error makes the runner print `Failed: …` and return 1. Open Mercato 0.10 changed this: the runner now returns the `process.exitCode` the command set (checked on 0.10.1 in #927), so the problem above holds only for 0.9 and earlier. Several existing Vereino commands still set `process.exitCode = 1` on a usage error and exited 0 before 0.10.

**Rule**: In a module `cli.ts`, print the machine-readable result first (the last JSON line on stdout), then `throw new Error(…)` for every outcome that must exit non-zero. Do not rely on `process.exitCode`: throwing is the one convention of Vereino's commands and also prints the `Failed` line. A test that asserts a failure checks the exit status, not only the printed JSON.

**Applies to**: `packages/app/src/modules/*/cli.ts`, operator runbooks in `docs/ops/` that branch on exit codes, integration tests that spawn `yarn mercato`.
