import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { bothSeries, familyFor, upcoming } from '../_fixtures/attendance'
import {
  createFeed,
  feedEvents,
  feedState,
  issueFeed,
  revokeFeed,
  sessionEvents,
  uidOf,
  updateFeed,
} from '../_fixtures/calendar-feeds'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { publish } from '../_fixtures/publication'

// Calendar subscription feed spec TEST-CF10 (REQ-CF03, J-CF03; phase 2, #1852): Marek coaches Żaki and is assigned once
// to a session of the pool group, which he does not coach. His feed with the `coach` perspective lists every Żaki session
// of the window and that one pool session, with the minimum content (no coach or other person's name). A guardian
// without `activities.coach` is refused `coach` (403 `scope_denied`) and is not offered it. Once Marek's coach role
// ends (as of yesterday, so the post-commit role sync withdraws `activities.coach` at once), the next read of the same
// address is a valid, empty calendar — his `coach` membership of Żaki stays, so only the feature check removes the sessions — and a change or a
// new feed with `coach` answers 403.
test.describe.configure({ timeout: 600_000 })

type Assignment = { id: string; role: string; updatedAt: string; validTo: string | null }

test('TEST-CF10 a coach’s feed lists the coached group and the substituted session while the coach holds activities.coach', async ({
  request,
}) => {
  test.setTimeout(600_000)
  const club = await createClub(request, 'test-cf10')
  let app: ClubDomainApp | null = null
  try {
    const admin = club.adminToken
    const family = await familyFor(request, club)
    const marek = family.coach
    const { training, poolClass } = await bothSeries(request, club, family)
    // Marek stands in once in the pool group (Thursdays; his Żaki sessions are on Tuesdays, so no conflict).
    const pool = upcoming(poolClass.sessions).at(1)
    if (!pool) throw new Error('[test] two upcoming pool sessions')
    const assigned = await call<{ code?: string }>(
      request,
      'POST',
      `/api/activities/occurrences/${pool.id}/coach`,
      family.poolCoordinator.token,
      { data: { coachPersonId: marek.personId }, headers: { [OPTIMISTIC_LOCK_HEADER]: String(pool.updatedAt) } },
    )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)

    const slug = `cf10-${uniqueSuffix()}`
    await publish(request, admin, slug, [])
    app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'on' })

    // The coach option is offered to the coach only; a guardian's `coach` is refused.
    const coachState = await feedState(request, marek.token)
    expect(coachState.status, JSON.stringify(coachState.body)).toBe(200)
    expect(coachState.body?.available).toMatchObject({ enabled: true, coach: true })
    const guardianState = await feedState(request, family.guardian.token)
    expect(guardianState.body?.available).toMatchObject({ enabled: true, coach: false })
    const refused = await createFeed(request, family.guardian.token, { perspectives: ['wards', 'coach'] })
    expect(refused.status, JSON.stringify(refused.body)).toBe(403)
    expect(refused.body?.code).toBe('scope_denied')

    const issued = await issueFeed(request, marek.token, { perspectives: ['coach'], locale: 'pl' })
    expect(issued.feed.perspectives).toEqual(['coach'])

    // Every Żaki session of the window and the one pool session he stands in for; nothing else.
    const to = addDays(calendarDate(), 62)
    const zaki = training.sessions.filter((session) => String(session.occurrenceDate) <= to)
    expect(zaki.length).toBeGreaterThan(0)
    const document = await feedEvents(app, slug, issued.token)
    const events = sessionEvents(document)
    expect(events.map((event) => String(event.UID)).sort()).toEqual(
      [...zaki.map((session) => uidOf(session.id)), uidOf(pool.id)].sort(),
    )
    const summaries = new Map(events.map((event) => [String(event.UID), String(event.SUMMARY)]))
    expect(summaries.get(uidOf(pool.id))).toBe('Basen — początkujący · Nauka pływania')
    for (const session of zaki) expect(summaries.get(uidOf(session.id))).toBe('Żaki · Trening Żaków')
    // The minimum content: no person's name (the coach, the instructor, the children), no place.
    for (const text of ['Marek', 'Irena', family.younger.firstName, family.elder.firstName]) {
      expect(document.raw).not.toContain(text)
    }
    expect(document.raw).not.toContain('LOCATION')

    // The coach role ended yesterday: the post-commit role sync withdraws `activities.coach`. It runs in the app, so
    // the app's own feature cache is cleared too (a role sync in a CLI process leaves another process's cached ACL in
    // place until its TTL).
    const assignments = await call<{ items?: Assignment[] }>(
      request,
      'GET',
      `/api/people/role-assignments?personId=${marek.personId}&pageSize=100`,
      admin,
    )
    const coachRole = assignments.body?.items?.find((item) => item.role === 'coach' && item.validTo === null)
    if (!coachRole) throw new Error(`[test] Marek's coach role: ${JSON.stringify(assignments.body)}`)
    const ended = await call(request, 'POST', `/api/people/role-assignments/${coachRole.id}/end`, admin, {
      data: { validTo: calendarDate(-1) },
      headers: { [OPTIMISTIC_LOCK_HEADER]: coachRole.updatedAt },
    })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    await expect
      .poll(async () => (await feedState(request, marek.token)).body?.available.coach, { timeout: 60_000 })
      .toBe(false)

    // The same address: still a valid calendar, now without the coached and substituted sessions.
    await expect
      .poll(async () => sessionEvents(await feedEvents(app as ClubDomainApp, slug, issued.token)).length, {
        timeout: 60_000,
      })
      .toBe(0)
    const withdrawn = await feedState(request, marek.token)
    expect(withdrawn.body?.available.coach).toBe(false)
    const feed = withdrawn.body?.feed
    if (!feed) throw new Error(`[test] Marek's feed stays: ${JSON.stringify(withdrawn.body)}`)
    const changed = await updateFeed(request, marek.token, {
      perspectives: ['coach'],
      showPlace: false,
      showFirstNames: false,
      locale: 'pl',
      updatedAt: feed.updatedAt,
    })
    expect(changed.status, JSON.stringify(changed.body)).toBe(403)
    expect(changed.body?.code).toBe('scope_denied')
    const revoked = await revokeFeed(request, marek.token, feed.updatedAt)
    expect(revoked.status, JSON.stringify(revoked.body)).toBe(204)
    const again = await createFeed(request, marek.token, { perspectives: ['coach'] })
    expect(again.status, JSON.stringify(again.body)).toBe(403)
    expect(again.body?.code).toBe('scope_denied')
  } finally {
    await app?.stop()
    await club.cleanup()
  }
})
