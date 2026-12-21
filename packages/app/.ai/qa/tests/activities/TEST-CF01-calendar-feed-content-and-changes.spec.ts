import { expect, test } from '@playwright/test'
import {
  addDays,
  cancelOccurrence,
  deleteActivity,
  getActivity,
  getOccurrence,
  moveOccurrence,
  zoneInstant,
} from '../_fixtures/activities'
import { bothSeries, familyFor, oneOff, upcoming } from '../_fixtures/attendance'
import {
  createFeed,
  feedEvents,
  feedState,
  issueFeed,
  readFeed,
  sessionEvents,
  uidOf,
  type IcsEvent,
} from '../_fixtures/calendar-feeds'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { postClosure } from '../_fixtures/facilities'
import { publish } from '../_fixtures/publication'
import { uiTextIn } from '../_fixtures/ui-text'

// Calendar subscription feed spec TEST-CF01 and TEST-CF02 (REQ-CF01, REQ-CF02, REQ-CF04, REQ-CF05; phase 1, #1827).
// TEST-CF01: the TEST-008 family's guardian turns on a feed of her wards' sessions. The address comes back once (201)
// and never again from `GET`; read without a session on the club's own address, the feed lists exactly the wards'
// sessions from 14 days back to 62 days ahead — the 14-year-old's academy and pool sessions and the 16-year-old's
// academy sessions, one event per session — with no other child, no coach, no phone or e-mail and no `LOCATION` (the
// defaults), and the S8.6 headers. TEST-CF02: a cancelled session stays with `STATUS:CANCELLED` and the "Cancelled: "
// prefix, a moved one keeps its `UID` with the new times, a deleted one is gone and one that needs a new time is
// `TENTATIVE`.
test.describe.configure({ timeout: 600_000 })

function byUid(events: IcsEvent[]): Map<string, IcsEvent> {
  return new Map(events.map((event) => [String(event.UID), event]))
}

function icsInstant(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
}

