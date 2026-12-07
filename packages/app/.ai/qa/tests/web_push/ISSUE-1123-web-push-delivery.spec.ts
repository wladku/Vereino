import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  addDays,
  cancelOccurrence,
  getOccurrence,
  moveOccurrence,
  readNotifications,
  safeDay,
  zoneInstant,
} from '../_fixtures/activities'
import { call, createClub } from '../_fixtures/club'
import { uiTextIn } from '../_fixtures/ui-text'
import {
  deliveriesOf,
  matchOf,
  newDevice,
  payloadsFor,
  pushClubFor,
  runClubJob,
  setPreferences,
  startPushStub,
  subscribe,
  subscriptionExists,
  type PushClub,
} from '../_fixtures/web-push'

// TEST-WP02…TEST-WP05 (web push spec REQ-WP05, REQ-WP06, REQ-WP07, REQ-WP09, REQ-WP10, REQ-WP13; #1123): a cancelled
// or moved session reaches each device of the guardian once, with the template text and no person's name; a session
// starting within 12 hours is urgent and ignores quiet hours, others wait for the end of quiet hours and are dropped
// when read or stale; a 410 deletes the device at once, a 429 is retried, dead and unconfirmed devices and old settled
// rows go in the daily cleanup; sends are paced per club.
test.describe.configure({ timeout: 600_000 })

async function cancel(request: APIRequestContext, push: PushClub, occurrence: string) {
  const row = await getOccurrence(request, push.club.adminToken, occurrence)
  const result = await cancelOccurrence(
    request,
    push.club.adminToken,
    occurrence,
    'Boisko zamknięte',
    row.body?.updatedAt,
  )
  expect(result.status, JSON.stringify(result.body)).toBe(200)
}

/** A match whose session starts in `hours` hours from now (the start moved by SQL, the notice reads it from the row). */
async function matchInHours(request: APIRequestContext, push: PushClub, hours: number, name: string) {
  const match = await matchOf(request, push, safeDay(undefined, 3), name)
  await withClient((client) =>
    client.query(
      `update activities_occurrences set start_at = now() + make_interval(hours => $2), end_at = now() + make_interval(hours => $2 + 1) where id = $1`,
      [match.occurrence, hours],
    ),
  )
  return match
}

/** Names of the people and the free-text reason: none may reach a lock screen. */
const PERSONAL = new RegExp(['Kowalsk', 'Kuba', 'Anna', 'Trener', 'Boisko zamknięte'].join('|'))

function clock(offsetMinutes: number): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(Date.now() + offsetMinutes * 60_000))
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '00'
  return `${part('hour')}:${part('minute')}`
}

test('ISSUE-1123-web-push-02 a cancelled session is pushed once per device, urgent only within 12 hours', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1123-web-push-02')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    await setPreferences(request, push.guardian.token, { quietEnabled: false })
    const phone = newDevice(stub, 'phone')
    const tablet = newDevice(stub, 'tablet')
    const phoneId = (await subscribe(request, push.guardian.token, phone)).id
    await subscribe(request, push.guardian.token, tablet)
    const later = await matchOf(request, push)
    const soon = await matchInHours(request, push, 3, 'Trening dodatkowy')
    await cancel(request, push, later.occurrence)
    await cancel(request, push, soon.occurrence)
    await expect.poll(() => payloadsFor(stub, phone).length, { timeout: 60_000 }).toBe(2)
    await expect.poll(() => payloadsFor(stub, tablet).length, { timeout: 60_000 }).toBe(2)
    const payloads = payloadsFor(stub, phone)
    for (const payload of payloads) {
      expect(payload.title).toBe(uiTextIn('pl', 'web_push.push.occurrenceCancelled.title'))
      expect(JSON.stringify(payload)).not.toMatch(PERSONAL)
    }
    const byUrl = new Map(payloads.map((payload) => [payload.url, payload]))
    expect(byUrl.get(`/club/occurrences/${later.occurrence}`)).toMatchObject({ urgent: false })
    expect(byUrl.get(`/club/occurrences/${later.occurrence}`)?.body).toMatch(/^Mecz ligowy · .+ 16:00$/)
    expect(byUrl.get(`/club/occurrences/${soon.occurrence}`)).toMatchObject({ urgent: true })
    expect(
      stub
        .forPath(phone.path)
        .map((r) => r.headers.urgency)
        .sort(),
    ).toEqual(['high', 'normal'])
    // Exactly one row per notification and device (a replay adds nothing: the unique key).
    const rows = await deliveriesOf(phoneId)
    expect(rows.map((row) => row.status)).toEqual(['sent', 'sent'])
    expect(new Set(rows.map((row) => row.notification_id)).size).toBe(2)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})

