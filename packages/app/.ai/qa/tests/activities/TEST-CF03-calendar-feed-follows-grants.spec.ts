import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { bothSeries, familyFor, upcoming } from '../_fixtures/attendance'
import { feedEvents, issueFeed, sessionEvents, uidOf } from '../_fixtures/calendar-feeds'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { endMembership, roster } from '../_fixtures/groups'
import { endGuardianship, guardianships } from '../_fixtures/people'
import { publish } from '../_fixtures/publication'

// Calendar subscription feed spec TEST-CF03 (REQ-CF02; phase 1, #1827): the feed is computed from the holder's current
// grants on every read, never from a list kept with the feed. The guardian's feed (with the wards' first names) shows
// both wards; once the 16-year-old's guardianship ends, the next read names only the 14-year-old; once the 14-year-old
// leaves the pool group from a later date, the pool sessions after that date are gone and the earlier ones stay; once
// the last guardianship ends, the holder — still an active member of the club — reads a valid, empty calendar.
test.describe.configure({ timeout: 600_000 })

test('TEST-CF03 the feed follows the holder’s current grants on every read', async ({ request }) => {
  const club = await createClub(request, 'test-cf03')
  let app: ClubDomainApp | null = null
  try {
    const admin = club.adminToken
    const family = await familyFor(request, club)
    const { training, poolClass } = await bothSeries(request, club, family)
    const slug = `cf03-${uniqueSuffix()}`
    await publish(request, admin, slug, [])
    app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'on' })
    const issued = await issueFeed(request, family.guardian.token, {
      perspectives: ['wards'],
      showFirstNames: true,
      locale: 'en',
    })
    const to = addDays(calendarDate(), 62)
    const inWindow = (sessions: { id: string; occurrenceDate: string | null }[]) =>
      sessions.filter((session) => String(session.occurrenceDate) <= to)
    const zaki = inWindow(training.sessions)
    const pool = inWindow(poolClass.sessions)
    const summaries = async () =>
      new Map(
        sessionEvents(await feedEvents(app as ClubDomainApp, slug, issued.token)).map((event) => [
          String(event.UID),
          String(event.SUMMARY),
        ]),
      )

    // Both wards: Żaki names both children (the comma escaped), the pool only the 14-year-old.
    const first = await summaries()
    expect(first.size).toBe(zaki.length + pool.length)
    for (const session of zaki) {
      expect(first.get(uidOf(session.id))).toBe(
        `Żaki · Trening Żaków (${family.younger.firstName}\\, ${family.elder.firstName})`,
      )
    }
    for (const session of pool) {
      expect(first.get(uidOf(session.id))).toBe(`Basen — początkujący · Nauka pływania (${family.younger.firstName})`)
    }

    // The 16-year-old's guardianship ends yesterday: the next read names only the 14-year-old.
    const yesterday = addDays(calendarDate(), -1)
    const links = (await guardianships(request, admin, `guardianPersonId=${family.guardian.personId}`)).items
    const elderLink = links.find((link) => link.wardPersonId === family.elder.personId)
    const youngerLink = links.find((link) => link.wardPersonId === family.younger.personId)
    if (!elderLink || !youngerLink) throw new Error(`[test] both guardianships: ${JSON.stringify(links)}`)
    const endedElder = await endGuardianship(request, admin, elderLink.id, elderLink.updatedAt, yesterday)
    expect(endedElder.status, JSON.stringify(endedElder.body)).toBe(200)
    const second = await summaries()
    expect(second.size).toBe(zaki.length + pool.length)
    for (const session of zaki) {
      expect(second.get(uidOf(session.id))).toBe(`Żaki · Trening Żaków (${family.younger.firstName})`)
    }

    // The 14-year-old leaves the pool group after its third upcoming session: the later pool sessions are gone.
    const lastPool = upcoming(poolClass.sessions).at(2)
    if (!lastPool) throw new Error('[test] three upcoming pool sessions')
    const poolRoster = await roster(request, admin, family.poolGroup)
    const membership = poolRoster.items.find(
      (item) => item.personId === family.younger.personId && item.role === 'participant',
    )
    if (!membership) throw new Error(`[test] the pool membership: ${JSON.stringify(poolRoster.items)}`)
    const left = await endMembership(
      request,
      admin,
      membership.id,
      membership.updatedAt,
      String(lastPool.occurrenceDate),
    )
    expect(left.status, JSON.stringify(left.body)).toBe(200)
    const third = await summaries()
    const keptPool = pool.filter((session) => String(session.occurrenceDate) <= String(lastPool.occurrenceDate))
    expect([...third.keys()].sort()).toEqual([...zaki, ...keptPool].map((session) => uidOf(session.id)).sort())
    expect(keptPool.length).toBeLessThan(pool.length)

    // The last guardianship ends: an active holder with no grants reads a valid, empty calendar.
    const endedYounger = await endGuardianship(request, admin, youngerLink.id, youngerLink.updatedAt, yesterday)
    expect(endedYounger.status, JSON.stringify(endedYounger.body)).toBe(200)
    const empty = await feedEvents(app, slug, issued.token)
    expect(sessionEvents(empty)).toEqual([])
    expect(empty.raw).toContain('END:VCALENDAR')
  } finally {
    await app?.stop()
    await club.cleanup()
  }
})
