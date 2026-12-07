# Run: #1287 — one-off clean-up of push endpoints and keys in old audit entries

- **Goal and trigger:** cezar `vereino-issue` run (label `cezar` on #1287): a one-off CLI command that clears the stored
  command payload (endpoint, `p256dh`, `auth`) of the subscribe/remove action-log entries written before #1271. Owner
  approval of the data deletion: #1260 (2026-12-07).
- **Spec / issue / branch:** web push spec (`.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md`);
  #1287 (after #1260 / PR #1271); `fix/issue-1287-web-push-audit-cleanup`.

## Steps

1. Duplicate guard: no other queued or running run for 1287.
2. #1271 was still open. The first session stopped without claiming and commented on the issue; the user then told
   the run to continue autonomously, so it claimed the issue and built the command on `main`, with the PR stating that
   it merges after #1271 and runs only where #1271 is deployed.
3. Read `web_push/commands/subscriptions.ts` and the installed command bus: the input lands only in `command_payload`
   (redo envelope); snapshots and context carry no endpoint or key. The command ids are `web_push.subscriptions.upsert`
   and `web_push.subscriptions.remove` (the issue says "subscribe"); both, and nothing else, write
   `resource_kind = 'web_push.subscription'`.
4. Added `web_push/services/audit-cleanup.ts` and the CLI `web_push audit-cleanup [--apply]` (dry run by default, counts
   only, idempotent), `docs/ops/web-push.md` section, the system-scope note in `AGENTS.md`, the spec changelog file and
   integration test `ISSUE-1287-web-push-audit-cleanup`.

## Decisions

- Match by the unencrypted `resource_kind` only and write a null through MikroORM's `ActionLog` entity
  (`em.count` / `em.nativeUpdate`): `command_id` and `command_payload` are encrypted at rest, so no filter on them
  (lesson `action-log-columns-encrypted-at-rest`); clearing needs no decryption and no tenant key.
- Across all tenants in one statement: the owner's decision covers every entry on each environment, the command is
  shell only, reads no row content and prints counts only. Recorded as an approved system-scope exception in
  `AGENTS.md`, citing #1260.
- The test writes the old payload as plain JSON (after a real subscribe and remove), so the "before" check that the row
  holds the endpoint is a real text match and the "after" check that it does not is not vacuous; works with or without
  #1271 merged.
- Global counts are asserted as lower bounds (other tests share the database); exact checks are on the test's own rows.

## Files changed

- `packages/app/src/modules/web_push/services/audit-cleanup.ts` (new)
- `packages/app/src/modules/web_push/cli.ts`
- `packages/app/.ai/qa/tests/web_push/ISSUE-1287-web-push-audit-cleanup.spec.ts` (new)
- `docs/ops/web-push.md`
- `AGENTS.md`
- `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-07-issue-1287-audit-cleanup.md`
- this log

## Commands and results

- `yarn generate` → ok; `yarn typecheck` → no errors.
- `yarn test:integration:vereino --filter ISSUE-1287-web-push-audit-cleanup` → `1 passed (1.8m)`.
- `yarn verify` → first run failed at `format:check` (new files not formatted); `yarn format`, then
  `yarn verify --from format:check` → `[verify] all 20 step(s) passed` (the format change was whitespace only).
- `yarn guard` → no blocking findings; one warning: `AGENTS.md` agent rule file changed (the system-scope note).

## Open problems / next steps

- Merge only after #1271; the owner runs `yarn mercato web_push audit-cleanup` (then `--apply`) on staging and
  production after a release containing both. Agents never run it against a real or dev database.
