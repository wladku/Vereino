import { expect, test } from '@playwright/test'
import {
  at,
  clubAtAddress,
  codeOf,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { completeSecondFactor, capturedCount } from '../_fixtures/auth'
import { assignRole, calendarDate, createStaff, getPerson, testEmailFor, birthDateTurning } from '../_fixtures/club'
import { create } from '../_fixtures/club-structure'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// TEST-GA05 (guardian account spec REQ-GA06, AC-GA06; #1139, combined routes #1141): with the guardian G linked between
// clubs A and B, every staff role of A (administrator, coordinator, coach, treasurer) calls every `account_links` route
// at A's address (the combined `all/actions` and `all/calendar` answer them empty).
// No answer carries a marker of B (its tenant, organization, slug, membership or user), `me` lists only the caller's
// own clubs (none), G's person record at A says nothing about B, a switch to G's B membership answers like an unknown
// id, and a code of B never works on A's address.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga05a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga05b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('TEST-GA05 no staff role of club A learns anything of club B through the account_links routes', async ({
  request,
}) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  const markers = [
    clubB.tenantId,
    clubB.organizationId,
    clubB.slug,
    invitation.userId,
    String(rowB?.id),
    String(rowB?.account_id),
  ]

  // A's staff: the administrator and one staff member per role.
  const staffTokens: Record<string, string> = { admin: clubA.club.adminToken }
  const sectionId = await create(request, clubA.club.adminToken, 'sections', { name: 'Akademia' })
  for (const role of ['coordinator', 'coach', 'treasurer'] as const) {
    const staff = await createStaff(request, clubA.club, {
      firstName: role === 'coach' ? 'Kamil' : role === 'treasurer' ? 'Ewa' : 'Celina',
      lastName: 'Staff',
      birthDate: birthDateTurning(35),
    })
    await assignRole(request, clubA.club.adminToken, {
      personId: staff.personId,
      role,
      ...(role === 'coordinator' ? { sectionId } : {}),
      validFrom: calendarDate(0),
    })
    const password = `Vereino-${String(Date.now())}-Aa1!`
    const set = await request.put('/api/auth/users', {
      headers: { Authorization: `Bearer ${clubA.club.superToken}` },
      data: { id: staff.userId, password },
    })
    expect(set.ok()).toBe(true)
    const since = capturedCount(staff.email)
    const signed = await tokenIn(request, staff.email, password, clubA.tenantId)
    staffTokens[role] = signed.challenge
      ? await completeSecondFactor(request, staff.email, signed.token, since)
      : signed.token
  }

  // A code of B (G's own switch to B) never works on A's address.
  const switchToB = await at<{ targetAddress: string }>(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
    token: gToken,
    data: { targetMembershipId: rowB?.id },
  })
  expect(switchToB.status).toBe(201)
  const bCode = codeOf(String(switchToB.body?.targetAddress))

  for (const [role, token] of Object.entries(staffTokens)) {
    const answers = [
      await at(request, 'GET', `${clubA.origin}/api/account_links/me`, { token }),
      await at(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
        token,
        data: { targetMembershipId: rowB?.id },
      }),
      await at(request, 'POST', `${clubA.origin}/api/account_links/link-confirmations`, {
        token,
        data: { code: bCode },
      }),
      await at(request, 'GET', `${clubA.origin}/api/account_links/handoffs/peek?code=${encodeURIComponent(bCode)}`),
      await at(request, 'POST', `${clubA.origin}/api/account_links/handoffs/redeem`, { data: { code: bCode } }),
      await at(request, 'GET', `${clubA.origin}/api/account_links/link-requests`),
      // Phase 3 (#1141): the combined views of a caller without links are empty.
      await at(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, { token }),
      await at(request, 'GET', `${clubA.origin}/api/account_links/all/calendar`, { token }),
    ]
    expect(answers[0].body, role).toEqual({ clubs: [] })
    expect(answers[6].status, role).toBe(200)
    expect(answers[6].body, role).toEqual({ clubs: [] })
    expect(answers[7].status, role).toBe(200)
    expect(answers[7].body, role).toMatchObject({ clubs: [], items: [] })
    expect(answers[1].status, role).toBe(404)
    expect([403, 404], role).toContain(answers[2].status)
    expect(answers[3].status, role).toBe(404)
    expect(answers[4].status, role).toBe(404)
    for (const answer of answers) {
      const text = JSON.stringify(answer.body)
      for (const marker of markers) expect(text, `${role}: ${marker}`).not.toContain(marker)
    }

    // The remaining route methods (#1366): B's invitation on A's address, a merge into B, merge codes of B and G's B
    // membership id all answer like unknown input, and no answer names B beyond the address the caller typed.
    const linkRequest = await at(request, 'POST', `${clubA.origin}/api/account_links/link-requests`, {
      data: { invitationToken: invitation.token, originSlug: clubA.slug },
    })
    expect(linkRequest.status, `${role}: ${JSON.stringify(linkRequest.body)}`).toBe(404)
    const merge = await at<{ targetAddress?: string }>(request, 'POST', `${clubA.origin}/api/account_links/merges`, {
      token,
      data: { receivingSlug: clubB.slug },
    })
    expect([201, 403], `${role}: ${JSON.stringify(merge.body)}`).toContain(merge.status)
    const mergeCodes = [bCode]
    if (merge.status === 201) {
      // The page of the address the caller typed, carrying a code of the caller's own account only.
      expect(String(merge.body?.targetAddress).startsWith(`${clubB.origin}/club/link/`), role).toBe(true)
      mergeCodes.push(codeOf(String(merge.body?.targetAddress)))
    }
    const later = [
      linkRequest,
      ...(await Promise.all(
        mergeCodes.map((code) =>
          at(request, 'POST', `${clubA.origin}/api/account_links/merges/requests`, { token, data: { code } }),
        ),
      )),
      await at(request, 'POST', `${clubA.origin}/api/account_links/merges/confirm`, {
        token,
        data: { codeReceiving: '123456', codeJoining: '654321' },
      }),
      await at(request, 'DELETE', `${clubA.origin}/api/account_links/memberships/${String(rowB?.id)}`, {
        token,
        data: { updatedAt: new Date().toISOString() },
      }),
      await at(request, 'GET', `${clubA.origin}/api/account_links/memberships/${String(rowB?.id)}`, { token }),
    ]
    for (const answer of later.slice(1)) {
      expect([403, 404, 405], `${role}: ${JSON.stringify(answer.body)}`).toContain(answer.status)
    }
    for (const answer of [...later, merge]) {
      const text = JSON.stringify(answer.body)
      const forbidden = answer === merge ? markers.filter((marker) => marker !== clubB.slug) : markers
      for (const marker of forbidden) expect(text, `${role}: ${marker}`).not.toContain(marker)
    }
  }

  // G's person record at A, read by A's administrator, names nothing of B.
  const person = await getPerson(request, clubA.club.adminToken, guardian.personId)
  expect(person.status).toBe(200)
  for (const marker of markers) expect(JSON.stringify(person.body)).not.toContain(marker)

  // G's own `me` at A lists B by its display data, never B's ids beyond the membership id G switches with.
  const own = await at(request, 'GET', `${clubA.origin}/api/account_links/me`, { token: gToken })
  const ownText = JSON.stringify(own.body)
  for (const marker of [clubB.tenantId, clubB.organizationId, invitation.userId, String(rowB?.account_id)]) {
    expect(ownText).not.toContain(marker)
  }
})
