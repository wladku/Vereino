---
title: "A module CLI's --json output is one object line, never a bare array"
modules: ["club_core", "platform"]
areas: ["testing", "module-data"]
topics: ["mercato-cli", "integration-fixtures"]
---

# A module CLI's --json output is one object line, never a bare array

**Context**: `club_core list-origins --json` (#1191) first printed a bare JSON array; the integration fixture `mercato()` (`_fixtures/club.ts`, `lastJsonLine`) returns the last stdout line starting with `{`, so TEST-GP01 read `null`.

**Problem**: Every Vereino operator command prints one JSON object per result line, and the test fixtures rely on that shape; an array line is silently skipped.

**Rule**: A `yarn mercato <module> <command>` that prints machine-readable output writes one object line (e.g. `{"origins":[…]}`), never a bare array or scalar.

**Applies to**: `packages/app/src/modules/*/cli.ts` and the `mercato`/`mercatoAsync` integration fixtures.
