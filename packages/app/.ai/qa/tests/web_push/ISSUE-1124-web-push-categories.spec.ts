import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { cancelOccurrence, getOccurrence, readNotifications, safeDay } from '../_fixtures/activities'
import { createPolicy, declare } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { postReply, postThread } from '../_fixtures/communication'
import { askForSeat, liftNoticeHref, liftsClubFor, offerSeats, readyToLift, setLifts } from '../_fixtures/lifts'
import { uiTextIn } from '../_fixtures/ui-text'
import {
  deliveriesOf,
  matchOf,
  newDevice,
  payloadsFor,
  pushClubFor,
  setPreferences,
  startPushStub,
  subscribe,
  type PushClub,
} from '../_fixtures/web-push'

// Web push spec phase 2 (#1124). TEST-WP07 (REQ-WP05, REQ-WP07, WP-AC-05, WP-AC-07): a thread announcement and a
// reply, an attendance confirmation request and a lift notice each reach the device once in their own category with
// the category's fixed text — no person's name, no message text; a category switched off writes `skipped_category`
// and sends nothing; the category "Lifts" is offered only while the club has lifts on. TEST-WP05, per-person part
// (REQ-WP09, WP-AC-09): six non-urgent pushes an hour reach a device, the seventh is the one collapsed notice and the
// rest are `collapsed`; an urgent push still goes through.
test.describe.configure({ timeout: 600_000 })

/** Names of the people, the message texts and the free-text note: none may reach a lock screen. */
const PERSONAL = new RegExp(
  ['Kowalsk', 'Nowak', 'Mazur', 'Tola', 'Trener', 'Zbiórka', 'Parking', 'Brama', 'treść'].join('|'),
)

async function categoriesShown(request: APIRequestContext, token: string): Promise<string[]> {
  const config = await call<{ categories?: string[] }>(request, 'GET', '/api/web_push/config', token)
  expect(config.status, JSON.stringify(config.body)).toBe(200)
  return config.body?.categories ?? []
}

async function announce(request: APIRequestContext, token: string, group: string, subject: string): Promise<string> {
  const posted = await postThread(request, token, {
    audience: { kind: 'group', ids: [group] },
    subject,
    body: `Zbiórka o 16:00 — treść ${subject}`,
  })
  expect(posted.status, `${subject}: ${JSON.stringify(posted.body)}`).toBe(201)
  return String(posted.body?.threadId)
}

