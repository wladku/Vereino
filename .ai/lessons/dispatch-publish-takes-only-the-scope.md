---
title: "Pass dispatch.publish only { tenantId, organizationId }: any extra key makes the worker skip the job"
modules: ["foundation", "club_core", "activities"]
areas: ["module-data", "debugging"]
topics: ["dispatch", "queues", "notifications", "strict-schema"]
---

# Pass dispatch.publish only { tenantId, organizationId }: any extra key makes the worker skip the job

**Context**: #1529 (club access state phase 1). `club_core.access_state.set` enqueued the club notice in its
transaction and, after the commit, called `dispatch.publish(id, result)` with the whole command result (which happens
to carry `tenantId` and `organizationId`). Typecheck passed and the deliveries rows existed, but no in-app notification
or e-mail ever went out; the only trace was `foundation:dispatch-deliver received a malformed job; skipped`.

**Problem**: `publish` copies the scope object into the queue job, and the worker parses the job with a strict schema
(`dispatchJobSchema`), so a structurally compatible object with extra keys is a malformed job. Nothing fails at the
call site; the dispatch sweeper republishes later with a clean scope, so in production the notice is only delayed,
while an integration test that polls for the notification times out.

**Repeat**: #2101 (2026-12-29) made the same mistake: `activities.declaration_links.remind_unanswered` published
with its command result, and `ISSUE-2101-coach-reminds-unanswered` timed out waiting for the e-mail. Since then
`publishDispatch` copies only `tenantId` and `organizationId` from what it is given, so an extra key no longer reaches
the job; the rule below still keeps call sites honest.

**Rule**: Build the scope literally at the call: `dispatch.publish(id, { tenantId, organizationId })`. When a delivery
row exists but no notification appears, grep the server log for `malformed job` before suspecting templates or types.

**Applies to**: every caller of `foundationDispatch.publish` (`*/services/*notices*.ts`, `pilot_register` reminders,
`club_core` access notices).
