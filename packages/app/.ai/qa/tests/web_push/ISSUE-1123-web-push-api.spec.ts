import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, createClub } from '../_fixtures/club'
import { uiTextIn } from '../_fixtures/ui-text'
import { newDevice, payloadsFor, pushClubFor, setPreferences, startPushStub, subscribe } from '../_fixtures/web-push'

// TEST-WP01 (web push spec REQ-WP01, REQ-WP03, REQ-WP04, REQ-WP08, REQ-WP13; #1123): the own-device routes. Subscribe is
// an upsert by endpoint (201, then 200 with the same id), a shared family phone's endpoint moves to the user who
// subscribes it, a non-allow-listed host and malformed keys are refused, another user's device answers 404, the test
// push arrives decrypted with its fixed text and is limited to one a minute, preferences carry an optimistic lock, and
// a deleted user's rows are gone. (Club B ids: `ISSUE-628-cross-club-isolation` with `inventory/web_push.json`.)
test.describe.configure({ timeout: 480_000 })

test('ISSUE-1123-web-push-01 devices, preferences, test push and user deletion', async ({ request }) => {
  const club = await createClub(request, 'issue-1123-web-push-01')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const anna = push.guardian.token
    const tomasz = push.coach.token
    const config = await call<{ available?: boolean; publicKey?: string; categories?: string[] }>(
      request,
      'GET',
      '/api/web_push/config',
      anna,
    )
    // Phase 2 (#1124) shows messages and attendance too, phase 3 (#1125) reminders; lifts only while the club has lifts
    // on (off here).
    expect(config.body).toMatchObject({ available: true })
    expect(config.body?.categories).toEqual(['session_changes', 'messages', 'attendance', 'reminders'])
    expect(Buffer.from(String(config.body?.publicKey), 'base64url')).toHaveLength(65)

    // Subscribe, then the same endpoint again (app start): one row, confirmed.
    const phone = newDevice(stub, 'anna-phone')
    const first = await subscribe(request, anna, phone)
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    const again = await subscribe(request, anna, phone)
    expect(again.status).toBe(200)
    expect(again.id).toBe(first.id)
    const list = await call<{ items: { id: string; deviceLabel: string }[]; total: number }>(
      request,
      'GET',
      '/api/web_push/subscriptions',
      anna,
    )
    expect(list.body?.total).toBe(1)

    // Refusals: a host outside the push-service list, keys of the wrong length.
    const evil = await call<{ code?: string }>(request, 'POST', '/api/web_push/subscriptions', anna, {
      data: {
        endpoint: 'https://evil.example.org/push',
        keys: { p256dh: phone.p256dh, auth: phone.auth.toString('base64url') },
      },
    })
    expect(evil.status).toBe(400)
    expect(evil.body?.code).toBe('endpoint_not_allowed')
    const broken = await call<{ code?: string }>(request, 'POST', '/api/web_push/subscriptions', anna, {
      data: { endpoint: phone.endpoint, keys: { p256dh: 'AAAA', auth: 'BBBB' } },
    })
    expect(broken.status).toBe(400)
    expect(broken.body?.code).toBe('invalid_subscription')

    // The test push: decrypted with the device's own keys, the fixed text; a second one within a minute is refused.
    const test1 = await call<{ id?: string }>(request, 'POST', '/api/web_push/test', anna, {
      data: { subscriptionId: first.id },
    })
    expect(test1.status, JSON.stringify(test1.body)).toBe(202)
    await expect.poll(() => payloadsFor(stub, phone).length, { timeout: 30_000 }).toBe(1)
    expect(payloadsFor(stub, phone)[0]).toMatchObject({
      v: 1,
      category: 'test',
      body: uiTextIn('pl', 'web_push.push.test.body'),
    })
    const headers = stub.forPath(phone.path)[0]?.headers
    expect(String(headers?.authorization)).toMatch(/^vapid t=.+, k=.+/)
    expect(headers?.['content-encoding']).toBe('aes128gcm')
    const test2 = await call<{ code?: string }>(request, 'POST', '/api/web_push/test', anna, {
      data: { subscriptionId: first.id },
    })
    expect(test2.status).toBe(429)
    expect(test2.body?.code).toBe('test_rate_limited')

    // Another user's device: 404 for delete and test.
    const foreignDelete = await call(request, 'DELETE', `/api/web_push/subscriptions/${first.id}`, tomasz)
    expect(foreignDelete.status).toBe(404)
    const foreignTest = await call(request, 'POST', '/api/web_push/test', tomasz, {
      data: { subscriptionId: first.id },
    })
    expect(foreignTest.status).toBe(404)

    // A shared family phone: the coach subscribes the same endpoint — the device moves to him.
    const moved = await subscribe(request, tomasz, phone)
    expect(moved.status).toBe(200)
    expect(moved.id).toBe(first.id)
    const annaAfter = await call<{ total: number }>(request, 'GET', '/api/web_push/subscriptions', anna)
    expect(annaAfter.body?.total).toBe(0)
    const removed = await call(request, 'DELETE', '/api/web_push/subscriptions', tomasz, {
      data: { endpoint: phone.endpoint },
    })
    expect(removed.status).toBe(204)
    expect((await call<{ total: number }>(request, 'GET', '/api/web_push/subscriptions', tomasz)).body?.total).toBe(0)

    // Preferences: defaults, a save, a stale save (409), an unknown category or a bad window (400).
    const defaults = await call<{
      categories: Record<string, boolean>
      quietEnabled: boolean
      quietStart: string
      quietEnd: string
      updatedAt: string | null
    }>(request, 'GET', '/api/web_push/preferences', anna)
    expect(defaults.body).toMatchObject({ quietEnabled: true, quietStart: '21:00', quietEnd: '07:00' })
    expect(Object.values(defaults.body?.categories ?? {}).every(Boolean)).toBe(true)
    const saved = await setPreferences(request, anna, {
      quietStart: '22:00',
      quietEnd: '06:30',
      categories: { messages: false },
    })
    const stale = await call<{ code?: string }>(request, 'PUT', '/api/web_push/preferences', anna, {
      data: { updatedAt: defaults.body?.updatedAt ?? '2020-01-01T00:00:00.000Z', quietEnabled: false },
    })
    expect(stale.status).toBe(409)
    expect(stale.body?.code).toBe('push_preferences_conflict')
    const current = (saved.body as { updatedAt?: string } | null)?.updatedAt
    const unknown = await call(request, 'PUT', '/api/web_push/preferences', anna, {
      data: { updatedAt: current, categories: { duties: true } },
    })
    expect(unknown.status).toBe(400)
    const equal = await call(request, 'PUT', '/api/web_push/preferences', anna, {
      data: { updatedAt: current, quietStart: '08:00', quietEnd: '08:00' },
    })
    expect(equal.status).toBe(400)

    // A deleted user's devices and preferences are gone (REQ-WP13).
    await subscribe(request, anna, newDevice(stub, 'anna-tablet'))
    const deleted = await call(request, 'DELETE', `/api/auth/users?id=${push.guardian.userId}`, club.superToken)
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
    await expect
      .poll(
        () =>
          withClient(async (client) => {
            const rows = await client.query<{ count: string }>(
              `select (select count(*) from web_push_subscriptions where user_id = $1)
                    + (select count(*) from web_push_preferences where user_id = $1)
                    + (select count(*) from web_push_deliveries where user_id = $1) as count`,
              [push.guardian.userId],
            )
            return Number(rows.rows[0]?.count)
          }),
        { timeout: 60_000 },
      )
      .toBe(0)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
