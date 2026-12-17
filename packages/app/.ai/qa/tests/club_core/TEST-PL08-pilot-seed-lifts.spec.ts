import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCount, getAuthToken } from '../_fixtures/auth'
import { addDays } from '../_fixtures/activities'
import { call, uniqueSuffix } from '../_fixtures/club'
import { confirmPassword, linkFor, startLink } from '../_fixtures/invitation-links'
import { joinLifts, sessionLifts, sessionTransport } from '../_fixtures/lifts'
import {
  clubToday,
  createPilotClub,
  deletePilotClubs,
  moveClubBack,
  refreshPilot,
  seedPilot,
  seededCounts,
  writeProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PL08 (parent lifts demo of a pilot club, #1686): `seed-pilot` gives the test parent's children a near away match
// two to four days ahead and, with the profile's `lifts` flag (on by default), switches lifts on and seeds an open offer
// and an open request of two fictional families on group 1's match. Signed in through the real routes, the test parent
// may read the match but is asked to join first (their own consent is never seeded); after the presenter's one toggle
// they see the offer, the request and their child on the roster, and the test coach's Transport tab shows the car, the request and the children without a lift. Four weeks
// later `--refresh` rolls the match forward with a new offer and request; a second refresh writes nothing. A profile
// with `lifts: false` leaves lifts off and seeds no lift.
test.describe.configure({ timeout: 900_000 })

type Session = { group: string; date: string; start: string; end: string; occurrenceId: string }
type Seeded = {
  status: string
  anchorDate: string
  groups: { key: string; name: string; id: string }[]
  testCoach: { personId: string }
  testParent: { personId: string }
  liftsMatch: (Session & { name: string; venue: string }) | null
  lifts: { enabled: boolean; offerId: string | null; requestId: string | null }
}

async function liftsState(organizationId: string) {
  return withClient(async (client) => {
    const count = async (sql: string) =>
      Number((await client.query<{ count: string }>(sql, [organizationId])).rows[0]?.count ?? 0)
    const { rows } = await client.query<{ lifts_enabled: boolean }>(
      `select lifts_enabled from club_core_club_settings where organization_id = $1 and deleted_at is null`,
      [organizationId],
    )
    return {
      enabled: rows[0]?.lifts_enabled ?? false,
      offers: await count(
        `select count(*)::text as count from lifts_offers where organization_id = $1 and deleted_at is null`,
      ),
      requests: await count(
        `select count(*)::text as count from lifts_requests where organization_id = $1 and deleted_at is null`,
      ),
      joined: await count(
        `select count(*)::text as count from people_persons
          where organization_id = $1 and deleted_at is null and join_lifts_at is not null`,
      ),
    }
  })
}

async function venueOf(occurrenceId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ place_id: string | null; venue_name: string | null; is_away: boolean }>(
      `select o.place_id, o.venue_name, a.is_away
         from activities_occurrences o join activities_activities a on a.id = o.activity_id
        where o.id = $1`,
      [occurrenceId],
    )
    return rows[0]
  })
}

/** A token of the seeded person, activated by the club's administrator with the personal invitation link. */
async function activate(request: APIRequestContext, adminToken: string, personId: string, email: string) {
  const started = await startLink(request, await linkFor(request, adminToken, personId))
  expect(started.status, JSON.stringify(started.body)).toBe(200)
  return getAuthToken(request, email, await confirmPassword(request, String(started.body?.url)))
}

