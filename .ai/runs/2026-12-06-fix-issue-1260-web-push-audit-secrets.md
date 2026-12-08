# Run: fix #1260 — web_push keeps push endpoints and keys out of the audit log

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1260), skill `om-auto-fix-issue`.
- **Issue:** #1260 (bug, security, priority-medium, risk-low), opened by the owner.
- **Branch:** `fix/issue-1260-web-push-audit-secrets`.
- **Spec:** none needed (bug fix, `direct`); the web push spec (`.ai/specs/2026-12-02-vereino-web-push-notifications.md`) is unchanged.

## Goal

`web_push.subscriptions.upsert` and `web_push.subscriptions.remove` wrote their whole input (endpoint URL, `p256dh`
and `auth` keys) into `action_logs.command_payload`, because their `buildLog` set neither `replayable: false` nor a
redacted `redoInput`; the installed command bus then wraps `options.input` as the redo payload.

## Steps

1. Duplicate guard: no other queued/running run for #1260. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read `web_push/commands/subscriptions.ts` and the installed `command-bus.js` (`replayable === false` deletes
   `commandPayload`). Neither command is undoable, so dropping the redo input loses nothing.
3. Added `replayable: false` to both log builders (same pattern as `payments/commands/stripe-keys.ts`) and noted it in
   the file header.
4. Added the integration test `ISSUE-1260-web-push-audit-secrets`: the club administrator (platform role with
   `audit_logs.view_self`, member role with `web_push.use`) subscribes a device and removes it by endpoint; the entries
   read through the audit API show neither the endpoint, its path nor a key, and both rows found by the unencrypted
   `resource_id` have `command_payload is null`.

## Decisions

- `replayable: false` rather than a redacted `redoInput`: the commands are not undoable, so no redo input is needed.
- The audit API returns no `command_payload`, so the absence of the redo payload is checked in SQL by `resource_id`
  with `is null` only (lesson `action-log-columns-encrypted-at-rest`), never a text search over ciphertext.
- Out of scope (issue): cleaning rows already written — that needs the owner's yes; the device cap (#1236); the club
  export of the subscriptions table.

## Files changed

- `packages/app/src/modules/web_push/commands/subscriptions.ts`
- `packages/app/.ai/qa/tests/web_push/ISSUE-1260-web-push-audit-secrets.spec.ts`
- `.ai/runs/2026-12-06-fix-issue-1260-web-push-audit-secrets.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1260-web-push-audit-secrets` → `1 passed (1.5m)`.
- `yarn verify` → `[verify] all 26 step(s) passed`.
- `yarn guard` → no blocking findings.

## Open problems / next steps

- Entries written before this fix still hold the encrypted endpoint and keys; a one-off clean-up needs the owner's
  decision.
