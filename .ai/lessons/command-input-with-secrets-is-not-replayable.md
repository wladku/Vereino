---
title: "A command whose input carries a secret or personal data returns replayable: false or a redo projection, or the command bus stores the input in action_logs"
modules: ["payments", "web_push", "people", "platform"]
areas: ["module-data", "architecture"]
topics: ["secrets", "personal-data", "erasure", "audit-log", "command-bus", "redo"]
---

# A command whose input carries a secret or personal data returns replayable: false or a redo projection, or the command bus stores the input in action_logs

**Context**: #1147 added `payments.stripe_keys.save`, the command that stores a club's Stripe keys. Reading the installed `CommandBus` (`@open-mercato/shared/dist/lib/commands/command-bus.js`, `logAction`) showed that, unless the log metadata says `replayable: false`, the bus wraps the raw command input as `{ __redoInput: input }` and writes it to `action_logs.command_payload` for a later redo, whatever `buildLog` returns as snapshots. The keys would have sat in the audit log of every save, encrypted at rest but readable by anyone with the audit view. The same happened to push endpoints and keys (#1260), and to people's names, birth dates, PESEL, contact data and the typed last name of an anonymisation (#1664): an erasure clears the person's row, never those audit rows.

**Problem**: `buildLog`'s snapshots look like the whole audit entry, so a command that keeps secrets out of `snapshotBefore`/`snapshotAfter` seems safe. The redo input is added by the bus afterwards and is not visible in the command file. `replayable: false` also drops the undo token, so it is no fix for an undoable command; and a bare `redoInput` projection breaks a redo that replays `execute(__redoInput)`.

**Rule**: A command whose input holds a secret, personal data or free text about a person returns, from `buildLog`, `replayable: false` when it is not undoable, or `redoInput` with ids only plus a `redo` handler that rebuilds the input from `logEntry.snapshotAfter` when it is undoable (`people/lib/audit-redo.ts`, `people.persons.update`). It keeps secrets out of both snapshots (a mode, a last-four tail, a fingerprint) and sets `isUndoable: false` when undo would need the old secret. Its integration test proves the stored redo input: `command_payload is null` for `replayable: false`, or the exact decrypted payload (`_fixtures/action-log-rows.ts`, `ISSUE-1664-anonymization-audit-personal-data`). Promoted to `AGENTS.md` (Never) after the third occurrence. Snapshots still hold old values (people life-cycle spec V-L03) until the platform's subject strip (`ActionLogService.stripForResources`, Open Mercato #12304) is installed.

**Applies to**: `packages/app/src/modules/*/commands/*.ts` with secret or personal input; `payments/commands/stripe-keys.ts`; `web_push/commands/subscriptions.ts`; `people/commands/*.ts`; `ISSUE-1147-club-stripe-keys`, `ISSUE-1260-web-push-audit-secrets`, `ISSUE-1664-anonymization-audit-personal-data`.
