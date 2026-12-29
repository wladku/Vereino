import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test'
import { expectNoPageOverflow, scanBlockingViolations } from '../_fixtures/axe'
import { call, createClub, createPerson } from '../_fixtures/club'
import { create, signInBrowser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import { uiText } from '../_fixtures/ui-text'

// A "possible duplicate" warning when a person is added by hand (#2098, gap analysis round 4 P45). The read route
// `POST /api/people/persons/duplicates` runs the existing `people.duplicateCandidates` matcher in the caller's club:
// the same names and birth date (case and diacritics ignored), or an adult's e-mail or phone. It lists only persons
// the caller may read, never their contact data; another club's administrator gets nothing and a coordinator without
// `people.manage` gets 403. The warning never blocks: the same person can still be created. In the browser the panel
// person form and the in-place create of the add-guardian flow show the candidates as links to their records, in
// Polish and English, at 375 px, without blocking axe violations, console errors or refused API calls.
test.describe.configure({ timeout: 360_000 })

type Candidate = { id: string; firstName: string; lastName: string; birthDate: string | null; reasons: string[] }
type Preview = { items?: Candidate[]; total?: number }

const CHILD = { firstName: 'Zofia', lastName: 'Nowak-Żak', birthDate: '2016-05-10' }
const ADULT = { firstName: 'Anna', lastName: 'Nowak', birthDate: '1985-03-02', email: 'anna.nowak@example.org' }

async function preview(request: APIRequestContext, token: string, body: Record<string, unknown>) {
  return call<Preview>(request, 'POST', '/api/people/persons/duplicates', token, { data: body })
}

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

function watch(page: Page): { errors: string[] } {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    const url = response.url()
    if (url.includes('/api/') && (response.status() === 403 || response.status() === 404)) {
      errors.push(`${String(response.status())} ${url}`)
    }
  })
  return { errors }
}

async function checkPage(page: Page, testInfo: TestInfo, name: string) {
  await expectNoPageOverflow(page, 375)
  expect(await scanBlockingViolations(page, testInfo, { platformBaseline: true })).toEqual([])
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('ISSUE-2098 a person added by hand warns about possible duplicates and still saves', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-2098')
  const other = await createClub(request, 'issue-2098-other')
  try {
    const childId = await createPerson(request, club.adminToken, CHILD)
    const adultId = await createPerson(request, club.adminToken, ADULT)
    // The other club has the same child: its record must never show in this club's answer, nor this club's in its.
    const otherChildId = await createPerson(request, other.adminToken, CHILD)

    // The name match ignores case and diacritics, and the answer carries no contact data.
    const byName = await preview(request, club.adminToken, {
      firstName: ' zofia ',
      lastName: 'NOWAK-ZAK',
      birthDate: CHILD.birthDate,
    })
    expect(byName.status, JSON.stringify(byName.body)).toBe(200)
    expect(byName.body?.items).toEqual([
      expect.objectContaining({ id: childId, firstName: CHILD.firstName, reasons: ['name_birth_date'] }),
    ])
    expect(JSON.stringify(byName.body)).not.toContain(otherChildId)
    // An adult's e-mail and phone match without the name; no e-mail or phone is returned.
    const byEmail = await preview(request, club.adminToken, { email: ' ANNA.NOWAK@example.org ' })
    expect(byEmail.status).toBe(200)
    expect(byEmail.body?.items?.map((item) => [item.id, item.reasons])).toEqual([[adultId, ['email']]])
    expect(JSON.stringify(byEmail.body)).not.toContain(ADULT.email)
    // Nothing matches a different birth date.
    const noMatch = await preview(request, club.adminToken, { ...CHILD, birthDate: '2016-05-11' })
    expect(noMatch.body?.items).toEqual([])
    // The other club's administrator sees only the own club's record.
    const otherAnswer = await preview(request, other.adminToken, CHILD)
    expect(otherAnswer.body?.items?.map((item) => item.id)).toEqual([otherChildId])
    // A coordinator holds `people.view` but not `people.manage`: refused, nothing listed.
    const sectionId = await create(request, club.adminToken, 'sections', { name: 'Sekcja ISSUE-2098' })
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Kora',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId,
    })
    const refused = await preview(request, coordinator.token, CHILD)
    expect(refused.status).toBe(403)
    expect(JSON.stringify(refused.body)).not.toContain(childId)
    // A warning, not a block: the same person can still be created.
    const sameAgain = await createPerson(request, club.adminToken, { ...CHILD, lastName: 'Nowak-Zak' })
    expect(sameAgain).not.toBe(childId)

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const watched = watch(page)
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)

    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      // The panel person form: the warning appears once the names and the birth date are typed.
      await page.goto('/backend/people/persons/create')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.locator('[data-crud-field-id="firstName"] input')).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath(`issue-2098-person-form-empty-${locale}.png`), fullPage: true })
      await page.locator('[data-crud-field-id="firstName"] input').fill(CHILD.firstName)
      await page.locator('[data-crud-field-id="lastName"] input').fill(CHILD.lastName)
      await page.locator('[data-crud-field-id="birthDate"] input').fill(CHILD.birthDate)
      const warning = page.getByTestId('people-duplicate-warning')
      await expect(warning).toContainText(uiText('people.duplicates.title'))
      await expect(warning).toContainText(uiText('people.duplicates.reason.name_birth_date'))
      const links = warning.getByRole('link')
      await expect(links).toHaveCount(2)
      await expect(warning.locator(`[data-person-id="${childId}"] a`)).toHaveAttribute(
        'href',
        `/backend/people/persons/${childId}`,
      )
      await expect(warning.locator(`[data-person-id="${childId}"] a`)).toHaveAttribute('target', '_blank')
      await checkPage(page, testInfo, `issue-2098-person-form-${locale}`)
    }

    // The user can still save: the new person opens on its guardianship tab.
    await page
      .getByRole('button', { name: uiText('people.common.create', { exact: true }) })
      .first()
      .click()
    await expect(page).toHaveURL(/\/backend\/people\/persons\/[0-9a-f-]{36}\?tab=guardianship/)
    const newChildId = /persons\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? ''
    expect([childId, sameAgain]).not.toContain(newChildId)

    // The add-guardian flow: the in-place create warns about the adult with the same e-mail.
    await page.getByRole('button', { name: uiText('people.guardianships.add.guardian', { exact: true }) }).click()
    await page.getByPlaceholder(uiText('people.guardianships.fields.person.search')).fill('Ania Nowakowska')
    const personHint = page.getByTestId('people-guardianship-person-hint')
    await expect(personHint).toContainText(uiText('people.picker.person.noMatch'))
    await personHint.getByTestId('people-guardianship-person-hint-create').click()
    const dialog = page.getByTestId('people-guardianship-person-create')
    await dialog.getByLabel(uiText('people.persons.fields.email', { exact: true })).fill(ADULT.email)
    const dialogWarning = dialog.getByTestId('people-guardianship-person-duplicates')
    await expect(dialogWarning).toContainText(uiText('people.duplicates.reason.email'))
    await expect(dialogWarning.locator(`[data-person-id="${adultId}"] a`)).toHaveAttribute(
      'href',
      `/backend/people/persons/${adultId}`,
    )
    await checkPage(page, testInfo, 'issue-2098-guardian-create-en')
    // Still saved: the new person is created and selected.
    await dialog.getByTestId('people-guardianship-person-create-submit').click()
    await expect(dialog).toHaveCount(0)
    expect(watched.errors).toEqual([])
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
