import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, createClub } from '../_fixtures/club'
import {
  deliveriesOf,
  newDevice,
  pushClubFor,
  startPushStub,
  subscribe,
  subscriptionExists,
} from '../_fixtures/web-push'

// TEST-WP-1236 (security report M-7, #1236; web push spec REQ-WP01, REQ-WP03, REQ-WP10): one user keeps at most 10
// devices — the eleventh subscribe deletes the device confirmed longest ago, never the new one, and a confirm of a known
// endpoint drops nothing; a key that is not a point on the curve is refused at subscribe; a stored device whose key no
// push can use is deleted at its first send, as for 404/410, instead of staying until the 60-day cleanup.
test.describe.configure({ timeout: 480_000 })

type DeviceList = { items: { id: string }[]; total: number }

test('ISSUE-1236-web-push-01 device limit per user and dead keys', async ({ request }) => {
  const club = await createClub(request, 'issue-1236-web-push-01')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const anna = push.guardian.token
    const devices = Array.from({ length: 10 }, (_, i) => newDevice(stub, `anna-${String(i)}`))
    const ids: string[] = []
    for (const device of devices) {
      const result = await subscribe(request, anna, device)
      expect(result.status, JSON.stringify(result.body)).toBe(201)
      ids.push(result.id)
    }
    // anna-0 is re-confirmed (app start), so anna-1 is now the device confirmed longest ago.
    expect((await subscribe(request, anna, devices[0])).status).toBe(200)
    const listed = await call<DeviceList>(request, 'GET', '/api/web_push/subscriptions', anna)
    expect(listed.body?.total).toBe(10)

    const eleventh = await subscribe(request, anna, newDevice(stub, 'anna-10'))
    expect(eleventh.status, JSON.stringify(eleventh.body)).toBe(201)
    const after = await call<DeviceList>(request, 'GET', '/api/web_push/subscriptions', anna)
    expect(after.body?.total).toBe(10)
    const kept = new Set(after.body?.items.map((item) => item.id))
    expect(kept.has(eleventh.id)).toBe(true)
    expect(kept.has(ids[0])).toBe(true)
    expect(kept.has(ids[1])).toBe(false)
    expect(await subscriptionExists(ids[1])).toBe(false)

    // Another user's devices are not counted against Anna's.
    const coach = await subscribe(request, push.coach.token, newDevice(stub, 'coach-phone'))
    expect(coach.status).toBe(201)
    expect((await call<DeviceList>(request, 'GET', '/api/web_push/subscriptions', anna)).body?.total).toBe(10)

    // A 65-byte key that starts like a P-256 point but is not on the curve is refused.
    const offCurve = Buffer.alloc(65, 0x01)
    offCurve[0] = 0x04
    const refused = await call<{ code?: string }>(request, 'POST', '/api/web_push/subscriptions', anna, {
      data: {
        endpoint: newDevice(stub, 'anna-off-curve').endpoint,
        keys: { p256dh: offCurve.toString('base64url'), auth: devices[0].auth.toString('base64url') },
      },
    })
    expect(refused.status).toBe(400)
    expect(refused.body?.code).toBe('invalid_subscription')

    // A device stored before the check with such a key: its first send deletes it and settles the push `gone`, and
    // nothing reaches the push service.
    const legacy = ids[2]
    await withClient((client) =>
      client.query('update web_push_subscriptions set p256dh = $2 where id = $1', [
        legacy,
        offCurve.toString('base64url'),
      ]),
    )
    const sent = await call<{ id?: string }>(request, 'POST', '/api/web_push/test', anna, {
      data: { subscriptionId: legacy },
    })
    expect(sent.status, JSON.stringify(sent.body)).toBe(202)
    await expect.poll(() => subscriptionExists(legacy), { timeout: 60_000 }).toBe(false)
    const settled = await deliveriesOf(legacy)
    expect(settled.map((row) => row.status)).toEqual(['gone'])
    expect(stub.forPath(devices[2].path)).toHaveLength(0)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
