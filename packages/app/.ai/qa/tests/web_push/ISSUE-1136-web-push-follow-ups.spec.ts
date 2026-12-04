import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { cancelOccurrence, getOccurrence } from '../_fixtures/activities'
import { OPTIMISTIC_LOCK_HEADER, call, createClub } from '../_fixtures/club'
import { uiTextIn } from '../_fixtures/ui-text'
import {
  matchOf,
  newDevice,
  payloadsFor,
  pushClubFor,
  setPreferences,
  startPushStub,
  subscribe,
} from '../_fixtures/web-push'

// #1136 (web push phase 1 review follow-ups, PR #1134): two simultaneous subscribes of one new endpoint both succeed
// on one row (no 500), two quick test pushes and two saves of the same preferences version let exactly one through,
// an unknown user agent gets the catalog's generic device label, and a restored session is pushed with its own text
// that carries no venue name.
test.describe.configure({ timeout: 480_000 })

test('ISSUE-1136-web-push-01 concurrent writes, generic device label and the restore push', async ({ request }) => {
  const club = await createClub(request, 'issue-1136-web-push-01')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const anna = push.guardian.token

    // The same new endpoint twice at once (app-start confirm and `pushsubscriptionchange`): one row, no 500.
    const phone = newDevice(stub, 'anna-phone')
    const pair = await Promise.all([subscribe(request, anna, phone), subscribe(request, anna, phone)])
    expect(pair.map((result) => result.status).sort(), JSON.stringify(pair.map((r) => r.body))).toEqual([200, 201])
    expect(pair[0].id).toBe(pair[1].id)
    const listed = await call<{ total: number }>(request, 'GET', '/api/web_push/subscriptions', anna)
    expect(listed.body?.total).toBe(1)

    // Two quick taps on "Send a test": one push, one 429.
    const tests = await Promise.all(
      [0, 1].map(() =>
        call<{ code?: string }>(request, 'POST', '/api/web_push/test', anna, { data: { subscriptionId: pair[0].id } }),
      ),
    )
    expect(tests.map((result) => result.status).sort()).toEqual([202, 429])
    expect(tests.find((result) => result.status === 429)?.body?.code).toBe('test_rate_limited')

    // Two saves of the same preferences version: one saved, one 409.
    await setPreferences(request, anna, { quietEnabled: false })
    const read = await call<{ updatedAt?: string }>(request, 'GET', '/api/web_push/preferences', anna)
    const saves = await Promise.all(
      [true, false].map((flag) =>
        call<{ code?: string }>(request, 'PUT', '/api/web_push/preferences', anna, {
          data: { updatedAt: read.body?.updatedAt, categories: { messages: flag } },
        }),
      ),
    )
    expect(saves.map((result) => result.status).sort()).toEqual([200, 409])
    expect(saves.find((result) => result.status === 409)?.body?.code).toBe('push_preferences_conflict')

    // An unknown user agent: the generic label of the catalogs, not a hard-coded English word.
    const laptop = newDevice(stub, 'anna-laptop')
    const unknown = await call<{ id?: string }>(request, 'POST', '/api/web_push/subscriptions', anna, {
      data: { endpoint: laptop.endpoint, keys: { p256dh: laptop.p256dh, auth: laptop.auth.toString('base64url') } },
      headers: { 'user-agent': 'curl/8.5.0' },
    })
    expect(unknown.status, JSON.stringify(unknown.body)).toBe(201)
    const devices = await call<{ items: { id: string; deviceLabel: string }[] }>(
      request,
      'GET',
      '/api/web_push/subscriptions',
      anna,
    )
    const label = devices.body?.items.find((item) => item.id === unknown.body?.id)?.deviceLabel
    expect([uiTextIn('pl', 'web_push.device.generic'), uiTextIn('en', 'web_push.device.generic')]).toContain(label)
    const removed = await call(request, 'DELETE', '/api/web_push/subscriptions', anna, {
      data: { endpoint: laptop.endpoint },
    })
    expect(removed.status).toBe(204)

    // Cancel a session at a staff-typed venue, then restore it: the restore push has its own text and no venue.
    const match = await matchOf(request, push)
    const venue = 'Hala przy ulicy Leśnej'
    await withClient((client) =>
      client.query(`update activities_occurrences set place_id = null, venue_name = $2 where id = $1`, [
        match.occurrence,
        venue,
      ]),
    )
    const before = await getOccurrence(request, club.adminToken, match.occurrence)
    const cancelled = await cancelOccurrence(
      request,
      club.adminToken,
      match.occurrence,
      'Hala zamknięta',
      before.body?.updatedAt,
    )
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    await expect.poll(() => payloadsFor(stub, phone).length, { timeout: 60_000 }).toBe(2)
    const restored = await call(
      request,
      'POST',
      `/api/activities/occurrences/${match.occurrence}/restore`,
      club.adminToken,
      {
        data: { reason: 'Hala jednak otwarta' },
        headers: cancelled.body?.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: cancelled.body.updatedAt } : {},
      },
    )
    expect(restored.status, JSON.stringify(restored.body)).toBe(200)
    await expect.poll(() => payloadsFor(stub, phone).length, { timeout: 60_000 }).toBe(3)
    const restorePush = payloadsFor(stub, phone)[2]
    expect(restorePush.title).toBe(uiTextIn('pl', 'web_push.push.occurrenceRestored.title'))
    expect(restorePush.body).toMatch(/^Mecz ligowy · \S/)
    expect(JSON.stringify(restorePush)).not.toContain('Leśnej')
    expect(restorePush.url).toBe(`/club/occurrences/${match.occurrence}`)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