test('ISSUE-1124-web-push-07 messages, attendance requests and lifts are pushed in their categories', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1124-web-push-07')
  const stub = await startPushStub()
  try {
    const lifts = await liftsClubFor(request, club)
    const { g1, g3, occurrence } = lifts
    await setPreferences(request, g1.token, { quietEnabled: false })
    const phone = newDevice(stub, 'phone')
    const phoneId = (await subscribe(request, g1.token, phone)).id
    expect(await categoriesShown(request, g1.token)).toEqual([
      'session_changes',
      'messages',
      'attendance',
      'lifts',
      'reminders',
    ])
    const categories = () => payloadsFor(stub, phone).map((payload) => payload.category)

    // An announcement to Żaki, then the administrator's reply in that thread: two pushes in "messages".
    const thread = await announce(request, club.adminToken, lifts.zaki, 'Ogłoszenie A')
    await expect.poll(categories, { timeout: 90_000 }).toEqual(['messages'])
    const reply = await postReply(request, club.adminToken, thread, 'Zbiórka przy bramie, treść odpowiedzi')
    expect(reply.status, JSON.stringify(reply.body)).toBe(201)
    await expect.poll(categories, { timeout: 90_000 }).toEqual(['messages', 'messages'])
    for (const payload of payloadsFor(stub, phone)) {
      expect(payload).toMatchObject({
        title: uiTextIn('pl', 'web_push.push.message.title'),
        body: uiTextIn('pl', 'web_push.push.message.body'),
        urgent: false,
      })
    }
    // One message notice never replaces another: each has its own tag.
    expect(new Set(payloadsFor(stub, phone).map((payload) => payload.tag)).size).toBe(2)

    // The teenager's own "yes" waits for the guardian (Żaki's policy `guardian_confirm`): an attendance request.
    await createPolicy(request, club.adminToken, {
      scope: 'group',
      groupId: lifts.zaki,
      minorDeclarationMode: 'guardian_confirm',
      confirmTimeoutHours: 24,
      defaultAfterTimeout: 'declared',
    })
    const own = await declare(request, lifts.teen.token, {
      occurrenceId: occurrence,
      personId: lifts.teen.personId,
      declared: 'yes',
    })
    expect([200, 201], JSON.stringify(own.body)).toContain(own.status)
    expect(own.body, JSON.stringify(own.body)).toMatchObject({
      actingRole: 'self',
      declarationStatus: 'pending_guardian',
    })
    await expect
      .poll(
        async () =>
          (await readNotifications(request, g1.token)).filter(
            (item) => item.type === 'activities.guardian_confirmation_needed',
          ).length,
        { timeout: 60_000 },
      )
      .toBe(1)
    await expect.poll(categories, { timeout: 90_000 }).toEqual(['messages', 'messages', 'attendance'])
    expect(payloadsFor(stub, phone)[2]).toMatchObject({
      title: uiTextIn('pl', 'web_push.push.attendanceRequest.title'),
      body: uiTextIn('pl', 'web_push.push.attendanceRequest.body'),
      url: `/club/occurrences/${occurrence}`,
    })

    // A seat asked for on G1's offer: a lift notice, linking to the session's lifts.
    await readyToLift(request, g1.token, occurrence)
    await readyToLift(request, g3.token, occurrence)
    const offer = await offerSeats(request, g1.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    expect(offer.status, JSON.stringify(offer.body)).toBe(201)
    const asked = await askForSeat(request, g3.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c4],
      targetOfferId: offer.body?.id,
      message: 'Parking przy bramie, treść prośby',
    })
    expect(asked.status, JSON.stringify(asked.body)).toBe(201)
    await expect.poll(categories, { timeout: 90_000 }).toEqual(['messages', 'messages', 'attendance', 'lifts'])
    expect(payloadsFor(stub, phone)[3]).toMatchObject({
      title: uiTextIn('pl', 'web_push.push.lift.title'),
      body: uiTextIn('pl', 'web_push.push.lift.body'),
      url: liftNoticeHref(occurrence),
    })
    expect(JSON.stringify(payloadsFor(stub, phone))).not.toMatch(PERSONAL)

    // "Messages" off: the next announcement is written as skipped and never sent.
    await setPreferences(request, g1.token, { categories: { messages: false } })
    await announce(request, club.adminToken, lifts.zaki, 'Ogłoszenie B')
    await expect
      .poll(async () => (await deliveriesOf(phoneId)).map((row) => `${row.category}:${row.status}`), {
        timeout: 90_000,
      })
      .toContain('messages:skipped_category')
    expect(categories()).toHaveLength(4)

    // Lifts off for the club: the category is no longer offered.
    await setLifts(request, club, false)
    expect(await categoriesShown(request, g1.token)).toEqual(['session_changes', 'messages', 'attendance', 'reminders'])
  } finally {
    await stub.close()
    await club.cleanup()
  }
})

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

test('ISSUE-1124-web-push-05 a device gets six non-urgent pushes an hour, then one collapsed notice', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1124-web-push-05')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    await setPreferences(request, push.guardian.token, { quietEnabled: false })
    const phone = newDevice(stub, 'phone')
    const phoneId = (await subscribe(request, push.guardian.token, phone)).id
    const soon = await matchInHours(request, push, 3, 'Trening dodatkowy')

    // Nine announcements in a row: six pushes, the collapsed notice, two collapsed.
    for (let index = 1; index <= 9; index += 1) {
      await announce(request, club.adminToken, push.zaki, `Ogłoszenie ${String(index)}`)
    }
    await expect
      .poll(async () => (await deliveriesOf(phoneId)).filter((row) => row.status !== 'queued').length, {
        timeout: 120_000,
      })
      .toBe(9)
    const rows = await deliveriesOf(phoneId)
    expect(rows.filter((row) => row.status === 'sent')).toHaveLength(7)
    expect(rows.filter((row) => row.status === 'collapsed')).toHaveLength(2)
    const payloads = payloadsFor(stub, phone)
    expect(payloads.filter((payload) => payload.category === 'messages')).toHaveLength(6)
    const notices = payloads.filter((payload) => payload.category === 'collapsed')
    expect(notices).toHaveLength(1)
    expect(notices[0]).toMatchObject({
      title: uiTextIn('pl', 'web_push.push.collapsed.title'),
      body: uiTextIn('pl', 'web_push.push.collapsed.body'),
      tag: 'vereino-collapsed',
      url: '/club',
      urgent: false,
    })
    expect(stub.forPath(phone.path).filter((r) => r.headers.topic === 'vereino-collapsed')).toHaveLength(1)

    // An urgent cancellation is never collapsed.
    const row = await getOccurrence(request, club.adminToken, soon.occurrence)
    const cancelled = await cancelOccurrence(
      request,
      club.adminToken,
      soon.occurrence,
      'Boisko zamknięte',
      row.body?.updatedAt,
    )
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    await expect.poll(() => payloadsFor(stub, phone).length, { timeout: 90_000 }).toBe(8)
    expect(payloadsFor(stub, phone)[7]).toMatchObject({ category: 'session_changes', urgent: true })
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
