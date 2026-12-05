---
title: "A command whose input carries a secret returns replayable: false, or the command bus stores the input in action_logs"
modules: ["payments", "platform"]
areas: ["module-data", "architecture"]
topics: ["secrets", "audit-log", "command-bus", "redo"]
---

# A command whose input carries a secret returns replayable: false, or the command bus stores the input in action_logs

**Context**: #1147 added `payments.stripe_keys.save`, the command that stores a club's Stripe keys. Reading the installed `CommandBus` (`@open-mercato/shared/dist/lib/commands/command-bus.js`, `logAction`) showed that, unless the log metadata says `replayable: false`, the bus wraps the raw command input as `{ __redoInput: input }` and writes it to `action_logs.command_payload` for a later redo, whatever `buildLog` returns as snapshots. The keys would have sat in the audit log of every save, encrypted at rest but readable by anyone with the audit view.

**Problem**: `buildLog`'s snapshots look like the whole audit entry, so a command that keeps secrets out of `snapshotBefore`/`snapshotAfter` seems safe. The redo input is added by the bus afterwards and is not visible in the command file.

**Rule**: A command whose input holds a secret (an API key, a password, a token) returns `replayable: false` from `buildLog` (or a redacted `redoInput`), keeps the secret out of both snapshots (store a mode, a last-four tail, a fingerprint), and sets `isUndoable: false` when undo would need the old secret. Its integration test reads the entries through the audit API (`actionLogs`, never SQL on the encrypted columns) and asserts that no part of the secret appears.

**Applies to**: `packages/app/src/modules/*/commands/*.ts` with secret input; `payments/commands/stripe-keys.ts`; `ISSUE-1147-club-stripe-keys`.
