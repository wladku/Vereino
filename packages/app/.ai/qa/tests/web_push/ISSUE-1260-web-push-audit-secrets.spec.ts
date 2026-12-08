import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { actionLogs, call, createClub } from '../_fixtures/club'
import { newDevice, startPushStub, subscribe } from '../_fixtures/web-push'

// ISSUE-1260 (web push spec REQ-WP01, REQ-WP03; #1260): the action-log entries of subscribing a device and removing it
// by endpoint carry no endpoint and no key. The entries are read through the audit API as their actor (the club
// administrator, whose platform role has `audit_logs.view_self`); the redo payload, which no audit route returns, is
// checked to be absent (`command_payload is null`) on the rows found by the unencrypted `resource_id` (lesson
// `action-log-columns-encrypted-at-rest`).
test.describe.configure({ timeout: 300_000 })

test('ISSUE-1260-web-push-audit-secrets subscribe and remove log no endpoint and no key', async ({ request }) => {
  const club = await createClub(request, 'issue-1260-web-push-audit')
  const stub = await startPushStub()
  try {
    const admin = club.adminToken
    const device = newDevice(stub, 'admin-laptop')
    const auth = device.auth.toString('base64url')
    const subscribed = await subscribe(request, admin, device)
    expect(subscribed.status, JSON.stringify(subscribed.body)).toBe(201)
    const removed = await call(request, 'DELETE', '/api/web_push/subscriptions', admin, {
      data: { endpoint: device.endpoint },
    })
    expect(removed.status, JSON.stringify(removed.body)).toBe(204)

    const entries = await actionLogs(request, admin, subscribed.id)
    expect(entries.map((entry) => entry.commandId).sort()).toEqual([
      'web_push.subscriptions.remove',
      'web_push.subscriptions.upsert',
    ])
    const visible = JSON.stringify(entries)
    for (const secret of [device.endpoint, device.path, device.p256dh, auth]) {
      expect(visible, `audit entries show ${secret}`).not.toContain(secret)
    }

    const rows = await withClient(async (client) => {
      const { rows } = await client.query<{ has_payload: boolean }>(
        `select command_payload is not null as has_payload from action_logs where resource_id = $1`,
        [subscribed.id],
      )
      return rows
    })
    expect(rows).toEqual([{ has_payload: false }, { has_payload: false }])
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
