import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { updateClubSettings } from '../_fixtures/members'
import { createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1910 (phone review round 3, #1903): a `/club` page whose record does not exist (an old link, a deleted record,
// a link from another club) shows one `h1` naming what is missing, the page's sentence in the warning alert and the
// back link — the same look on every page (`MemberNotFound` of `@vereino/ui`). Before, these states had no heading at
// all and three different looks.
test.describe.configure({ timeout: 300_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const UNKNOWN = '00000000-0000-4000-8000-000000000000'

type Locale = 'en' | 'pl'
type Case = { path: string; testId: string; title: string; message: string; back: string }

async function expectNotFound(page: Page, locale: Locale, item: Case) {
  await page.goto(item.path)
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText(uiTextIn(locale, item.title))
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.getByTestId(item.testId)).toHaveText(uiTextIn(locale, item.message))
  await expect(page.getByTestId(item.testId)).toHaveAttribute('data-status', 'information')
  await expect(page.getByRole('link', { name: uiTextIn(locale, item.back), exact: true })).toBeVisible()
}

async function useLocale(page: Page, request: APIRequestContext, adminToken: string, locale: Locale) {
  const settings = await updateClubSettings(request, adminToken, { defaultLocale: locale })
  expect(settings.status, JSON.stringify(settings.body)).toBe(200)
  await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
}

test('ISSUE-1910 not-found states of member pages have one heading and the warning look', async ({ page, request }) => {
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 375, height: 812 })
  const club = await createClub(request, 'issue-1910')
  try {
    const family = await familyFor(request, club)

    await useLocale(page, request, club.adminToken, 'pl')
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)
    for (const item of [
      {
        path: `/club/occurrences/${UNKNOWN}`,
        testId: 'club-session-missing',
        title: 'activities.club.session.notFoundTitle',
        message: 'activities.club.session.notFound',
        back: 'activities.club.session.back',
      },
      {
        path: `/club/messages/${UNKNOWN}`,
        testId: 'club-thread-not_found',
        title: 'communication.club.notFoundTitle',
        message: 'communication.club.notFound',
        back: 'communication.club.back',
      },
      {
        path: `/club/wards/${UNKNOWN}`,
        testId: 'club-ward-missing',
        title: 'people.club.ward.notFoundTitle',
        message: 'people.club.ward.notYourWard',
        back: 'people.club.ward.back',
      },
    ]) {
      await expectNotFound(page, 'pl', item)
    }

    await useLocale(page, request, club.adminToken, 'en')
    await switchBrowserUser(page, request, club, family.coach.userId, family.coach.email)
    for (const item of [
      {
        path: `/club/groups/${UNKNOWN}`,
        testId: 'club-group-not_found',
        title: 'groups.club.notFoundTitle',
        message: 'groups.club.notFound',
        back: 'groups.club.back',
      },
      {
        path: `/club/training/outlines/${UNKNOWN}`,
        testId: 'training-outline-missing',
        title: 'training.editor.notFoundTitle',
        message: 'training.editor.notFound',
        back: 'training.editor.back',
      },
    ]) {
      await expectNotFound(page, 'en', item)
    }
  } finally {
    await club.cleanup()
  }
})
