import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { calendarDate, createClub, createPerson, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createSection } from '../_fixtures/disciplines'
import { addMembership, createGroup } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'
import { mixedClub, vocabularyOf } from '../_fixtures/vocabulary'

// TEST-SV07 (section vocabulary spec REQ-SV03, J-SV04 step 1, phase 2; #1682): club-wide screens speak the club's
// words. A club whose only section is swimming says "Instruktor" on the people list and "Instruktorzy i płatności" on
// the payment settings; the mixed club of TEST-SV03 (football, swimming, other) says the neutral "Prowadzący". Both
// locales, desktop (the roles column is hidden on a phone). The public page part of TEST-SV07 belongs to phase 3.
test.describe.configure({ timeout: 420_000 })

type Vocabulary = 'instruction' | 'classes'

async function switchLocale(
  page: Page,
  request: Parameters<typeof updateClubSettings>[0],
  club: Club,
  locale: 'pl' | 'en',
) {
  expect((await updateClubSettings(request, club.adminToken, { defaultLocale: locale })).status).toBe(200)
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

async function expectClubWords(
  page: Page,
  request: Parameters<typeof updateClubSettings>[0],
  club: Club,
  coachName: string,
  vocabulary: Vocabulary,
) {
  // A page of the app first: the locale cookie needs its origin.
  await page.goto('/backend/people/persons')
  for (const locale of ['pl', 'en'] as const) {
    await switchLocale(page, request, club, locale)
    // The people list: the coach's role chip.
    await page.goto('/backend/people/persons')
    const row = page.getByRole('row').filter({ hasText: coachName })
    await expect(
      row.getByText(uiTextIn(locale, `people.persons.roleBadges.coach__${vocabulary}`), { exact: true }),
    ).toBeVisible()
    await expectNoPageOverflow(page)
    // The payment settings: the form's title names the club's words.
    await page.goto('/backend/payments/settings')
    await expect(
      page.getByText(uiTextIn(locale, `payments.settings.title__${vocabulary}`), { exact: true }).first(),
    ).toBeVisible()
    await expectNoPageOverflow(page)
  }
}

test('TEST-SV07 club-wide screens: a swimming-only club says "instruktor", a mixed club "prowadzący"', async ({
  page,
  request,
}) => {
  test.setTimeout(420_000)
  const swimming = await createClub(request, 'test-sv07-swim')
  const mixed = await createClub(request, 'test-sv07-mixed')
  try {
    // The swimming-only club: one swimming section, one group and its instructor.
    const pool = await createSection(request, swimming.adminToken, { name: 'Basen', discipline: 'swimming' })
    const group = await createGroup(request, swimming.adminToken, { sectionId: pool, name: 'Delfinki', kind: 'team' })
    const coachId = await createPerson(request, swimming.adminToken, {
      firstName: 'Irena',
      lastName: 'Basenowa',
      birthDate: '1990-05-05',
    })
    await addMembership(request, swimming.adminToken, {
      groupId: group,
      personId: coachId,
      role: 'coach',
      validFrom: calendarDate(-30),
    })
    expect((await vocabularyOf(request, swimming.adminToken)).club).toBe('instruction')

    // The mixed club: football and swimming sections and a hidden "other" one; the instructor coaches in both.
    await mixedClub(request, mixed)
    expect((await vocabularyOf(request, mixed.adminToken)).club).toBe('classes')

    page.setDefaultTimeout(30_000)
    // Desktop: the people list hides its roles column (priority 2) on a phone.
    await page.setViewportSize({ width: 1280, height: 900 })
    // The browser sign-in ends the administrator's API tokens (lesson `sign-in-browser-ends-the-api-token`).
    const swimmingPassword = await signInBrowser(page, request, swimming, swimming.adminUserId, swimming.tenant.email)
    swimming.adminToken = await getAuthToken(request, swimming.tenant.email, swimmingPassword)
    await expectClubWords(page, request, swimming, 'Basenowa Irena', 'instruction')

    // The browser sign-in ends the administrator's API tokens (lesson `sign-in-browser-ends-the-api-token`).
    const mixedPassword = await signInBrowser(page, request, mixed, mixed.adminUserId, mixed.tenant.email)
    mixed.adminToken = await getAuthToken(request, mixed.tenant.email, mixedPassword)
    await expectClubWords(page, request, mixed, 'Instruktor Irena', 'classes')
  } finally {
    await mixed.cleanup()
    await swimming.cleanup()
  }
})
