import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { birthDateTurning, calendarDate, call, createClub, createPerson, createStaff } from '../_fixtures/club'
import { signInBrowser, signOutBrowser } from '../_fixtures/club-structure'
import { getMe } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// #1005: an image grant the club recorded for a guardian (before #896, or through an import) never counted for
// publishing (BR-I04), yet the ward page showed it as given. ISSUE-1005 — such a grant reads "recorded by the club, not
// enough for photos" on B-10, on the guardian's profile and on the ward page, where the switch is off; the guardian
// gives the consent in one step, which records their own grant, makes `imagePublishable` true and lists them in the
// history.
test.describe.configure({ timeout: 420_000 })

type Ward = {
  personId: string
  imagePublishable?: boolean
  guardianship: {
    id: string
    consents: { image: { granted: boolean; byPersonId: string | null; byName: string | null; byRole: string | null } }
  }
}

async function wardOf(request: APIRequestContext, token: string, wardId: string): Promise<Ward> {
  const me = await getMe(request, token)
  expect(me.status, JSON.stringify(me.body)).toBe(200)
  const ward = (me.body?.wards as Ward[] | undefined)?.find((candidate) => candidate.personId === wardId)
  expect(ward, JSON.stringify(me.body)).toBeTruthy()
  return ward as Ward
}

test('ISSUE-1005 a staff-recorded image grant is qualified and the guardian replaces it with their own', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1005')
  try {
    const kasia = await createStaff(request, club, {
      firstName: 'Kasia',
      lastName: 'Klubowa',
      birthDate: birthDateTurning(36),
    })
    const jas = await createPerson(request, club.adminToken, {
      firstName: 'Jaś',
      lastName: 'Klubowy',
      birthDate: birthDateTurning(9),
    })
    const row = await createGuardianship(request, club.adminToken, {
      guardianPersonId: kasia.personId,
      wardPersonId: jas,
      isPrimaryPayer: true,
      validFrom: calendarDate(-10),
    })
    // The legacy state: the club administrator recorded the grant (staff can no longer do it through the API).
    const recordedAt = new Date(Date.now() - 6 * 86_400_000).toISOString()
    await withClient(async (client) => {
      await client.query(
        `update people_guardianships set consents = jsonb_build_object('image',
           jsonb_build_object('granted', true, 'at', $1::text, 'by_person_id', $2::text))
          where id = $3 and tenant_id = $4`,
        [recordedAt, club.adminPersonId, row, club.tenant.tenantId],
      )
    })

    // B-10: the guardianship card qualifies the grant.
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto(`/backend/people/persons/${jas}`)
    await page.getByRole('tab', { name: uiText('people.persons.tabs.guardianship') }).click()
    const card = page.locator(`[data-guardianship-id="${row}"]`)
    await expect(card.getByTestId('people-image-consent-club-grant')).toContainText(
      uiText('people.guardianships.consents.clubGrant', { params: { date: recordedAt.slice(0, 10) } }),
    )
    await signOutBrowser(page)

    // The guardian: on record as granted by the club, not publishable.
    const password = await signInBrowser(page, request, club, kasia.userId, kasia.email)
    const kasiaToken = await getAuthToken(request, kasia.email, password)
    const before = await wardOf(request, kasiaToken, jas)
    expect(before.guardianship.consents.image.granted).toBe(true)
    expect(before.guardianship.consents.image.byRole).not.toBeNull()
    expect(before.imagePublishable).toBe(false)

    // The profile's ward list and the ward page do not show it as plainly given.
    await page.goto('/club/profile')
    await expect(page.getByTestId('club-consent-image-club-grant')).toContainText(
      uiText('people.consents.image.clubGrant.tag'),
    )
    await page.goto(`/club/wards/${jas}`)
    const image = page.getByTestId('club-ward-consent-image').getByRole('switch')
    await expect(image).not.toBeChecked()
    await expect(page.getByTestId('club-image-consent-club-grant')).toContainText(
      uiText('people.consents.image.clubGrant.hint', { params: { name: 'Jaś' } }),
    )

    // One step: switching it on records Kasia's own grant.
    await image.click()
    await expect(page.getByText(uiText('people.consents.image.flash.given')).first()).toBeVisible()
    await expect(image).toBeChecked()
    await expect(page.getByTestId('club-image-consent-club-grant')).toHaveCount(0)
    await page.getByTestId('club-image-history').locator('summary').click()
    await expect(page.getByTestId('club-image-history-item').first()).toContainText('Kasia Klubowa')

    const after = await wardOf(request, kasiaToken, jas)
    expect(after.guardianship.consents.image).toMatchObject({ granted: true, byPersonId: kasia.personId })
    expect(after.imagePublishable).toBe(true)
    const history = await call<{ items: { granted: boolean; byRole: string; byName: string | null }[] }>(
      request,
      'GET',
      `/api/people/me/consents/${jas}/image-history`,
      kasiaToken,
    )
    expect(history.status, JSON.stringify(history.body)).toBe(200)
    expect(history.body?.items[0]).toMatchObject({ granted: true, byRole: 'guardian', byName: 'Kasia Klubowa' })
  } finally {
    await club.cleanup()
  }
})
