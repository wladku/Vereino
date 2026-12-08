import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { actionLogs, call, createClub, mercato } from '../_fixtures/club'
import { newDevice, startPushStub, subscribe } from '../_fixtures/web-push'

// ISSUE-1287 (owner decision on #1260; #1287): the one-off `web_push audit-cleanup` clears the stored command payload
// of the action-log entries of subscribing and removing a device written before #1271, and keeps the entries. The
// test subscribes and removes a device, then gives both entries the payload an old entry held (the command input with
// the endpoint and the keys; written as plain JSON, so its presence in the row is a real text match, not a search over
// ciphertext — lesson `action-log-columns-encrypted-at-rest`). A dry run changes nothing and prints counts only;
// `--apply` clears both payloads; a second `--apply` keeps them cleared. The entries are still read through the audit
// API by their actor, and neither they nor the stored rows show the endpoint, its path or a key.
test.describe.configure({ timeout: 300_000 })

type Report = { mode: string; entries: number; withPayload: number; cleared: number }

test('ISSUE-1287-web-push-audit-cleanup clears old endpoints and keys and keeps the entries', async ({ request }) => {
  const club = await createClub(request, 'issue-1287-web-push-audit-cleanup')
  const stub = await startPushStub()
  try {
    const admin = club.adminToken
    const device = newDevice(stub, 'admin-laptop')
    const auth = device.auth.toString('base64url')
    const secrets = [device.endpoint, device.path, device.p256dh, auth]
    const subscribed = await subscribe(request, admin, device)
    expect(subscribed.status, JSON.stringify(subscribed.body)).toBe(201)
    const removed = await call(request, 'DELETE', '/api/web_push/subscriptions', admin, {
      data: { endpoint: device.endpoint },
    })
    expect(removed.status, JSON.stringify(removed.body)).toBe(204)

    const oldPayload = JSON.stringify({ input: { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth } } })
    const rowsText = () =>
      withClient(async (client) => {
        const { rows } = await client.query<{ row_text: string; has_payload: boolean }>(
          `select a::text as row_text, a.command_payload is not null as has_payload
             from action_logs a where a.resource_id = $1 order by a.created_at`,
          [subscribed.id],
        )
        return rows
      })
    await withClient((client) =>
      client.query(`update action_logs set command_payload = $2::jsonb where resource_id = $1`, [
        subscribed.id,
        oldPayload,
      ]),
    )
    const before = await rowsText()
    expect(before).toHaveLength(2)
    for (const row of before) expect(row.row_text).toContain(device.endpoint)

    const dryRun = mercato(['web_push', 'audit-cleanup']) as Report
    expect(dryRun.mode).toBe('dry-run')
    expect(dryRun.cleared).toBe(0)
    expect(dryRun.withPayload).toBeGreaterThanOrEqual(2)
    expect(dryRun.entries).toBeGreaterThanOrEqual(dryRun.withPayload)
    expect(Object.keys(dryRun).sort()).toEqual(['cleared', 'entries', 'mode', 'withPayload'])
    expect((await rowsText()).map((row) => row.has_payload)).toEqual([true, true])

    const applied = mercato(['web_push', 'audit-cleanup', '--apply']) as Report
    expect(applied.mode).toBe('apply')
    expect(applied.cleared).toBeGreaterThanOrEqual(2)
    const again = mercato(['web_push', 'audit-cleanup', '--apply']) as Report
    expect(again.mode).toBe('apply')

    const after = await rowsText()
    expect(after.map((row) => row.has_payload)).toEqual([false, false])
    for (const row of after) {
      for (const secret of secrets) expect(row.row_text, `stored entry shows ${secret}`).not.toContain(secret)
    }

    const entries = await actionLogs(request, admin, subscribed.id)
    expect(entries.map((entry) => entry.commandId).sort()).toEqual([
      'web_push.subscriptions.remove',
      'web_push.subscriptions.upsert',
    ])
    const visible = JSON.stringify(entries)
    for (const secret of secrets) expect(visible, `audit entries show ${secret}`).not.toContain(secret)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
