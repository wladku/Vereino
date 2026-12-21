---
title: "`--filter` of the integration runner matches the spec file name, not the test title"
modules: ["platform"]
areas: ["testing"]
topics: ["integration-tests", "playwright", "filter"]
---

# `--filter` of the integration runner matches the spec file name, not the test title

**Context**: #1136 (2026-12-04). The new test `ISSUE-1136-web-push-01` lived in `ISSUE-1136-web-push-follow-ups.spec.ts`. `yarn test:integration:vereino --filter ISSUE-1136-web-push-01` built the app, started the containers and then stopped with `Error: No tests found` (exit 1) after about three minutes; `--filter ISSUE-1136-web-push-follow-ups` ran it.

**Problem**: The filter is passed to Playwright as a file pattern, so a test id that is only in the test title matches nothing, and the failure comes only after the whole production build.

Two specs can also use the same test-id prefix: the course fee spec's `payments/TEST-CF06-…` and the calendar feed spec's `activities/TEST-CF06-…` (#1827, 2026-12-20). `--filter TEST-CF06` ran both files, and a failure in either would have looked like a failure of the change.

**Rule**: Filter by (a regular-expression part of) the spec file name, for example its stem. When a spec file holds several tests with their own ids, name the file so that its stem starts with the story or issue id, and filter by that stem. Before running a spec-defined id, `ls packages/app/.ai/qa/tests/*/<ID>*`: when another module's file shares the id, put the module folder in the filter (`--filter activities/TEST-CF06`), and name the collision in the PR so a CI reader filters the same way.

**Applies to**: `yarn test:integration:vereino --filter …`, every spec under `packages/app/.ai/qa/tests`.
