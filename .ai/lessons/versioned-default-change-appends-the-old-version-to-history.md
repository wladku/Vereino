---
title: "A PR that changes the SZSP default appends the outgoing version to SZSP_DEFAULT_HISTORY, also after merging main"
modules: ["activities"]
areas: ["module-data", "testing"]
topics: ["szsp", "default-dictionary", "versioning", "semantic-merge-conflict", "merge-main"]
---

# A PR that changes the SZSP default appends the outgoing version to SZSP_DEFAULT_HISTORY, also after merging main

**Context**: PR #1343 (#1342) replaced `SZSP_DEFAULT_DICTIONARY` and bumped `SZSP_DICTIONARY_VERSION`. Meanwhile #1306 landed `SZSP_DEFAULT_HISTORY`, whose last row is `{ version: SZSP_DICTIONARY_VERSION, entries: SZSP_DEFAULT_DICTIONARY }`. Merging `main` into the PR conflicted only in a spec table; the code merged cleanly, unit tests of the plan still passed, and the published `2026-12-06-provisional` set had silently disappeared from the history.

**Problem**: "Update to the new default" infers a club's seeded version from its rows by comparing them with every published default. A published version missing from the history makes every unchanged row of clubs seeded with it look like the club's own change ("Your change kept"), and the retired codes are never removed. No test notices unless it seeds a club with that exact version.

**Rule**: Whenever `SZSP_DEFAULT_DICTIONARY` changes (in a PR or while merging `main` into one that changed it), copy the outgoing default verbatim into `SZSP_DEFAULT_HISTORY` as a frozen row with its old version, never edit a published row, and add a unit case that updates a club seeded with the outgoing version to the new one. Recheck TEST-SZ10, which pins the update target's version and codes.

**Applies to**: `packages/app/src/modules/activities/lib/szsp-dictionary.ts`, its unit test, `packages/app/.ai/qa/tests/activities/TEST-SZ10-szsp-default-update.spec.ts`; any other versioned default with a history list.
