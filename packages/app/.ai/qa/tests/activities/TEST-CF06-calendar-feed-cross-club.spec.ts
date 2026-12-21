import { expect, test } from '@playwright/test'
import { memberAccount } from '../_fixtures/attendance'
import {
  expectFeedRefused,
  feedEvents,
  feedRows,
  feedState,
  issueFeed,
  readFeed,
  revokeFeed,
  updateFeed,
} from '../_fixtures/calendar-feeds'
import { birthDateTurning, createClub, createPerson, uniqueSuffix, type Club } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { publish } from '../_fixtures/publication'

// Calendar subscription feed spec TEST-CF06 (REQ-CF07; D-034; phase 1, #1827): two clubs, a feed in each. Club A's
// token on club B's address, and the reverse, answer the same 404 as an unknown token; each answers 200 only on its
// own club's address. The member routes see only the caller's own feed in the caller's own club: club B's member reads
// their own feed, and a change sent with club A's feed version reaches neither feed of club A. The member routes are
// listed in the isolation inventory (`ISSUE-628-cross-club-isolation`); the feed route is `exempt` there because the
// shared app has no club addresses, and is proven here.
test.describe.configure({ timeout: 600_000 })

async function clubWithFeed(request: Parameters<typeof createClub>[0], label: string) {
  const club = await createClub(request, label)
  const personId = await createPerson(request, club.adminToken, {
    firstName: 'Ola',
    lastName: `Klub${label.slice(-1).toUpperCase()}`,
    birthDate: birthDateTurning(30),
  })
  const member = await memberAccount(request, club, personId, label)
  const slug = `${label}-${uniqueSuffix()}`
  await publish(request, club.adminToken, slug, [])
  const issued = await issueFeed(request, member.token, { perspectives: ['self'], locale: 'en' })
  return { club, member, slug, issued }
}

test('TEST-CF06 a calendar feed answers only on its own club’s address; the member routes see only the caller’s own feed', async ({
  request,
}) => {
  const clubs: Club[] = []
  let app: ClubDomainApp | null = null
  try {
    const a = await clubWithFeed(request, 'cf06a')
    clubs.push(a.club)
    const b = await clubWithFeed(request, 'cf06b')
    clubs.push(b.club)
    app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'on' })

    // Each token on its own address: 200; on the other club's address: the uniform 404.
    await feedEvents(app, a.slug, a.issued.token)
    await feedEvents(app, b.slug, b.issued.token)
    expectFeedRefused(await readFeed(app, b.slug, a.issued.token), 'club A’s token on club B’s address')
    expectFeedRefused(await readFeed(app, a.slug, b.issued.token), 'club B’s token on club A’s address')

    // The member routes: club B's member sees their own feed only.
    const stateB = await feedState(request, b.member.token)
    expect(stateB.status).toBe(200)
    expect(stateB.body?.feed?.id).toBe(b.issued.feed.id)
    expect(JSON.stringify(stateB.body)).not.toContain(a.issued.feed.id)

    // A change sent with club A's version is refused for club B's own feed (409) and reaches nothing of club A.
    const crossUpdate = await updateFeed(request, b.member.token, {
      perspectives: ['self'],
      showPlace: true,
      showFirstNames: true,
      locale: 'en',
      updatedAt: a.issued.feed.updatedAt,
    })
    expect(crossUpdate.status, JSON.stringify(crossUpdate.body)).toBe(409)
    const crossRevoke = await revokeFeed(request, b.member.token, a.issued.feed.updatedAt)
    expect(crossRevoke.status, JSON.stringify(crossRevoke.body)).toBe(409)
    const stateA = await feedState(request, a.member.token)
    expect(stateA.body?.feed).toMatchObject({
      id: a.issued.feed.id,
      showPlace: false,
      updatedAt: a.issued.feed.updatedAt,
    })
    expect((await feedRows(a.club.tenant.tenantId)).every((row) => row.deleted_at === null)).toBe(true)
    await feedEvents(app, a.slug, a.issued.token)
  } finally {
    await app?.stop()
    for (const club of clubs) await club.cleanup()
  }
})
