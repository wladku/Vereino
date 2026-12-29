import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createActivity, juneThirtiethNextYear } from '../_fixtures/activities'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import {
  assignRole,
  birthDateTurning,
  calendarDate,
  createClub,
  createPerson,
  createStaff,
  signInAs,
  type Club,
} from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, createSeason } from '../_fixtures/groups'
import { publish, putSettings } from '../_fixtures/publication'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-CS05 of the club start checklist spec phase 1 (`.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`, REQ-CS01,
// REQ-CS05, AC-CS01, AC-CS05; #1843). A fresh club's administrator opens `/backend`: the "Start of the club" widget is
// in the first layout with the five phase 1 steps open in runbook order, each line a link whose name carries its state.
// The first line opens the club settings; back on the dashboard, after the settings are saved the line reads done.
// With every step done the widget folds to one line naming the club, and "Show steps" opens the list again. Checked in
// `en` and `pl`, at 1280 px and 375 px (no page overflow), light and dark (axe), with no console errors. Since phase 2
// (#1844) the `people` lines (families, coaches, first coach signed in) are on the list too, with the "create the
// groups first" hint on `families`; the fold needs a child in a group and a coach who signed in. Since phase 3 (#1845)
// the `payments` lines (fees, online payment) are on the list too, marked optional, and the widget folds while both
// are still open (AC-CS04): ten lines, eight of them required. Since #1936 the optional `families_invited` line (E53)
// follows `families`, with its "after the import" hint, and stays open in the fold: eleven lines. Since #1877 the widget links the how-to guides of
// `docs/help/` in the page's language, in a new tab, folded or not. Since #2096 the required `schedule` line
// (`activities`) follows `groups` and links the new activity form: twelve lines, nine required; the fold needs a
// weekly series for the group.
test.describe.configure({ timeout: 480_000 })

const STEPS = [
  'settings',
  'structure',
  'season',
  'groups',
  'schedule',
  'families',
  'families_invited',
  'fees',
  'online_payment',
  'coaches',
  'club_page',
  'first_coach_sign_in',
]
const OPTIONAL = ['families_invited', 'fees', 'online_payment']
const REQUIRED = STEPS.filter((key) => !OPTIONAL.includes(key))

const HELP_BASE = 'https://github.com/wladku/Vereino/blob/main/docs/help'

async function setLocale(page: Page, locale: 'pl' | 'en'): Promise<void> {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

async function openDashboard(page: Page): Promise<void> {
  await page.goto('/backend')
  await expect(page.getByTestId('club-start-checklist')).toBeVisible({ timeout: 30_000 })
}

function stepLine(page: Page, key: string) {
  return page.getByTestId(`club-start-step-${key}`)
}

/** The steps whose words run under their tags: a squeezed column does not widen the page, so measure the words. */
async function stepsUnderTheirTags(page: Page): Promise<(string | null)[]> {
  return page.locator('li[data-testid^="club-start-step-"]').evaluateAll((items) =>
    items
      .filter((item) => {
        const text = item.querySelector('[data-testid="club-start-step-text"]')
        const tags = item.querySelector('[data-testid="club-start-step-tags"]')?.getBoundingClientRect()
        if (!text || !tags) return true
        const range = document.createRange()
        range.selectNodeContents(text)
        return [...range.getClientRects()].some(
          (word) =>
            word.right > tags.left && word.left < tags.right && word.bottom > tags.top && word.top < tags.bottom,
        )
      })
      .map((item) => item.getAttribute('data-testid')),
  )
}

async function finishSetUp(request: APIRequestContext, club: Club, token: string, slug: string): Promise<void> {
  const section = await createStructure(request, token, 'sections', { name: 'Akademia' })
  const place = await createStructure(request, token, 'places', { name: 'Orlik', kind: 'pitch' })
  await createSeason(request, token, { name: 'Sezon bieżący', startsOn: calendarDate(-30), endsOn: calendarDate(300) })
  const group = await createGroup(request, token, { sectionId: section, name: 'Żaki', kind: 'team' })
  // Schedule: a weekly series for the group (#2096).
  const today = calendarDate()
  await createActivity(request, token, {
    groupId: group,
    name: 'Trening Żaków',
    type: 'training',
    placeId: place,
    recurrenceRule: `FREQ=WEEKLY;BYDAY=TU;UNTIL=${juneThirtiethNextYear(today).until}`,
    startsOn: today,
    startTime: '17:00',
    endTime: '18:30',
  })
  // Families: a child in the group; coaches: a coach of the group who signed in (#1844).
  const child = await createPerson(request, token, {
    firstName: 'Ola',
    lastName: 'Żak',
    birthDate: birthDateTurning(8),
  })
  await addMembership(request, token, {
    groupId: group,
    personId: child,
    role: 'participant',
    validFrom: calendarDate(-1),
  })
  // `signInBrowser` ended `club.adminToken` (lesson `sign-in-browser-ends-the-api-token`): use the fresh token; the
  // spread keeps `extraUserIds`, so the cleanup still removes the coach's user.
  const coach = await createStaff(
    request,
    { ...club, adminToken: token },
    {
      firstName: 'Marek',
      lastName: 'Trener',
      birthDate: birthDateTurning(35),
    },
  )
  await assignRole(request, token, { personId: coach.personId, role: 'coach', validFrom: '2020-01-01' })
  await addMembership(request, token, {
    groupId: group,
    personId: coach.personId,
    role: 'coach',
    validFrom: calendarDate(-1),
  })
  await signInAs(request, club, coach.userId, coach.email)
  await publish(request, token, slug, [])
}

test('TEST-CS05 the start checklist widget on the administrator dashboard', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'cs05')
  const consoleErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  try {
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const token = await getAuthToken(request, club.tenant.email, password)
    await page.setViewportSize({ width: 1280, height: 900 })

    // A fresh club: twelve open lines in runbook order, the widget in the first layout.
    await openDashboard(page)
    const widget = page.getByTestId('club-start-checklist')
    await expect(widget.locator('li[data-testid^="club-start-step-"]')).toHaveCount(STEPS.length)
    const keys = await widget
      .locator('li[data-testid^="club-start-step-"]')
      .evaluateAll((items) => items.map((item) => item.getAttribute('data-testid')))
    expect(keys).toEqual(STEPS.map((key) => `club-start-step-${key}`))
    for (const key of STEPS) await expect(stepLine(page, key)).toHaveAttribute('data-state', 'open')
    await expect(page.getByTestId('club-start-checklist-progress')).toContainText(
      uiText('club_core.startChecklist.progress', { params: { done: '0', total: '9' } }),
    )
    // The optional lines carry the "Optional" tag; the required ones do not (AC-CS04, #1845).
    for (const key of OPTIONAL) {
      await expect(stepLine(page, key)).toContainText(uiText('club_core.startChecklist.optional'))
    }
    await expect(stepLine(page, 'settings')).not.toContainText(uiText('club_core.startChecklist.optional'))
    await expect(stepLine(page, 'fees').getByRole('link').first()).toHaveAttribute('href', '/backend/payments/fees')
    await expect(stepLine(page, 'online_payment').getByRole('link').first()).toHaveAttribute(
      'href',
      '/backend/payments/online',
    )
    // The schedule line opens the new activity form and also links the activities list (#2096).
    await expect(stepLine(page, 'schedule').getByRole('link').first()).toHaveAttribute(
      'href',
      '/backend/activities/activities/create',
    )
    await expect(stepLine(page, 'schedule').locator('a[href="/backend/activities/activities"]')).toBeVisible()
    // The badge text is part of the link's name (never the colour alone).
    await expect(stepLine(page, 'settings').getByRole('link').first()).toContainText(
      uiText('club_core.startChecklist.state.open'),
    )

    // The settings line also links Publication, where the club phone is edited (QA of PR #1854).
    await expect(
      stepLine(page, 'settings').getByRole('link', { name: uiText('club_core.startChecklist.steps.settings.extra.0') }),
    ).toHaveAttribute('href', '/backend/club/publication')

    // The first line opens its page; back on the dashboard, the saved settings read done after a refresh.
    await stepLine(page, 'settings').getByRole('link').first().click()
    await expect(page).toHaveURL(/\/backend\/club\/settings/)
    const saved = await putSettings(request, token, {
      shortName: 'KS Victoria',
      bankAccount: '61109010140000071219812874',
      contactPhone: '+48 600 100 200',
    })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    await page.goBack()
    await openDashboard(page)
    await expect(stepLine(page, 'settings')).toHaveAttribute('data-state', 'done')
    await expect(stepLine(page, 'structure')).toHaveAttribute('data-state', 'open')
    // The structure line also links the places.
    await expect(stepLine(page, 'structure').locator('a[href="/backend/club/places"]')).toBeVisible()

    // Both locales, desktop and phone, light and dark.
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      for (const width of [1280, 375]) {
        await page.setViewportSize({ width, height: width < 768 ? 740 : 900 })
        await openDashboard(page)
        await expect(stepLine(page, 'settings')).toContainText(
          uiTextIn(locale, 'club_core.startChecklist.steps.settings.title'),
        )
        await expect(stepLine(page, 'season')).toContainText(
          uiTextIn(locale, 'groups.startChecklist.steps.season.hint'),
        )
        await expect(stepLine(page, 'schedule')).toContainText(
          uiTextIn(locale, 'activities.startChecklist.steps.schedule.hint'),
        )
        await expect(stepLine(page, 'families')).toContainText(
          uiTextIn(locale, 'people.startChecklist.steps.families.hint'),
        )
        await expect(stepLine(page, 'families_invited')).toContainText(
          uiTextIn(locale, 'people.startChecklist.steps.families_invited.hint'),
        )
        await expect(stepLine(page, 'online_payment')).toContainText(
          uiTextIn(locale, 'payments.startChecklist.steps.online_payment.title'),
        )
        // The how-to guides of docs/help in the user's language, in a new tab (#1877).
        const help = page.getByTestId('club-start-checklist-help')
        await expect(help).toContainText(uiTextIn(locale, 'club_core.startChecklist.help'))
        await expect(help).toHaveAttribute('href', `${HELP_BASE}/${locale}/README.md`)
        await expect(help).toHaveAttribute('target', '_blank')
        if (width === 375) await expectNoPageOverflow(page, 375)
        expect(await stepsUnderTheirTags(page), `${locale} ${String(width)}`).toEqual([])
        Object.assign(
          violations,
          await scanInColorSchemes(
            page,
            testInfo,
            `dashboard ${locale} ${String(width)}`,
            async () => {
              await expect(page.getByTestId('club-start-checklist')).toBeVisible({ timeout: 30_000 })
            },
            { platformBaseline: true },
          ),
        )
      }
    }
    expect(violations).toEqual({})
    await page.emulateMedia({ colorScheme: 'light' })
    await page.setViewportSize({ width: 1280, height: 900 })

    // Every required step done: the widget folds to one line naming the club, with fees and online payment still
    // open (AC-CS04); "Show steps" opens the list again.
    await finishSetUp(request, club, token, `cs05-${club.tenant.tenantId.slice(0, 8)}`)
    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      await openDashboard(page)
      const complete = page.getByTestId('club-start-checklist-complete')
      await expect(complete).toContainText(
        uiTextIn(locale, 'club_core.startChecklist.complete').replace('{club}', 'KS Victoria'),
      )
      await expect(page.getByTestId('club-start-checklist-steps')).toHaveCount(0)
      await expect(page.getByTestId('club-start-checklist-help')).toHaveAttribute(
        'href',
        `${HELP_BASE}/${locale}/README.md`,
      )
      await page.getByTestId('club-start-checklist-show').click()
      await expect(page.getByTestId('club-start-checklist-steps')).toBeVisible()
      for (const key of REQUIRED) await expect(stepLine(page, key)).toHaveAttribute('data-state', 'done')
      for (const key of OPTIONAL) await expect(stepLine(page, key)).toHaveAttribute('data-state', 'open')
    }
    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
