# Run: PR #2065 — failed `integration (shard 1/12)` on the undici 7.30.5 bump

- **Trigger:** cezar `vereino-pr` run `ac7b86c7-8e14-40be-9195-152b4e0eb44f`, 2026-12-28, `om-auto-fix-pr 2065`.
- **PR:** #2065 (Renovate, `chore(deps): update dependency undici to v7.30.5`), branch `renovate/undici-7.x` (worked on a
  detached HEAD at `origin/renovate/undici-7.x`, pushed with `git push origin HEAD:renovate/undici-7.x`).

## Steps
1. Duplicate guard (`/api/v1/runs`): no other queued or running run for 2065; this run is the only one.
2. PR is not from a fork (`isCrossRepository: false`). Claimed it: assignee, `in-progress`, `🤖` comment.
3. Base: `git merge origin/main` said "Already up to date", so there was nothing to merge.
4. Failed check `integration (shard 1/12)` (run 52219341261, job 161488862614): 57 passed, 12 failed. Tests 1–5 passed.
   At 06:25:30Z one Vault call timed out (`VaultRequestTimeoutError: Vault request timed out after 3000ms`, "Failed to
   store tenant DEK in Vault"). The app then marked the KMS unhealthy (`OM_ENCRYPTION_UNAVAILABLE_POLICY=reject`). For the
   next ~30 s, `POST /api/directory/tenants` answered 503 (`key-store-guard`: "Refused a write of encrypted fields while
   no data-encryption key is reachable") and the admin sign-in answered 401. Every test that started in that window
   failed in under a second, together with its retry (ISSUE-1331, ISSUE-1907, TEST-007 ×3, TEST-A10, TEST-AD10,
   TEST-AN13, TEST-CS04, TEST-FI01, TEST-G03, TEST-SZ03). Vault worked again afterwards (DEKs stored at 06:29Z and
   06:35Z), and the rest of the shard passed.
5. What the PR changes: undici 7 is used only by `@ai-sdk/provider-utils` and `@newrelic/security-agent`. The installed
   copies of 7.30.5 sit under `@newrelic/security-agent`, `@ai-sdk/azure` and `@ai-sdk/deepseek`. The app's own undici is
   8.14.1, and the Vault KMS client uses global `fetch`. The bump is not on the Vault path.
6. Local check: `yarn test:integration:vereino --filter ISSUE-1331` → 5 passed (3.2m), exit 0. That covers the first
   failed spec (`activities/ISSUE-1331-club-event-phone-required-fields`).

## Decisions
- **Infrastructure flake, not a code defect:** one slow Vault answer on the runner turns encryption off for 30 s.
  `scripts/vereino-boot-env.mjs` documents this, and the ephemeral run sets `VAULT_REQUEST_TIMEOUT_MS=3000`. No test
  was weakened or skipped.
- **Push this run log instead of only rerunning the job:** the repository requires the run log to be committed. The push
  starts a fresh full CI run.

## Files changed
- `.ai/runs/2026-12-28-pr-2065-shard-1-vault-stall.md` (this log).

## Open problems / next steps
- The new CI run must go green. If shard 1 fails again with the same Vault stall, open a CI issue about the ephemeral
  key store's timeout or a faster recovery. No such issue exists yet; this is the first time it was seen.
