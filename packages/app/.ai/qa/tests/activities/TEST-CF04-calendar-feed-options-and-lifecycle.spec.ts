import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { PITCH_ADDRESS, bothSeries, familyFor } from '../_fixtures/attendance'
import { decryptedActionLogs } from '../_fixtures/action-log-rows'
import {
  createFeed,
  expectFeedRefused,
  feedEvents,
  feedRows,
  feedState,
  feedTokenOf,
  issueFeed,
  readFeed,
  reissueFeed,
  revokeFeed,
  sessionEvents,
  updateFeed,
} from '../_fixtures/calendar-feeds'
import { calendarDate, createClub, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { publish } from '../_fixtures/publication'

// Calendar subscription feed spec TEST-CF04 (REQ-CF05, REQ-CF06; phase 1, #1827): the options change through `PUT` with
// the feed's version — the place (`LOCATION`, name and address, no coordinates) and the wards' first names appear —
// and a stale version answers 409. A feed read writes `last_read_on` without changing the version, so a `PUT` with the
// version read before the read succeeds. Reissue gives a new address and ends the old one (404); revoke ends the feed
// (404) and the profile shows none. An empty or unknown list is refused (422); `coach` for a guardian without
// `activities.coach` is refused with 403 `scope_denied` (phase 2, #1852; the coach's own feed is TEST-CF10). The audit
// entries of every change hold neither an address nor its hash.
test.describe.configure({ timeout: 600_000 })

function escaped(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
}

test('TEST-CF04 options, version conflicts, reissue and revoke of a calendar feed; coach refused without the feature; no address in the audit', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cf04')
  let app: ClubDomainApp | null = null
  try {
    const family = await familyFor(request, club)
    await bothSeries(request, club, family)
    const slug = `cf04-${uniqueSuffix()}`
    await publish(request, club.adminToken, slug, [])
    app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'on' })
    const guardian = family.guardian.token

    // `coach` needs `activities.coach` (403); an empty or unknown list is refused (422).
    const coach = await createFeed(request, guardian, { perspectives: ['coach'] })
    expect(coach.status, JSON.stringify(coach.body)).toBe(403)
    expect(coach.body?.code).toBe('scope_denied')
    const unknown = await createFeed(request, guardian, { perspectives: ['wards', 'club'] })
    expect(unknown.status, JSON.stringify(unknown.body)).toBe(422)
    expect(unknown.body?.code).toBe('calendar_feed_perspectives_invalid')
    const none = await createFeed(request, guardian, { perspectives: [] })
    expect(none.status, JSON.stringify(none.body)).toBe(422)
    expect(none.body?.code).toBe('calendar_feed_perspectives_invalid')

    const issued = await issueFeed(request, guardian, { perspectives: ['wards'], locale: 'en' })
    const plain = sessionEvents(await feedEvents(app, slug, issued.token))
    expect(plain.length).toBeGreaterThan(0)
    expect(plain.every((event) => !('LOCATION' in event))).toBe(true)

    // The options: the place and the first names.
    const changed = await updateFeed(request, guardian, {
      perspectives: ['wards'],
      showPlace: true,
      showFirstNames: true,
      locale: 'en',
      updatedAt: issued.feed.updatedAt,
    })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    expect(changed.body?.feed).toMatchObject({ showPlace: true, showFirstNames: true })
    const rich = sessionEvents(await feedEvents(app, slug, issued.token))
    const zakiEvent = rich.find((event) => String(event.SUMMARY).startsWith('Żaki'))
    expect(zakiEvent?.LOCATION).toBe(escaped(`Boisko A, ${PITCH_ADDRESS}`))
    expect(zakiEvent?.SUMMARY).toBe(`Żaki · Trening Żaków (${family.younger.firstName}\\, ${family.elder.firstName})`)
    const stale = await updateFeed(request, guardian, {
      perspectives: ['wards'],
      showPlace: false,
      showFirstNames: false,
      locale: 'en',
      updatedAt: issued.feed.updatedAt,
    })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)

    // A read writes `last_read_on` but not the version: a `PUT` with the version read before the read succeeds.
    const feedId = issued.feed.id
    await withClient((client) =>
      client.query(`update activities_calendar_feeds set last_read_on = null where id = $1`, [feedId]),
    )
    const version = (await feedState(request, guardian)).body?.feed?.updatedAt
    expect(version).toBeTruthy()
    await feedEvents(app, slug, issued.token)
    expect((await feedRows(club.tenant.tenantId, { id: feedId }))[0]?.last_read_on).toBe(calendarDate())
    expect((await feedState(request, guardian)).body?.feed).toMatchObject({
      lastReadOn: calendarDate(),
      updatedAt: version,
    })
    const afterRead = await updateFeed(request, guardian, {
      perspectives: ['wards'],
      showPlace: true,
      showFirstNames: false,
      locale: 'pl',
      updatedAt: String(version),
    })
    expect(afterRead.status, JSON.stringify(afterRead.body)).toBe(200)

    // Reissue: a new address; the old one answers 404.
    const reissued = await reissueFeed(request, guardian, String(afterRead.body?.feed?.updatedAt))
    expect(reissued.status, JSON.stringify(reissued.body)).toBe(200)
    const newToken = feedTokenOf(String(reissued.body?.address))
    expect(newToken).not.toBe(issued.token)
    expect(reissued.body?.feed).toMatchObject({ perspectives: ['wards'], showPlace: true, locale: 'pl' })
    expectFeedRefused(await readFeed(app, slug, issued.token), 'the reissued feed’s old address')
    await feedEvents(app, slug, newToken)

    // Revoke: the address answers 404 and the profile shows no feed.
    const revoked = await revokeFeed(request, guardian, String(reissued.body?.feed.updatedAt))
    expect(revoked.status, JSON.stringify(revoked.body)).toBe(204)
    expectFeedRefused(await readFeed(app, slug, newToken), 'the revoked feed')
    expect((await feedState(request, guardian)).body?.feed).toBeNull()
    const gone = await revokeFeed(request, guardian, String(reissued.body?.feed.updatedAt))
    expect(gone.status).toBe(404)
    expect(gone.body?.code).toBe('calendar_feed_not_found')

    // The audit: one entry per change, none with an address, a token or a hash.
    const rows = await feedRows(club.tenant.tenantId, { userId: family.guardian.userId })
    expect(rows.length).toBe(2)
    const hashes = await withClient(async (client) => {
      const result = await client.query<{ token_hash: string }>(
        `select token_hash from activities_calendar_feeds where tenant_id = $1`,
        [club.tenant.tenantId],
      )
      return result.rows.map((row) => row.token_hash)
    })
    const logs = (await Promise.all(rows.map((row) => decryptedActionLogs(club.tenant.tenantId, row.id)))).flat()
    expect(logs.length).toBeGreaterThanOrEqual(4)
    const stored = JSON.stringify(logs)
    for (const secret of [issued.token, newToken, ...hashes, '/api/activities/calendar-feeds/']) {
      expect(stored, 'the audit holds no address, token or hash').not.toContain(secret)
    }
  } finally {
    await app?.stop()
    await club.cleanup()
  }
})