test('ISSUE-1123-web-push-03 quiet hours defer non-urgent pushes; read or stale ones are dropped', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1123-web-push-03')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    // A quiet window around now, in the club's zone.
    await setPreferences(request, push.guardian.token, {
      quietEnabled: true,
      quietStart: clock(-60),
      quietEnd: clock(60),
    })
    const phone = newDevice(stub, 'phone')
    const phoneId = (await subscribe(request, push.guardian.token, phone)).id
    const readLater = await matchOf(request, push, safeDay(undefined, 4), 'Mecz A')
    const movedDay = safeDay(undefined, 6)
    const moved = await matchOf(request, push, movedDay, 'Mecz B')
    const staleOne = await matchOf(request, push, safeDay(undefined, 8), 'Mecz C')
    const urgent = await matchInHours(request, push, 3, 'Trening dodatkowy')

    // Urgent: sent at once despite quiet hours.
    await cancel(request, push, urgent.occurrence)
    await expect.poll(() => payloadsFor(stub, phone).length, { timeout: 60_000 }).toBe(1)
    expect(payloadsFor(stub, phone)[0]).toMatchObject({ urgent: true })

    // Non-urgent: written with not_before = the end of quiet hours, nothing sent.
    await cancel(request, push, readLater.occurrence)
    const row = await getOccurrence(request, club.adminToken, moved.occurrence)
    const movedResult = await moveOccurrence(
      request,
      club.adminToken,
      moved.occurrence,
      { startAt: zoneInstant(addDays(movedDay, 1), '17:00'), endAt: zoneInstant(addDays(movedDay, 1), '18:30') },
      row.body?.updatedAt,
    )
    expect(movedResult.status, JSON.stringify(movedResult.body)).toBe(200)
    await cancel(request, push, staleOne.occurrence)
    await expect
      .poll(async () => (await deliveriesOf(phoneId)).filter((r) => r.deferred && r.status === 'queued').length, {
        timeout: 60_000,
      })
      .toBe(3)
    for (const waiting of (await deliveriesOf(phoneId)).filter((r) => r.deferred)) {
      expect(new Date(waiting.not_before).getTime()).toBeGreaterThan(Date.now() + 30 * 60_000)
    }
    expect(payloadsFor(stub, phone)).toHaveLength(1)

    // Mecz A's notice read in the app; Mecz C's notice older than 12 hours; then the end of quiet hours (the sweep).
    const notices = await readNotifications(request, push.guardian.token)
    const readNotice = notices.find(
      (n) => n.type === 'activities.occurrence_cancelled' && n.sourceEntityId === readLater.occurrence,
    )
    expect(readNotice).toBeTruthy()
    const marked = await call(request, 'PUT', `/api/notifications/${String(readNotice?.id)}/read`, push.guardian.token)
    expect(marked.status, JSON.stringify(marked.body)).toBe(200)
    const staleNotice = notices.find(
      (n) => n.type === 'activities.occurrence_cancelled' && n.sourceEntityId === staleOne.occurrence,
    )
    await withClient(async (client) => {
      await client.query(
        `update web_push_deliveries set notification_created_at = now() - interval '13 hours' where notification_id = $1`,
        [staleNotice?.id],
      )
      await client.query(
        `update web_push_deliveries set not_before = now() - interval '1 minute' where subscription_id = $1 and status = 'queued'`,
        [phoneId],
      )
    })
    await runClubJob(club, 'sweep')
    await expect
      .poll(async () => (await deliveriesOf(phoneId)).filter((r) => r.status === 'queued').length, { timeout: 60_000 })
      .toBe(0)
    const statuses = new Map((await deliveriesOf(phoneId)).map((r) => [r.notification_id, r.status]))
    expect(statuses.get(String(readNotice?.id))).toBe('skipped_read')
    expect(statuses.get(String(staleNotice?.id))).toBe('skipped_stale')
    await expect.poll(() => payloadsFor(stub, phone).length, { timeout: 30_000 }).toBe(2)
    expect(payloadsFor(stub, phone)[1]).toMatchObject({
      title: uiTextIn('pl', 'web_push.push.occurrenceMoved.title'),
      urgent: false,
    })
  } finally {
    await stub.close()
    await club.cleanup()
  }
})

