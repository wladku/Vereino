---
title: "fix(entities): rotate-encryption-key does not re-seal integration credentials"
status: fixed-upstream
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/pull/11818"
found: 2026-12-16
open_mercato_version: 0.10.1
---

## Upstream evidence

Already fixed on upstream `main`; nothing to file. Checked at `dfb5dded5` (2026-12-16).

- In the installed 0.10.1, `entities rotate-encryption-key` walks the encryption-map columns only. Integration
  credentials (for example a club's Stripe keys) are sealed with the tenant DEK a second time inside the
  `integration_credentials.credentials` value (`integrations/lib/credentials-service.ts`), so a DEK rotation leaves the
  inner blob under the old key and it becomes unreadable (DD-K02 of
  `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`).
- Fixed by #11818 ("fix(encryption): complete tenant and system key rotation", closes #11662, merged 2026-12-07):
  "Rotate stock mapped rows, including both layers of integration credentials". On `main`,
  `packages/core/src/modules/entities/cli.ts` calls `rotateIntegrationCredentialEnvelope`
  (`entities/lib/rotate-integration-credentials.ts`) for `integrations:integration_credentials.credentials`.
- Not in a stable release yet: npm `latest` is 0.10.1 (2026-11-25); the fix ships in the 0.11 line (`develop` builds
  0.11.1-develop.*).

Duplicate search (2026-12-16, `gh search issues --repo open-mercato/open-mercato --include-prs`): "rotate integration
credentials", "integration_credentials rotation", "encryption key rotation" → #11818 (merged), #11662 (its issue).
Related: open #12545 (rotate organization-less audit rows).

## Vereino workaround

`docs/ops/key-store.md` (rotation table) and `docs/compliance/key-inventory.md` (tenant DEK row): after a DEK rotation
the club's integration credentials are entered again. At the platform upgrade that includes #11818, drop "integration
credentials need re-entry" from both rows and check the rotation runbook against the new command output.

## Text to file

Nothing to file: fixed upstream by #11818.

## Upgrade check

Released in Open Mercato 0.11.0 (`entities/cli.ts:958-965`, `lib/rotate-integration-credentials.ts`); the two doc rows were updated in #1930.
