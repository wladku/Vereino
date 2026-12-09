import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createClub, createSecondOrganization, mercato } from '../_fixtures/club'
import { newDevice, setPreferences, startPushStub, subscribe } from '../_fixtures/web-push'

// ISSUE-1367 (web push spec *Users, permissions and scope*, operator row; #1367): `web_push status --tenant --org`
// prints the push counts of one club — subscriptions confirmed and unconfirmed over 60 days, preference rows, delivery
// rows of the last 7 days by state — and whether push is available. It counts only that club (a second organization of
// the same tenant with its own device changes nothing), prints no endpoint, key or id, and is refused without both
// options. The delivery rows are written straight into the table (a send is not what this test is about).
test.describe.configure({ timeout: 300_000 })

type Report = {
  push: { available: boolean; reason: string | null }
  subscriptions: { confirmed: number; unconfirmed: number }
  preferences: number
  deliveries: Record<string, number>
}

test('ISSUE-1367-web-push-status prints the counts of one club', async ({ request }) => {
  const club = await createClub(request, 'issue-1367-web-push-status')
  const stub = await startPushStub()
  try {
    const scope = { tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId }
    const admin = club.adminToken
    const laptop = newDevice(stub, 'admin-laptop')
    const phone = newDevice(stub, 'admin-phone')
    const fresh = await subscribe(request, admin, laptop)
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(201)
    const old = await subscribe(request, admin, phone)
    expect(old.status, JSON.stringify(old.body)).toBe(201)
    await setPreferences(request, admin, { quietEnabled: false })

    const second = await createSecondOrganization(request, club)
    const other = await subscribe(request, second.adminToken, newDevice(stub, 'second-club'))
    expect(other.status, JSON.stringify(other.body)).toBe(201)
    await setPreferences(request, second.adminToken, { quietEnabled: false })

    await withClient(async (client) => {
      await client.query(`update web_push_subscriptions set confirmed_at = now() - interval '61 days' where id = $1`, [
        old.id,
      ])
      const rows: Array<[string, string, string, string]> = [
        [scope.organizationId, fresh.id, 'sent', '1 day'],
        [scope.organizationId, fresh.id, 'sent', '2 days'],
        [scope.organizationId, fresh.id, 'failed', '3 days'],
        [scope.organizationId, old.id, 'skipped_read', '1 hour'],
        [scope.organizationId, fresh.id, 'queued', '1 minute'],
        [scope.organizationId, fresh.id, 'sent', '10 days'],
        [second.organizationId, other.id, 'sent', '1 day'],
      ]
      for (const [organizationId, subscriptionId, status, age] of rows) {
        await client.query(
          `insert into web_push_deliveries (organization_id, tenant_id, created_at, updated_at, subscription_id,
             user_id, category, payload, status, not_before, expires_at)
           select $1, $2, now() - $5::interval, now(), $3, s.user_id, 'messages', '{}', $4, now(), now() + interval '1 hour'
             from web_push_subscriptions s where s.id = $3`,
          [organizationId, scope.tenantId, subscriptionId, status, age],
        )
      }
    })

    const args = ['web_push', 'status', '--tenant', scope.tenantId, '--org', scope.organizationId]
    const report = mercato(args) as Report
    expect(Object.keys(report).sort()).toEqual(['deliveries', 'preferences', 'push', 'subscriptions'])
    expect(typeof report.push.available).toBe('boolean')
    expect(report.subscriptions).toEqual({ confirmed: 1, unconfirmed: 1 })
    expect(report.preferences).toBe(1)
    expect(report.deliveries).toEqual({
      days: 7,
      queued: 1,
      sent: 2,
      gone: 0,
      failed: 1,
      skipped_read: 1,
      skipped_stale: 0,
      skipped_category: 0,
      collapsed: 0,
    })

    const printed = JSON.stringify(report)
    const hidden = [
      scope.tenantId,
      scope.organizationId,
      club.adminUserId,
      fresh.id,
      old.id,
      laptop.endpoint,
      laptop.path,
      laptop.p256dh,
      laptop.auth.toString('base64url'),
    ]
    for (const value of hidden) expect(printed, `status shows ${value}`).not.toContain(value)

    const off = mercato(args, { VEREINO_WEB_PUSH: 'off' }) as Report
    expect(off.push).toEqual({ available: false, reason: 'switched_off' })

    expect(() => mercato(['web_push', 'status'])).toThrow(/exited 1/)
    expect(() => mercato(['web_push', 'status', '--tenant', scope.tenantId])).toThrow(/exited 1/)
    expect(() => mercato(['web_push', 'status', '--org', scope.organizationId])).toThrow(/exited 1/)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
