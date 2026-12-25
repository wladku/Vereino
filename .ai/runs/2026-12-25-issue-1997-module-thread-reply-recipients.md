# Run: issue #1997 — a reply in a module scope thread reaches only today's participants

- **Trigger:** Cezar `vereino-issue` run `0c6a3df5-8e1c-4e5c-9536-7a2ff5d1de85` (label `cezar` on #1997), skill `om-auto-fix-issue`.
- **Issue:** #1997 (owner-filed, approved for building in chat on 2026-12-25). Follow-up of #1860 (D-067 PC-8).
- **Branch:** `fix/issue-1997-module-thread-reply-recipients`.
- **Spec:** none needed (bug fix inside the #1860 seam; no contract, schema or migration change).

## Goal

In `communication.threads.reply`, a thread of a module scope took its recipients from every stored participant, so a
person the provider no longer names, and whose access it refuses, still got the text of new replies. A reply must reach
only the stored participants who may read the thread at the moment of sending, with today's reasons.

## Steps

1. Duplicate guard: no earlier queued or running run for #1997. Claimed the issue (assignee, `in-progress`, claim comment).
2. PR #1966 (#1949, same seam) is still open, so the fix builds on `main`.
3. Traced every path that sends to a module thread's stored participants (see "Paths checked").
4. Added the pure rules `unnamedParticipantIds` and `currentScopeParticipants` (`lib/thread-scopes.ts`) and the service
   `threadScopeReaders` (`services/thread-scopes.ts`, asks `access` per person, fail closed on a throw or a non-literal
   answer). The reply command computes the current participants (`currentParticipantsOf`) after adding today's rows
   and addresses only them; the replier's own staff/member split also uses today's reasons.
5. Unit tests for the three functions; the probe `thread-scope-probe/probe.mjs` gained `throwParticipants` and
   `accessThrows` (an invalid `participants` answer was already passed through as given).
6. New integration test `ISSUE-1997-module-thread-reply-recipients` (five probe processes on one thread: dropped,
   narrowed, admitted only by access, restored, access throwing, invalid answer, throwing participants).
7. README of `communication` documents the rule.

## Decisions

- **The thread author keeps the core's `author` reason** (staff) while the provider still lets them read; the read
  model also treats the author as staff. Every other reason is today's provider answer.
- **A throwing `participants()` fails the reply** (nothing is stored or sent), as `create_in_scope` already did; an
  invalid answer names nobody, so only persons `access` admits are reached. A throwing `access()` for one recipient
  leaves only that person out.
- **A person the provider names today without a stored row** cannot occur here: the reply stores today's rows first.

## Paths checked

- `communication.threads.reply` — fixed (the only path that sends to a module thread's stored participants).
- `communication.messages.revise` / `communication.messages.delete` — append a revision or a tombstone, send nothing.
- `communication.threads.mark_case` — emits `communication.case.opened` (ids only); no subscriber sends to participants.
- `communication.threads.record_cancellation` / `record_reschedule` — built-in `occurrence` / `activity` threads only,
  recipients from `resolveAudience`.
- `communication.threads.create_in_scope` — recipients are the provider's participants of the moment already.
- Digests, unread reminders: none exist in `communication`; the unread count and the notification widgets read only and
  leave module scope threads out. No other module subscribes to `communication.message.posted`.

## Commands and results

- `npx jest src/modules/communication/lib/__tests__/thread-scopes.test.ts src/modules/communication/services/__tests__/thread-scopes.test.ts` — 31 passed.
- `yarn test:integration:vereino --filter ISSUE-1997` — 1 passed (3.1 min).
- `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter ISSUE-1860` — 2 passed (4.1 min; the communication and the payments test of that id).
- `yarn verify` — first run failed at `format:check` (`lib/__tests__/thread-scopes.test.ts` not formatted); after `yarn format`, `yarn verify --from format:check`: all 21 steps passed.

## Files changed

- `packages/app/src/modules/communication/commands/threads.ts`
- `packages/app/src/modules/communication/lib/thread-scopes.ts` (+ `lib/__tests__/thread-scopes.test.ts`)
- `packages/app/src/modules/communication/services/thread-scopes.ts` (+ `services/__tests__/thread-scopes.test.ts`)
- `packages/app/src/modules/communication/README.md`
- `packages/app/.ai/qa/tests/communication/thread-scope-probe/probe.mjs`
- `packages/app/.ai/qa/tests/communication/ISSUE-1997-module-thread-reply-recipients.spec.ts`

## Open problems / next steps

- PR #1966 edits `commands/threads.ts`, `services/thread-scopes.ts` and the probe too; whichever merges second resolves
  the overlap (small, different hunks).
