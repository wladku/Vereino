import { randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, createClub } from '../_fixtures/club'
import { newDevice, payloadsFor, pushClubFor, startPushStub, subscribe, type PushStub } from '../_fixtures/web-push'

// #1365 (web push spec API → clicks, REQ-WP07 click-through metric; E38-S06): the service worker's report of a
// tap on a push. The caller's own delivery row gets `clicked_at` once (a repeat keeps the first time); another user's
// row in the same club, an unknown id and a body without a valid `deliveryId` answer 404 `delivery_not_found`; no
// session answers 401. (Club B ids: `ISSUE-628-cross-club-isolation` with `inventory/web_push.json`.)
test.describe.configure({ timeout: 480_000 })

/** A test push to a new device of the user; returns the delivery row id once the stub received it. */
async function deliveredTestPush(request: APIRequestContext, stub: PushStub, token: string, name: string) {
  const device = newDevice(stub, name)
  const subscribed = await subscribe(request, token, device)
  const sent = await call<{ id?: string }>(request, 'POST', '/api/web_push/test', token, {
    data: { subscriptionId: subscribed.id },
  })
  expect(sent.status, JSON.stringify(sent.body)).toBe(202)
  await expect.poll(() => payloadsFor(stub, device).length, { timeout: 30_000 }).toBe(1)
  const deliveryId = String(sent.body?.id)
  // The pushed payload names the same row the service worker reports back.
  expect(payloadsFor(stub, device)[0]?.id).toBe(deliveryId)
  return deliveryId
}

async function clickedAt(deliveryId: string): Promise<Date | null> {
  return withClient(async (client) => {
    const rows = await client.query<{ clicked_at: Date | null }>(
      'select clicked_at from web_push_deliveries where id = $1',
      [deliveryId],
    )
    expect(rows.rowCount).toBe(1)
    return rows.rows[0]?.clicked_at ?? null
  })
}

test('ISSUE-1365-web-push-clicks a tap on a push is recorded once, only on the caller’s own row', async ({
  request,
  playwright,
}) => {
  const club = await createClub(request, 'issue-1365-web-push-clicks')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const anna = push.guardian.token
    const tomasz = push.coach.token
    const annaDelivery = await deliveredTestPush(request, stub, anna, 'anna-phone')
    const tomaszDelivery = await deliveredTestPush(request, stub, tomasz, 'tomasz-phone')
    expect(await clickedAt(annaDelivery)).toBeNull()

    // 1. The guardian's own delivery: 204 and `clicked_at` set.
    const first = await call(request, 'POST', '/api/web_push/clicks', anna, { data: { deliveryId: annaDelivery } })
    expect(first.status, JSON.stringify(first.body)).toBe(204)
    const firstClick = await clickedAt(annaDelivery)
    expect(firstClick).toBeInstanceOf(Date)

    // 2. A second tap on the same push: 204, the first time kept.
    const second = await call(request, 'POST', '/api/web_push/clicks', anna, { data: { deliveryId: annaDelivery } })
    expect(second.status, JSON.stringify(second.body)).toBe(204)
    expect((await clickedAt(annaDelivery))?.getTime()).toBe(firstClick?.getTime())

    // 3. Another user's delivery in the same club, an unknown id, a body without a valid id: 404 `delivery_not_found`.
    for (const data of [{ deliveryId: tomaszDelivery }, { deliveryId: randomUUID() }, { deliveryId: 'nope' }, {}]) {
      const refused = await call<{ code?: string }>(request, 'POST', '/api/web_push/clicks', anna, { data })
      expect(refused.status, JSON.stringify(data)).toBe(404)
      expect(refused.body?.code).toBe('delivery_not_found')
    }
    expect(await clickedAt(tomaszDelivery)).toBeNull()

    // 4. No session: 401, nothing recorded. A fresh context: the shared one keeps the cookies of earlier sign-ins
    // (lesson `sessionless-tests-new-request-context`).
    const guest = await playwright.request.newContext({ baseURL: process.env.BASE_URL || 'http://localhost:3000' })
    try {
      const anonymous = await guest.post('/api/web_push/clicks', { data: { deliveryId: tomaszDelivery } })
      expect(anonymous.status()).toBe(401)
    } finally {
      await guest.dispose()
    }
    expect(await clickedAt(tomaszDelivery)).toBeNull()
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
