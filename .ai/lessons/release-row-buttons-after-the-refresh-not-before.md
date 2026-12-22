---
title: "Release a list's write buttons only after the refresh that brings the new lock tokens"
modules: ["people", "platform"]
areas: ["backend-ui"]
topics: ["optimistic-lock", "409", "busy-state", "react-query"]
---

# Release a list's write buttons only after the refresh that brings the new lock tokens

**Context**: #1795 (pilot test on staging, 2026-11-30 – 2026-12-05). In the people import review (`people/components/imports/ImportRecord.tsx`) each row decision is a `PUT` with the row's `updatedAt` as the optimistic-lock token. `decide()` ran `setBusy(false)` and only then `await refresh()`. The buttons came back while the table still showed the decided row with its spent token, so a quick second click (a changed decision on the same row, or a click on the row still sitting where the next one would appear under the "Needs decision" filter) sent a stale token and the server answered 409 "record changed". A tester could not finish a review of about 190 rows.

**Problem**: The code reads naturally ("the write is done, release the UI, reload"), typechecks, and works at a human pace in a quick manual check. Only quick clicks show the bug. The same order appears in other panels (for example `SessionLifts`, `GuardianshipsPanel`, `RolesPanel`, `ClubSessionPage`).

**Rule**: When a list sends each row's lock token, keep its write buttons disabled until the refetch after a write has finished: `try { await refresh() } finally { setBusy(false) }`. Also guard re-entry with a ref, because a second click can land before React re-renders `busy`. Where the write's answer returns the new `updatedAt`, put it into the cached row (`queryClient.setQueriesData`) at once, so the row never holds a spent token. Cover it with a browser test that clicks two writes in a row without waiting (Playwright waits only for the button to be enabled) and asserts that no `PUT` answered 409.

**Applies to**: every backend or club list whose row actions send `buildOptimisticLockHeader(row.updatedAt)` (or the `updatedAt` in the body) and refetch afterwards; the reference is `ImportRecord.tsx` and `packages/app/.ai/qa/tests/people/ISSUE-1795-import-review-quick-decisions.spec.ts`.

**Follow-up #1867**: the simplest trigger is a double click on the same button: it stays enabled with its old token until the refetch finishes. `GuardianshipsPanel` (Save twice in the open editor), `ClubSessionPage` ("Not attending" twice) and `SessionLifts` ("Accept" twice) all answered 409 that way and now keep `busy` (plus a ref) until the refresh has finished; see `packages/app/.ai/qa/tests/people/ISSUE-1867-quick-second-click-lock-tokens.spec.ts`. `RolesPanel` was not affected: its own write is a create without a token, and its edit and end writes run in a dialog that closes on success, so a stale token would need a reopened dialog submitted inside the refetch. A dialog that awaits `onDone()` before `onClose()` (as `ImageConsentStaff`) is safe by construction.
