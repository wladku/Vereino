// Decrypted action-log rows (#1664). `command_payload` (the redo input) is returned by no audit route, and it and the
// other columns below are encrypted at rest, so a test that must prove what a command stored reads the rows by the
// unencrypted `tenant_id`/`resource_id` and decrypts them here with the tenant's key, resolved by the platform KMS from
// the same environment the app runs with (the derived-key fallback of the ephemeral app, or its key store). Never a
// SQL filter or `LIKE` on an encrypted column (lesson `action-log-columns-encrypted-at-rest`).
import { decryptWithAesGcm } from '@open-mercato/shared/lib/encryption/aes'
import { createKmsService } from '@open-mercato/shared/lib/encryption/kms'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'

export type DecryptedActionLog = {
  id: string
  resourceId: string | null
  commandId: unknown
  commandPayload: unknown
  snapshotBefore: unknown
  snapshotAfter: unknown
  context: unknown
  undoToken: string | null
}

type RawRow = {
  id: string
  resource_id: string | null
  command_id: unknown
  command_payload: unknown
  snapshot_before: unknown
  snapshot_after: unknown
  context_json: unknown
  undo_token: string | null
}

/** One stored value in clear: a `v1` ciphertext decrypted and parsed, anything else as stored. */
function reveal(value: unknown, key: string | null): unknown {
  if (typeof value !== 'string' || !key) return value
  const clear = decryptWithAesGcm(value, key)
  if (clear === null) return value
  try {
    return JSON.parse(clear) as unknown
  } catch {
    return clear
  }
}

/**
 * Every action-log row of `tenantId` (optionally only those of `resourceId`), oldest first, with the encrypted columns
 * decrypted.
 */
export async function decryptedActionLogs(tenantId: string, resourceId?: string): Promise<DecryptedActionLog[]> {
  const dek = await createKmsService().getTenantDek(tenantId)
  const key = dek?.key ?? null
  const rows = await withClient(async (client) => {
    const result = await client.query<RawRow>(
      `select id, resource_id, command_id, command_payload, snapshot_before, snapshot_after, context_json, undo_token
         from action_logs
        where tenant_id = $1 and ($2::text is null or resource_id = $2)
        order by created_at, id`,
      [tenantId, resourceId ?? null],
    )
    return result.rows
  })
  return rows.map((row) => ({
    id: row.id,
    resourceId: row.resource_id,
    commandId: reveal(row.command_id, key),
    commandPayload: reveal(row.command_payload, key),
    snapshotBefore: reveal(row.snapshot_before, key),
    snapshotAfter: reveal(row.snapshot_after, key),
    context: reveal(row.context_json, key),
    undoToken: row.undo_token,
  }))
}
