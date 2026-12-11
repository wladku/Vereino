import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { create, signInBrowser } from '../_fixtures/club-structure'
import { createGroup, openApplications } from '../_fixtures/enrolment'
import { putSettings } from '../_fixtures/publication'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1457: a parent sees the club's rules and privacy policy before sending the section sign-up form. The links are
// the B-03 settings of #195 (no new setting). The footer of the public club page P-01 links to the rules while set and
// to the privacy policy (the club's own address, else the default notice `/p/<slug>/privacy`, #469); the sign-up form
// shows the rules link under the rules consent while set and the privacy link visibly under the privacy consent, not
// only inside the collapsed information text. Every one of these links opens in a new tab, so a started form stays.
// B-03 names the links still empty in a hint above the form. At 375 px, en and pl, axe clean.
test.describe.configure({ timeout: 300_000 })

const RULES = 'https://klub-orka.example/regulamin.pdf'
const PRIVACY = 'https://klub-orka.example/polityka-prywatnosci'

async function setGuestLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

/** Opens the sign-up form and walks to step 3, where the consents are. */
async function openConsents(page: Page, clubSlug: string, sectionSlug: string, groupId: string) {
  await page.goto(`/p/${clubSlug}/sections/${sectionSlug}/apply`)
  await expect(page.getByTestId('enrolment-apply-form')).toBeVisible()
  await page.getByTestId('enrolment-kind-child').click()
  await page.getByTestId('enrolment-participantFirstName').fill('Ola')
  await page.getByTestId('enrolment-participantLastName').fill('Nowak')
  const birth = new Date()
  birth.setUTCFullYear(birth.getUTCFullYear() - 8)
  await page.getByTestId('enrolment-participantBirthDate').fill(birth.toISOString().slice(0, 10))
  await page.getByTestId('enrolment-next').click()
  await page.locator(`[data-group-id="${groupId}"]`).click()
  await page.getByTestId('enrolment-next').click()
  await expect(page.getByTestId('enrolment-privacyAcknowledged')).toBeVisible()
}

test('ISSUE-1457 the public page and the sign-up form link to the club rules and privacy policy', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1457-documents')
  try {
    let admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `i1457-${tag}`
    const sectionSlug = `plywanie-${tag}`
    const section = await create(request, admin, 'sections', { name: 'Pływanie 1457' })
    const groupId = await createGroup(request, admin, {
      sectionId: section,
      name: 'Delfinki 6–10',
      kind: 'class_group',
      ageFrom: 6,
      ageTo: 10,
    })
    await openApplications(request, club, { clubSlug, sectionId: section, sectionSlug, groupIds: [groupId] })
    const notice = `/p/${clubSlug}/privacy`

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await prepareForAccessibilityScan(page)

    // B-03 with both links empty: the hint names both.
    // The browser sign-in sets a new password and ends the old API token (lesson `sign-in-browser-ends-the-api-token`).
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    admin = await getAuthToken(request, club.tenant.email, password)
    await setGuestLocale(page, 'en')
    await page.goto('/backend/club/publication')
    const hint = page.getByTestId('publication-links-hint')
    await expect(hint).toBeVisible()
    await expect(hint).toContainText(uiText('club_core.publication.linksHint.title'))
    await expect(page.getByTestId('publication-links-hint-rulesUrl')).toBeVisible()
    await expect(page.getByTestId('publication-links-hint-privacyPolicyUrl')).toBeVisible()
    await expectNoPageOverflow(page, 375)

    // Without links: no rules link anywhere, the privacy link leads to the default notice in a new tab.
    await page.goto(`/p/${clubSlug}`)
    await expect(page.getByTestId('public-footer-rules')).toHaveCount(0)
    const footerPrivacy = page.getByTestId('public-footer-privacy')
    await expect(footerPrivacy).toHaveAttribute('href', notice)
    await expect(footerPrivacy).toHaveAttribute('target', '_blank')
    await openConsents(page, clubSlug, sectionSlug, groupId)
    await expect(page.getByTestId('enrolment-rules-link')).toHaveCount(0)
    const formPrivacy = page.getByTestId('enrolment-privacy-policy')
    await expect(formPrivacy).toBeVisible()
    await expect(formPrivacy).toHaveAttribute('href', notice)
    await expect(formPrivacy).toHaveAttribute('data-source', 'default')
    await expect(formPrivacy).toHaveAttribute('target', '_blank')
    await expectNoPageOverflow(page, 375)

    // With both links: the hint is gone; the page and the form link to the club's own documents in a new tab.
    expect((await putSettings(request, admin, { rulesUrl: RULES, privacyPolicyUrl: PRIVACY })).status).toBe(200)
    await page.goto('/backend/club/publication')
    await expect(page.locator('[data-crud-field-id="rulesUrl"] input')).toHaveValue(RULES)
    await expect(page.getByTestId('publication-links-hint')).toHaveCount(0)

    const violations: Record<string, unknown[]> = {}
    for (const locale of ['en', 'pl'] as const) {
      await setGuestLocale(page, locale)
      await page.goto(`/p/${clubSlug}`)
      const nav = page
        .getByTestId('public-footer')
        .getByRole('navigation', { name: uiTextIn(locale, 'club_core.public.footer.links') })
      const rules = nav.getByRole('link', { name: uiTextIn(locale, 'club_core.public.footer.rules') })
      const privacy = nav.getByRole('link', { name: uiTextIn(locale, 'club_core.public.footer.privacyPolicy') })
      await expect(rules).toHaveAttribute('href', RULES)
      await expect(rules).toHaveAttribute('target', '_blank')
      await expect(privacy).toHaveAttribute('href', PRIVACY)
      await expect(privacy).toHaveAttribute('target', '_blank')
      await expectNoPageOverflow(page, 375)
      violations[`/p/[club] (${locale})`] = await scanBlockingViolations(page, testInfo)

      await openConsents(page, clubSlug, sectionSlug, groupId)
      const formRules = page.getByTestId('enrolment-rules-link')
      await expect(formRules).toBeVisible()
      await expect(formRules).toHaveAttribute('href', RULES)
      await expect(formRules).toHaveAttribute('target', '_blank')
      await expect(formRules).toHaveText(uiTextIn(locale, 'enrolment.public.consents.rulesLink'))
      const formPolicy = page.getByTestId('enrolment-privacy-policy')
      await expect(formPolicy).toBeVisible()
      await expect(formPolicy).toHaveAttribute('href', PRIVACY)
      await expect(formPolicy).toHaveAttribute('data-source', 'club')
      await expect(formPolicy).toHaveAttribute('target', '_blank')
      await expect(formPolicy).toHaveText(uiTextIn(locale, 'enrolment.public.information.policy'))
      await expectNoPageOverflow(page, 375)
      violations[`/p/[club]/sections/[section]/apply consents (${locale})`] = await scanBlockingViolations(
        page,
        testInfo,
      )
    }
    expect(violations).toEqual(Object.fromEntries(Object.keys(violations).map((key) => [key, []])))

    // Only the rules: the hint names the privacy policy alone.
    expect((await putSettings(request, admin, { privacyPolicyUrl: null })).status).toBe(200)
    await setGuestLocale(page, 'en')
    await page.goto('/backend/club/publication')
    await expect(page.getByTestId('publication-links-hint')).toBeVisible()
    await expect(page.getByTestId('publication-links-hint-rulesUrl')).toHaveCount(0)
    await expect(page.getByTestId('publication-links-hint-privacyPolicyUrl')).toBeVisible()
  } finally {
    await club.cleanup()
  }
})