test('TEST-CF01 TEST-CF02 a guardian’s feed lists exactly the wards’ sessions with the minimum content and follows cancellations, moves, deletions and reschedules', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cf01')
  let app: ClubDomainApp | null = null
  try {
    const family = await familyFor(request, club)
    const { training, poolClass } = await bothSeries(request, club, family)
    const slug = `cf01-${uniqueSuffix()}`
    await publish(request, club.adminToken, slug, [])
    app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'on' })
    const guardian = family.guardian.token

    // The profile's state before: the switch is on, the guardian may tick "my children", no feed yet.
    const before = await feedState(request, guardian)
    expect(before.status, JSON.stringify(before.body)).toBe(200)
    expect(before.body).toMatchObject({ available: { enabled: true, wards: true, coach: false }, feed: null })
    expect(before.response.headers()['cache-control']).toBe('private, no-store')

    // TEST-CF01: turn on; the address is shown once.
    const issued = await issueFeed(request, guardian, { perspectives: ['wards'], locale: 'en' })
    expect(issued.feed).toMatchObject({
      perspectives: ['wards'],
      showPlace: false,
      showFirstNames: false,
      locale: 'en',
    })
    expect(issued.webcalAddress).toBe(issued.address.replace(/^https?:\/\//, 'webcal://'))
    expect(issued.googleAddress).toContain('calendar.google.com')
    expect(issued.googleAddress).toContain(encodeURIComponent(issued.webcalAddress))
    const after = await feedState(request, guardian)
    expect(after.status).toBe(200)
    expect(after.body?.feed?.id).toBe(issued.feed.id)
    expect(JSON.stringify(after.body), 'GET never returns the address').not.toContain(issued.token)
    const twice = await createFeed(request, guardian, { perspectives: ['wards'] })
    expect(twice.status, JSON.stringify(twice.body)).toBe(409)
    expect(twice.body?.code).toBe('calendar_feed_exists')

    // The feed on the club's own address, without a session.
    const today = calendarDate()
    const to = addDays(today, 62)
    const inWindow = (sessions: { id: string; occurrenceDate: string | null }[]) =>
      sessions.filter((session) => String(session.occurrenceDate) <= to).map((session) => session.id)
    const zakiIds = inWindow(training.sessions)
    const poolIds = inWindow(poolClass.sessions)
    expect(zakiIds.length).toBeGreaterThanOrEqual(8)
    expect(poolIds.length).toBeGreaterThanOrEqual(8)
    const raw = await readFeed(app, slug, issued.token)
    expect(raw.headers['referrer-policy']).toBe('no-referrer')
    const document = await feedEvents(app, slug, issued.token)
    expect(document.calendar).toMatchObject({ VERSION: '2.0', METHOD: 'PUBLISH', 'REFRESH-INTERVAL': 'PT2H' })
    const events = sessionEvents(document)
    expect(events.map((event) => event.UID).sort()).toEqual([...zakiIds, ...poolIds].map(uidOf).sort())
    const zakiTitle = 'Żaki · Trening Żaków'
    const poolTitle = 'Basen — początkujący · Nauka pływania'
    for (const event of events) {
      const isZaki = zakiIds.map(uidOf).includes(String(event.UID))
      expect(event.SUMMARY).toBe(isZaki ? zakiTitle : poolTitle)
      expect(event.STATUS).toBe('CONFIRMED')
      expect(event).not.toHaveProperty('LOCATION')
      expect(event.URL).toContain(`/club/occurrences/`)
    }
    // The minimum content: no other child, no coach, no last names, no contact data, no coordinates.
    for (const forbidden of [
      family.other.child.firstName,
      'Nowak',
      'Kowalsk',
      'Marek',
      'Trener',
      'Irena',
      '@example.org',
      'GEO:',
      'Sportowa',
    ]) {
      expect(document.raw, `the feed holds no ${forbidden}`).not.toContain(forbidden)
    }
    expect(document.raw, 'the feed holds no token').not.toContain(issued.token)

    // TEST-CF02: cancel, move, delete and a session that needs a new time.
    const coordinator = family.academyCoordinator.token
    const next = upcoming(training.sessions)
    const [cancelled, moved, rescheduled] = [next.at(0), next.at(1), next.at(2)]
    if (!cancelled || !moved || !rescheduled) throw new Error('[test] three upcoming Żaki sessions')
    const cancelVersion = (await getOccurrence(request, coordinator, cancelled.id)).body?.updatedAt
    const cancel = await cancelOccurrence(request, coordinator, cancelled.id, 'Boisko zamknięte', cancelVersion)
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200)
    const movedDay = addDays(String(moved.occurrenceDate), 1)
    const moveVersion = (await getOccurrence(request, coordinator, moved.id)).body?.updatedAt
    const newStart = zoneInstant(movedDay, '16:00')
    const newEnd = zoneInstant(movedDay, '17:30')
    const move = await moveOccurrence(request, coordinator, moved.id, { startAt: newStart, endAt: newEnd }, moveVersion)
    expect(move.status, JSON.stringify(move.body)).toBe(200)
    const closure = await postClosure(request, club.adminToken, {
      placeId: family.pitch,
      startsAt: zoneInstant(String(rescheduled.occurrenceDate), '16:00'),
      endsAt: zoneInstant(String(rescheduled.occurrenceDate), '20:00'),
      reason: 'municipal_event',
    })
    expect(closure.status, JSON.stringify(closure.body)).toBe(201)
    expect((await getOccurrence(request, coordinator, rescheduled.id)).body?.needsReschedule).toBe(true)
    const match = await oneOff(request, club, coordinator, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Sparing',
      type: 'match',
      weekday: 'SA',
      fromDaysAhead: 2,
      start: '10:00',
      end: '11:30',
    })
    expect(byUid(sessionEvents(await feedEvents(app, slug, issued.token))).has(uidOf(match.session.id))).toBe(true)
    const activityVersion = (await getActivity(request, coordinator, match.activityId)).body?.updatedAt
    const removed = await deleteActivity(request, coordinator, match.activityId, activityVersion)
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)

    const changed = byUid(sessionEvents(await feedEvents(app, slug, issued.token)))
    const cancelledEvent = changed.get(uidOf(cancelled.id))
    expect(cancelledEvent?.STATUS).toBe('CANCELLED')
    expect(cancelledEvent?.SUMMARY).toBe(
      `${uiTextIn('en', 'activities.calendarFeed.document.cancelledPrefix')}${zakiTitle}`,
    )
    const movedEvent = changed.get(uidOf(moved.id))
    expect(movedEvent, 'the moved session keeps its UID').toBeTruthy()
    expect(movedEvent?.DTSTART).toBe(icsInstant(newStart))
    expect(movedEvent?.DTEND).toBe(icsInstant(newEnd))
    expect(movedEvent?.STATUS).toBe('CONFIRMED')
    expect(changed.get(uidOf(rescheduled.id))?.STATUS).toBe('TENTATIVE')
    expect(changed.has(uidOf(match.session.id)), 'the deleted session is gone').toBe(false)
    expect(changed.size).toBe(zakiIds.length + poolIds.length)
  } finally {
    await app?.stop()
    await club.cleanup()
  }
})
