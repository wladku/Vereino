import { expect, test, type Page } from '@playwright/test'
import { addDays, nextWeekday, scheduleFor } from '../_fixtures/activities'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanBlockingViolations,
  switchColorScheme,
} from '../_fixtures/axe'
import { calendarDate, createClub } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { fixtureCsv, matchesOf, polishDate } from '../_fixtures/fixture-import'
import { createGroup, signedInStaff } from '../_fixtures/groups'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-FI04 (fixture import spec REQ-FI01, REQ-FI03, J-FI01; phase 1, #1853): the section's coordinator on a phone
// (375 px) opens `/club/fixtures` from the team record's link, sends a file that is not the template (the problem is
// listed in `ErrorSummary` and marked on the file field), then the template: the preview shows the rows as cards and
// takes the focus to its summary; one row is unticked with the keyboard and "Import 2 matches" writes two matches
// and focuses the success summary. The page passes axe without overflow in both locales, light and dark.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

async function pickFile(page: Page, name: string, buffer: Buffer, mimeType: string): Promise<void> {
  // The file chooser is the browser's own dialog; the test hands the file to the focused input.
  await page.getByTestId('fixtures-file').focus()
  await page.getByTestId('fixtures-file').setInputFiles({ name, mimeType, buffer })
}

test('TEST-FI04 the coordinator imports fixtures on the phone with the keyboard; bad file, preview cards, untick, success; axe in both locales, light and dark', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-fi04')
  try {
    const admin = club.adminToken
    const { academy } = await scheduleFor(request, club)
    // A long place name must not push the home-place select past the phone's edge (`expectNoPageOverflow` below).
    await createStructure(request, admin, 'places', {
      name: 'Orlik przy Szkole Podstawowej - boisko ze sztuczną nawierzchnią',
      kind: 'pitch',
      capacityGroups: 1,
    })
    const seniors = await createGroup(request, admin, { sectionId: academy, name: 'Seniorzy', kind: 'team' })
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Krzysztof',
      lastName: 'Terminarz',
      role: 'coordinator',
      sectionId: academy,
    })
    const first = nextWeekday(addDays(calendarDate(), 7), 'SA')
    const template = fixtureCsv([
      [polishDate(first), '16:00', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '1'],
      [polishDate(addDays(first, 7)), '15:00', 'Orzeł Wólka', 'KS Victoria', 'Stadion Wólka', '2'],
      [polishDate(addDays(first, 14)), '16:00', 'KS Victoria', 'LKS Brzoza', 'Boisko A', '3'],
    ])

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.context().addCookies([{ name: 'locale', value: 'en', url: BASE_URL }])
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)
    const violations: Record<string, unknown> = {}
    const scan = async (label: string) => {
      await expectNoPageOverflow(page)
      const found = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
      if (found.length > 0) violations[label] = found
    }

    // --- The team record's link opens the page with the team chosen ---
    // #2037: a failed `activities.manage` check is retried, so the link still appears without a reload.
    let dropped = 0
    await page.route('**/api/auth/feature-check', async (route) => {
      const body = route.request().postData() ?? ''
      if (dropped === 0 && body.includes('"activities.manage"') && !body.includes(',')) {
        dropped += 1
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' })
        return
      }
      await route.fallback()
    })
    await page.goto(`/backend/groups/groups/${seniors}`)
    const link = page.getByTestId('group-import-fixtures-link')
    await expect(link).toBeVisible()
    expect(dropped).toBe(1)
    await page.unrouteAll({ behavior: 'wait' })
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/club/fixtures\\?groupId=${seniors}`))
    await expect(page.getByTestId('fixtures-team')).toHaveValue(seniors)

    // --- A file that is not the template: listed in the summary and marked on the field ---
    await pickFile(page, 'notatki.csv', Buffer.from('a,b\n1,2\n', 'utf8'), 'text/csv')
    await page.getByTestId('fixtures-preview').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('fixtures-problems')).toBeVisible()
    // The page names the missing columns in its own language (the signed-in user's, which may differ from the
    // cookie), so each locale's message carries that locale's column names.
    const columnsMissing = (['en', 'pl'] as const).map((locale) =>
      uiTextIn(locale, 'activities.fixtures.fileProblems.columns_missing').replace(
        '{columns}',
        ['date', 'time', 'home', 'away']
          .map((column) => uiTextIn(locale, `activities.fixtures.columns.${column}`))
          .join(', '),
      ),
    )
    await expect(page.getByTestId('fixtures-file-error')).toContainText(
      new RegExp(columnsMissing.map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')),
    )
    await expect(page.getByTestId('fixtures-file')).toHaveAttribute('aria-invalid', 'true')
    for (const colorScheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, colorScheme)
      await scan(`/club/fixtures bad file (en, ${colorScheme})`)
    }
    await switchColorScheme(page, 'light')

    // --- The template: cards, focus to the summary ---
    await pickFile(page, template.name, template.buffer, template.mimeType)
    await page.getByTestId('fixtures-preview').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('fixtures-result')).toBeVisible()
    await expect(page.getByTestId('fixtures-problems')).toHaveCount(0)
    await expect(page.getByTestId('fixtures-result').getByRole('heading').first()).toBeFocused()
    await expect(page.getByTestId('fixtures-row')).toHaveCount(3)
    await expect(page.getByTestId('fixtures-keep')).toHaveCount(3)
    await expect(page.getByTestId('fixtures-commit')).toHaveText(
      uiText('activities.fixtures.commit', { params: { count: '3' }, exact: true }),
    )
    for (const locale of ['en', 'pl'] as const) {
      for (const colorScheme of ['light', 'dark'] as const) {
        if (locale === 'pl') {
          // A reload loses the preview: the Polish pass shows the form, and the preview again.
          await page.context().addCookies([{ name: 'locale', value: 'pl', url: BASE_URL }])
          if (colorScheme === 'light') {
            await page.reload()
            await pickFile(page, template.name, template.buffer, template.mimeType)
            await page.getByTestId('fixtures-preview').focus()
            await page.keyboard.press('Enter')
            await expect(page.getByTestId('fixtures-row')).toHaveCount(3)
          }
        }
        await switchColorScheme(page, colorScheme)
        await scan(`/club/fixtures preview (${locale}, ${colorScheme})`)
      }
    }
    await switchColorScheme(page, 'light')

    // --- Untick the second row with the keyboard, import two matches ---
    const secondKeep = page.getByTestId('fixtures-keep').nth(1)
    await secondKeep.focus()
    await page.keyboard.press('Space')
    await expect(secondKeep).not.toBeChecked()
    await expect(page.getByTestId('fixtures-commit')).toHaveText(
      uiText('activities.fixtures.commit', { params: { count: '2' }, exact: true }),
    )
    await page.getByTestId('fixtures-commit').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('fixtures-done')).toBeVisible()
    await expect(page.getByTestId('fixtures-done').getByRole('heading')).toBeFocused()
    await expect(page.getByTestId('fixtures-result')).toHaveCount(0)
    for (const colorScheme of ['light', 'dark'] as const) {
      await switchColorScheme(page, colorScheme)
      await scan(`/club/fixtures done (pl, ${colorScheme})`)
    }
    await switchColorScheme(page, 'light')
    expect(await matchesOf(request, admin, seniors)).toHaveLength(2)

    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