test('ISSUE-1123-web-push-04 a gone device is deleted at once, a busy one retried, dead ones cleaned up', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1123-web-push-04')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    await setPreferences(request, push.guardian.token, { quietEnabled: false })
    const gone = newDevice(stub, 'gone')
    const busy = newDevice(stub, 'busy')
    const failing = newDevice(stub, 'failing')
    const forgotten = newDevice(stub, 'forgotten')
    stub.plan(gone.path, [410])
    stub.plan(busy.path, [429, 201])
    const goneId = (await subscribe(request, push.guardian.token, gone)).id
    const busyId = (await subscribe(request, push.guardian.token, busy)).id
    const match = await matchOf(request, push)
    await cancel(request, push, match.occurrence)

    // 410: the subscription is deleted at once and its row settles `gone`.
    await expect.poll(() => subscriptionExists(goneId), { timeout: 60_000 }).toBe(false)
    expect((await deliveriesOf(goneId)).map((r) => r.status)).toEqual(['gone'])
    // 429: kept for a retry; the sweep sends it once due.
    await expect.poll(async () => (await deliveriesOf(busyId))[0]?.attempts, { timeout: 60_000 }).toBe(1)
    expect((await deliveriesOf(busyId))[0]?.status).toBe('queued')
    await withClient((client) =>
      client.query(
        `update web_push_deliveries set next_attempt_at = now() - interval '1 minute' where subscription_id = $1`,
        [busyId],
      ),
    )
    await runClubJob(club, 'sweep')
    await expect.poll(async () => (await deliveriesOf(busyId))[0]?.status, { timeout: 60_000 }).toBe('sent')
    // The stub saw the refused attempt (429) and the retry (201), the same push both times.
    expect(new Set(payloadsFor(stub, busy).map((payload) => payload.id)).size).toBe(1)
    expect(payloadsFor(stub, busy)).toHaveLength(2)

    // The daily cleanup: 5 failures over 3 days, 61 days unconfirmed, a row settled 31 days ago.
    const failingId = (await subscribe(request, push.guardian.token, failing)).id
    const forgottenId = (await subscribe(request, push.guardian.token, forgotten)).id
    await withClient(async (client) => {
      await client.query(
        `update web_push_subscriptions set failure_count = 5, first_failure_at = now() - interval '4 days' where id = $1`,
        [failingId],
      )
      await client.query(`update web_push_subscriptions set confirmed_at = now() - interval '61 days' where id = $1`, [
        forgottenId,
      ])
      await client.query(
        `update web_push_deliveries set settled_at = now() - interval '31 days' where subscription_id = $1`,
        [busyId],
      )
    })
    await runClubJob(club, 'cleanup')
    await expect.poll(() => subscriptionExists(failingId), { timeout: 60_000 }).toBe(false)
    expect(await subscriptionExists(forgottenId)).toBe(false)
    expect(await subscriptionExists(busyId)).toBe(true)
    await expect.poll(async () => (await deliveriesOf(busyId)).length, { timeout: 30_000 }).toBe(0)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})

test('ISSUE-1123-web-push-05 sends are paced per club', async ({ request }) => {
  const club = await createClub(request, 'issue-1123-web-push-05')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    // 15 sends of one club, spread over two users: one user keeps at most 10 devices (#1236).
    await setPreferences(request, push.guardian.token, { quietEnabled: false })
    await setPreferences(request, push.coach.token, { quietEnabled: false })
    const devices = Array.from({ length: 15 }, (_, index) => newDevice(stub, `device-${String(index)}`))
    for (const [index, device] of devices.entries()) {
      await subscribe(request, index < 10 ? push.guardian.token : push.coach.token, device)
    }
    const match = await matchOf(request, push)
    await cancel(request, push, match.occurrence)
    await expect.poll(() => stub.requests.length, { timeout: 120_000 }).toBe(15)
    // At most 10 sends of one club in any second (VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND default).
    const times = stub.requests.map((r) => r.at).sort((a, b) => a - b)
    const busiest = Math.max(...times.map((start) => times.filter((t) => t >= start && t < start + 1000).length))
    expect(busiest).toBeLessThanOrEqual(10)
    expect(times[times.length - 1] - times[0]).toBeGreaterThanOrEqual(900)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
