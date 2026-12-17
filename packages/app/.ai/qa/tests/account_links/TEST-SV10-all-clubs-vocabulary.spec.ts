import { expect, test } from '@playwright/test'
import {
  at,
  clubAtAddress,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { createSection } from '../_fixtures/disciplines'
import { vocabularyOf } from '../_fixtures/vocabulary'

// TEST-SV10 (section vocabulary spec REQ-SV10, AC-SV07, phase 3; #1683): on an instance with many clubs, a guardian
// linked between a football-only club A and a swimming-only club B opens "All clubs". Each club of `all/actions` and
// `all/calendar` carries that club's own words — `sport` for A, `instruction` for B — resolved in that club's own scope:
// each club's vocabulary map, read by its own administrator, agrees, and B's answer from A's address names none of
// B's section ids.
test.describe.configure({ mode: 'serial', timeout: 420_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'sv10a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'sv10b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

type AnswerClub = { membershipId: string; current: boolean; state: string; vocabulary: string }

test('TEST-SV10 All clubs shows each club in its own words', async ({ request }) => {
  await createSection(request, clubA.club.adminToken, { name: 'Piłka', discipline: 'football' })
  const pool = await createSection(request, clubB.club.adminToken, { name: 'Basen', discipline: 'swimming' })
  expect((await vocabularyOf(request, clubA.club.adminToken)).club).toBe('sport')
  expect((await vocabularyOf(request, clubB.club.adminToken)).club).toBe('instruction')

  const email = testEmailFor('Wanda')
  const guardian = await memberWithPassword(request, clubA, email, 'Wanda')
  const invitation = await invitationFor(request, clubB, email, 'Wanda')
  const token = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, token)).status).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowA = rows.find((row) => row.user_id === guardian.userId)
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  expect(rowA && rowB).toBeTruthy()

  for (const route of ['actions', 'calendar'] as const) {
    const answer = await at<{ clubs: AnswerClub[] }>(request, 'GET', `${clubA.origin}/api/account_links/all/${route}`, {
      token,
    })
    expect(answer.status, JSON.stringify(answer.body)).toBe(200)
    const clubs = answer.body?.clubs ?? []
    const a = clubs.find((club) => club.membershipId === rowA?.id)
    const b = clubs.find((club) => club.membershipId === rowB?.id)
    expect(a).toMatchObject({ current: true, state: 'ok', vocabulary: 'sport' })
    expect(b).toMatchObject({ current: false, state: 'ok', vocabulary: 'instruction' })
    // The words travel, never club B's section ids.
    expect(JSON.stringify(answer.body)).not.toContain(pool)
  }
})