test('TEST-PL08 seed-pilot seeds a near away match the test parent can be shown lifts on', async ({ request }) => {
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pl08-${suffix}`)
    clubs.push(club)
    const profile = writeProfile(suffix)
    const first = seedPilot(club.slug, profile.path)
    expect(first.exitCode, JSON.stringify(first.output) + first.stderr.slice(-3000)).toBe(0)
    const seeded = first.output as unknown as Seeded
    expect(seeded.status).toBe('seeded')
    const anchor = seeded.anchorDate
    const [groupOne] = seeded.groups

    // The near away match: group 1's, two to four days ahead, at the typed away venue, never the club's place.
    const match = seeded.liftsMatch as Session & { name: string; venue: string }
    expect(match.group).toBe(groupOne.name)
    expect(match.date >= addDays(anchor, 2) && match.date <= addDays(anchor, 4)).toBe(true)
    expect(match.venue).toContain('Testowo')
    expect(await venueOf(match.occurrenceId)).toMatchObject({ place_id: null, is_away: true })
    expect(seeded.lifts).toMatchObject({ enabled: true })
    expect(seeded.lifts.offerId).toBeTruthy()
    expect(seeded.lifts.requestId).toBeTruthy()
    // Lifts on, two fictional families joined (never the test parent), one offer, one request.
    expect(await liftsState(club.organizationId)).toEqual({ enabled: true, offers: 1, requests: 1, joined: 2 })

    const adminPassword = `Vereino-${uniqueSuffix()}-Aa1!`
    const reset = await call(request, 'PUT', '/api/auth/users', superToken, {
      data: { id: club.adminUserId, password: adminPassword },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    const adminToken = await getAuthToken(request, club.adminEmail, adminPassword)

    // The test parent: the match is open for lifts, with the offer and the request; their own consent is theirs to give.
    const parentToken = await activate(request, adminToken, seeded.testParent.personId, profile.parentEmail)
    const parentView = await sessionLifts(request, parentToken, match.occurrenceId)
    expect(parentView.status, JSON.stringify(parentView.body)).toBe(200)
    expect(parentView.body?.consent.granted).toBe(false)
    expect(parentView.body?.offers).toEqual([])
    // The presenter's one toggle: "Join lifts" in the test parent's profile.
    await joinLifts(request, parentToken)
    const joinedView = await sessionLifts(request, parentToken, match.occurrenceId)
    expect(joinedView.status, JSON.stringify(joinedView.body)).toBe(200)
    expect(joinedView.body?.consent.granted).toBe(true)
    expect(joinedView.body?.offers).toHaveLength(1)
    expect(joinedView.body?.openRequests).toHaveLength(1)
    expect(joinedView.body?.myWardsOnRoster.length).toBeGreaterThan(0)

    // The test coach's Transport tab: a car with free seats, the open request, and children without a lift.
    const coachToken = await activate(request, adminToken, seeded.testCoach.personId, profile.coachEmail)
    const transport = await sessionTransport(request, coachToken, match.occurrenceId)
    expect(transport.status, JSON.stringify(transport.body)).toBe(200)
    const to = transport.body?.directions.to
    expect(to?.cars).toHaveLength(1)
    expect(to?.cars[0]).toMatchObject({ driverKind: 'family', seats: 3, freeSeats: 3 })
    expect(to?.openRequests).toHaveLength(1)
    expect(to?.openRequests[0]).toMatchObject({ status: 'open' })
    expect(to?.withoutLift.length).toBeGreaterThan(1)
    const coachView = await sessionLifts(request, coachToken, match.occurrenceId)
    expect(coachView.status, JSON.stringify(coachView.body)).toBe(200)
    expect(coachView.body?.offers).toHaveLength(1)
    expect(coachView.body?.openRequests).toHaveLength(1)

    // Nothing is announced.
    expect(capturedCount(profile.coachEmail)).toBe(0)
    expect(capturedCount(profile.parentEmail)).toBe(0)

    // A second run changes nothing.
    const before = await seededCounts(club.organizationId)
    const again = seedPilot(club.slug, profile.path)
    expect(again.exitCode, JSON.stringify(again.output) + again.stderr.slice(-2000)).toBe(0)
    expect(again.output).toMatchObject({ status: 'unchanged' })
    expect(await seededCounts(club.organizationId)).toEqual(before)

    // Four weeks later the refresh rolls the near away match forward with a new offer and request.
    await moveClubBack(club.organizationId, 28)
    const today = clubToday()
    const refreshed = refreshPilot([club.slug])
    expect(refreshed.exitCode, JSON.stringify(refreshed.lines) + refreshed.stderr.slice(-3000)).toBe(0)
    const line = refreshed.lines[0] as { status: string; liftsMatch: Session | null }
    expect(line.status).toBe('refreshed')
    const rolled = line.liftsMatch as Session
    expect(rolled.occurrenceId).not.toBe(match.occurrenceId)
    expect(rolled.date >= addDays(today, 2) && rolled.date <= addDays(today, 4)).toBe(true)
    expect(await venueOf(rolled.occurrenceId)).toMatchObject({ place_id: null, is_away: true })
    const rolledTransport = await sessionTransport(request, coachToken, rolled.occurrenceId)
    expect(rolledTransport.status, JSON.stringify(rolledTransport.body)).toBe(200)
    expect(rolledTransport.body?.directions.to.cars).toHaveLength(1)
    expect(rolledTransport.body?.directions.to.openRequests).toHaveLength(1)
    // The refresh gives no consent; the test parent (who joined above) is never the driver or the requester.
    expect(await liftsState(club.organizationId)).toMatchObject({ offers: 2, requests: 2, joined: 3 })
    const counts = await seededCounts(club.organizationId)
    const second = refreshPilot([club.slug])
    expect(second.exitCode, JSON.stringify(second.lines) + second.stderr.slice(-2000)).toBe(0)
    expect(second.lines[0], JSON.stringify(second.lines[0])).toMatchObject({
      status: 'unchanged',
      liftsMatch: { occurrenceId: rolled.occurrenceId },
    })
    expect(await seededCounts(club.organizationId)).toEqual(counts)

    // A pilot without the lifts demo: the near away match, but lifts stay off and no family joins.
    const plain = createPilotClub(`pl08b-${suffix}`)
    clubs.push(plain)
    const plainProfile = writeProfile(`${suffix}b`, (entry) => {
      entry.lifts = false
    })
    const plainRun = seedPilot(plain.slug, plainProfile.path)
    expect(plainRun.exitCode, JSON.stringify(plainRun.output) + plainRun.stderr.slice(-3000)).toBe(0)
    const plainSeeded = plainRun.output as unknown as Seeded
    expect(plainSeeded.liftsMatch).not.toBeNull()
    expect(plainSeeded.lifts).toEqual({ enabled: false, offerId: null, requestId: null })
    expect(await liftsState(plain.organizationId)).toEqual({ enabled: false, offers: 0, requests: 0, joined: 0 })
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
