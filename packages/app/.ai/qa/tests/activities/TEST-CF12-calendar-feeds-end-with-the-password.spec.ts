import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  at,
  clubAtAddress,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { expectFeedRefused, feedEvents, feedRows, feedState, issueFeed, readFeed } from '../_fixtures/calendar-feeds'
import { birthDateTurning, calendarDate, call, createPerson, testEmailFor, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { capturedEmails } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'

// Calendar subscription feed spec TEST-CF12 (REQ-CF09; owner decision on #1954, 2026-12-25): a personal calendar feed
// ends with its holder's password. Anna and Olga are both guardians of Kuba in club A, each with her own feed; Anna is
// also linked into club B (account links) and holds a feed there. An ordinary sign-out keeps Anna's feed. Anna's own
// password change at A ends her feeds in A and, through the copy into her linked account, in B; a password set for her
// by staff ends the next one; a reset through the e-mail link ends the one after. Olga's feed of the same child answers
// throughout. Vereino has no "sign out everywhere" action yet (spec REQ-CF09 binds it once one is built).
test.describe.configure({ timeout: 600_000 })

const ROLE_WAIT = { timeout: 30_000 }

/** Until the member routes answer the user (the member role is granted after the account is activated). */
async function waitForMemberRoutes(request: APIRequestContext, token: string): Promise<void> {
  await expect.poll(async () => (await feedState(request, token)).status, ROLE_WAIT).toBe(200)
}

/** The user's feeds that still answer (not revoked). */
async function liveFeeds(tenantId: string, userId: string): Promise<number> {
  return (await feedRows(tenantId, { userId })).filter((row) => row.deleted_at === null).length
}

async function expectRevoked(app: ClubDomainApp, club: ClubAtAddress, userId: string, token: string, label: string) {
  await expect.poll(() => liveFeeds(club.tenantId, userId), { timeout: 30_000 }).toBe(0)
  expectFeedRefused(await readFeed(app, club.slug, token), label)
}

test('TEST-CF12 a password change, a staff-set password and a reset end the holder’s feeds; a sign-out keeps them', async ({
  request,
}) => {
  test.setTimeout(600_000)
  const cleanups: Array<() => Promise<void>> = []
  try {
    const app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1', VEREINO_CALENDAR_FEEDS: 'on' })
    cleanups.push(() => app.stop())
    const clubA = await clubAtAddress(request, app, 'cf12a')
    cleanups.push(() => clubA.club.cleanup())
    const clubB = await clubAtAddress(request, app, 'cf12b')
    cleanups.push(() => clubB.club.cleanup())

    // Kuba with two guardians in club A.
    const email = testEmailFor('Anna')
    const anna = await memberWithPassword(request, clubA, email, 'Anna')
    const olga = await memberWithPassword(request, clubA, testEmailFor('Olga'), 'Olga')
    const kuba = await createPerson(request, clubA.club.adminToken, {
      firstName: 'Kuba',
      lastName: 'Rodzic',
      birthDate: birthDateTurning(9),
    })
    const since = calendarDate()
    for (const [guardian, isPrimaryPayer] of [
      [anna, true],
      [olga, false],
    ] as const) {
      await createGuardianship(request, clubA.club.adminToken, {
        guardianPersonId: guardian.personId,
        wardPersonId: kuba,
        isPrimaryPayer,
        consents: { regulations: true },
        validFrom: since,
      })
    }

    // Anna is linked into club B; the link gives B's account her password.
    let aToken = (await tokenIn(request, email, anna.password, clubA.tenantId)).token
    const invitation = await invitationFor(request, clubB, email, 'Anna')
    expect((await linkThroughApi(request, clubA, clubB, invitation, aToken)).status).toBe(200)
    const bToken = (await tokenIn(request, email, anna.password, clubB.tenantId)).token
    const oToken = (await tokenIn(request, olga.email, olga.password, clubA.tenantId)).token
    expect(bToken && oToken).toBeTruthy()
    for (const token of [aToken, bToken, oToken]) await waitForMemberRoutes(request, token)

    const annaInA = await issueFeed(request, aToken, { perspectives: ['wards'], locale: 'pl' })
    const olgaInA = await issueFeed(request, oToken, { perspectives: ['wards'], locale: 'pl' })
    const annaInB = await issueFeed(request, bToken, { perspectives: ['self'], locale: 'pl' })
    await feedEvents(app, clubA.slug, annaInA.token)
    await feedEvents(app, clubA.slug, olgaInA.token)
    await feedEvents(app, clubB.slug, annaInB.token)

    // 1. An ordinary sign-out ends this session only: the feed stays.
    const signedOut = await request.post('/api/auth/logout', {
      headers: { Authorization: `Bearer ${aToken}` },
      maxRedirects: 0,
    })
    expect(signedOut.status()).toBe(303)
    expect(await liveFeeds(clubA.tenantId, anna.userId)).toBe(1)
    await feedEvents(app, clubA.slug, annaInA.token)

    // 2. Anna changes her own password at A: her feeds in A and in the linked club B end; Olga's feed stays.
    aToken = (await tokenIn(request, email, anna.password, clubA.tenantId)).token
    const ownPassword = `Vereino-${uniqueSuffix()}-Bb2!`
    const changed = await at(request, 'PUT', `${clubA.origin}/api/auth/profile`, {
      token: aToken,
      data: { currentPassword: anna.password, password: ownPassword },
    })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    await expectRevoked(app, clubA, anna.userId, annaInA.token, 'the feed after the own password change')
    await expectRevoked(app, clubB, invitation.userId, annaInB.token, 'the linked club’s feed after the change')
    await feedEvents(app, clubA.slug, olgaInA.token)

    // 3. A new feed, then staff set a password for Anna: that feed ends too.
    aToken = (await tokenIn(request, email, ownPassword, clubA.tenantId)).token
    const second = await issueFeed(request, aToken, { perspectives: ['wards'], locale: 'pl' })
    await feedEvents(app, clubA.slug, second.token)
    const staffPassword = `Vereino-${uniqueSuffix()}-Cc3!`
    const staffSet = await call(request, 'PUT', '/api/auth/users', clubA.club.superToken, {
      data: { id: anna.userId, password: staffPassword },
    })
    expect(staffSet.status, JSON.stringify(staffSet.body)).toBe(200)
    await expectRevoked(app, clubA, anna.userId, second.token, 'the feed after a staff-set password')
    await feedEvents(app, clubA.slug, olgaInA.token)

    // 4. A new feed, then Anna resets her password through the e-mail link: that feed ends too.
    aToken = (await tokenIn(request, email, staffPassword, clubA.tenantId)).token
    const third = await issueFeed(request, aToken, { perspectives: ['wards'], locale: 'pl' })
    await feedEvents(app, clubA.slug, third.token)
    const before = capturedEmails(email).length
    const requested = await request.post('/api/auth/reset', { form: { email, tenantId: clubA.tenantId } })
    expect(requested.ok(), String(requested.status())).toBe(true)
    const resetLink = () =>
      capturedEmails(email)
        .slice(before)
        .flatMap((entry) => entry.links)
        .find((href) => href.includes('/reset/'))
    await expect.poll(resetLink, { timeout: 20_000 }).toBeTruthy()
    const resetToken = decodeURIComponent(String(resetLink()).split('/reset/')[1].split(/[?#]/)[0])
    const confirmed = await request.post('/api/auth/reset/confirm', {
      form: { token: resetToken, password: `blue harbour lantern ${uniqueSuffix()}` },
    })
    expect(confirmed.status(), await confirmed.text()).toBe(200)
    await expectRevoked(app, clubA, anna.userId, third.token, 'the feed after the password reset')

    // Olga's feed of the same child was never touched.
    expect(await feedRows(clubA.tenantId, { userId: olga.userId })).toEqual([
      expect.objectContaining({ id: olgaInA.feed.id, deleted_at: null }),
    ])
    await feedEvents(app, clubA.slug, olgaInA.token)
  } finally {
    test.setTimeout(900_000)
    for (const cleanup of cleanups.reverse()) await cleanup().catch(() => undefined)
  }
})
