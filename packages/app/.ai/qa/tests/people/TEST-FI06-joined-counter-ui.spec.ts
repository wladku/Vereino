import { expect, test, type Page } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { bulkFamilies, bulkStaff, previewBulk, sendBulk } from '../_fixtures/bulk-invitations'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { uiText } from '../_fixtures/ui-text'

// Family invitations after the import spec phase 2 (#1847; REQ-FI03, REQ-FI04, J-FI02, J-FI03, AC-FI04, AC-FI05):
// TEST-FI06 — the joined counter where staff see it, on the TEST-FI05 families (Bogdan invited). The administrator's
// dashboard widget "Families joined" shows "1 of 6 joined" and each group's row; the Orliki row opens the panel page with
// Orliki selected. The coach of Orliki at 375 px sees "1 of 3 joined" next to **Invite families** on the group page and
// the counter card (Joined 1, Invited 1, Not invited 0, No e-mail 1) on `/club/invitations`, in pl and en, light and
// dark, without the coordinator's button. The coordinator of the section opens **Invite families (2)**, sees Anna and
// Ewa in the bottom sheet and sends: "Invited: 2". No 403/404 reaches the browser on these pages, nor on Today for a
// guardian (ISSUE-483 rule), and the console stays clean. #1900: an empty list names its reason with one next step and
// no name or number — the coach's new group "Skrzaty" without participants ("no families", pl and en), and the
// coordinator's sheet after sending, where only the club office's families are left ("needs office").
test.describe.configure({ timeout: 420_000 })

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

test('TEST-FI06 the administrator, the coach and the coordinator see the joined counter; the coordinator sends', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-fi06')
  try {
    const families = await bulkFamilies(request, club, 'test-fi06')
    const [anna, bogdan, ewa] = families.toInvite
    const invited = await sendBulk(request, club.adminToken, { personIds: [bogdan.personId] })
    expect(invited.body?.invited, JSON.stringify(invited.body)).toBe(1)
    const { coach, coordinator } = await bulkStaff(request, club, families)
    page.setDefaultTimeout(30_000)
    const watched = watch(page)

    // The administrator's dashboard widget: totals and one row per group; the Orliki row opens the panel page.
    await page.setViewportSize({ width: 1280, height: 900 })
    const adminPassword = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    // The browser sign-in ended the administrator's API token (lesson `sign-in-browser-ends-the-api-token`).
    club.adminToken = await getAuthToken(request, club.tenant.email, adminPassword)
    // The first backend page after the browser sign-in has no organization switcher cookies, so the switcher's answer
    // bumps the scope version and the platform dashboard reloads its layout, remounting every widget: a screenshot
    // taken then holds a detached element (#1926; lesson `admin-lists-load-once-scope-seed`). Reload once the switcher
    // has stored the scope: the seeded page loads the dashboard once.
    const switcherAnswered = page.waitForResponse((response) =>
      response.url().includes('/api/directory/organization-switcher'),
    )
    await page.goto('/backend')
    await switcherAnswered
    await expect
      .poll(async () => (await page.context().cookies()).some((cookie) => cookie.name === 'om_selected_org'))
      .toBe(true)
    await page.reload()
    const widget = page.getByTestId('families-joined-widget')
    await expect(widget.getByTestId('families-joined-total')).toHaveText(
      uiText('people.invitations.summary.joinedOf', { exact: true, params: { joined: 1, families: 6 } }),
    )
    await expect(widget.getByTestId('families-joined-row')).toHaveCount(2)
    const orlikiRow = widget.locator(`[data-group-id="${families.orliki}"]`)
    await expect(orlikiRow.getByTestId('families-joined-row-joined')).toHaveText(
      uiText('people.invitations.summary.joinedOf', { exact: true, params: { joined: 1, families: 3 } }),
    )
    await widget.screenshot({ path: testInfo.outputPath('fi06-widget-1280.png') })
    await orlikiRow.click()
    await page.waitForURL(new RegExp(`/backend/people/invitations\\?groupId=${families.orliki}`))
    await expect(page.getByTestId('people-bulk-count-toInvite')).toHaveText('1')

    // #1900: the coach also coaches "Skrzaty", a group of the section without participants yet.
    const skrzaty = await createGroup(request, club.adminToken, {
      sectionId: families.section,
      name: 'Skrzaty',
      kind: 'team',
    })
    await addMembership(request, club.adminToken, {
      groupId: skrzaty,
      personId: coach.personId,
      role: 'coach',
      validFrom: calendarDate(),
    })

    // The coach of Orliki on the phone: the group page's subtitle and the counter card, pl and en.
    await switchBrowserUser(page, request, club, coach.userId, coach.email)
    await page.setViewportSize({ width: 375, height: 812 })
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      await page.goto(`/club/groups/${families.orliki}`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('club-group-families-joined')).toHaveText(
        uiText('groups.club.familiesJoined', { exact: true, params: { joined: 1, families: 3 } }),
      )
      await page.getByTestId('club-group-invite-families').click()
      await page.waitForURL(/\/club\/invitations\?groupId=/)
      const card = page.getByTestId('club-invitations-summary')
      await expect(card.getByTestId('club-invitations-summary-joined-of')).toHaveText(
        uiText('people.invitations.summary.joinedOf', { exact: true, params: { joined: 1, families: 3 } }),
      )
      for (const [cell, value] of [
        ['joined', '1'],
        ['invited', '1'],
        ['notInvited', '0'],
        ['noEmail', '1'],
      ] as const) {
        await expect(card.getByTestId(`club-invitations-summary-${cell}`).locator('dd')).toHaveText(value)
      }
      // Bogdan, invited, is on the pending list below the card; the coach has no bulk button.
      await expect(page.getByTestId('club-invitations-family').filter({ hasText: 'Bielski' })).toBeVisible()
      await expect(page.getByTestId('club-invitations-bulk-open')).toHaveCount(0)
      await page.screenshot({ path: testInfo.outputPath(`fi06-coach-${locale}-375.png`), fullPage: true })

      // #1900: Skrzaty's counter says why it is empty and what happens next, nothing else.
      await page.goto(`/club/invitations?groupId=${skrzaty}`)
      const empty = page.getByTestId('club-invitations-summary-empty')
      await expect(empty).toHaveAttribute('data-reason', 'no_families')
      // Like the counter checks above, the texts match either locale: the second pass may still render pl.
      const [reason, next] = [empty.locator('p').first(), empty.locator('p').last()]
      await expect(reason).toHaveText(uiText('people.invitations.summary.emptyReason.noFamilies', { exact: true }))
      await expect(next).toHaveText(uiText('people.invitations.summary.emptyReason.noFamiliesNext', { exact: true }))
      await expectNoPageOverflow(page, 375)
      await page.screenshot({ path: testInfo.outputPath(`fi06-coach-empty-${locale}-375.png`), fullPage: true })
    }
    await page.goto(`/club/invitations?groupId=${families.orliki}`)
    await prepareForAccessibilityScan(page)
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/invitations counter',
      async () => {
        await expect(page.getByTestId('club-invitations-summary')).toBeVisible()
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})
    await expectNoPageOverflow(page, 375)

    // The coordinator of the section: **Invite families (2)** opens the sheet with Anna and Ewa, and sends.
    await switchBrowserUser(page, request, club, coordinator.userId, coordinator.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club/invitations')
    await expect(page.getByTestId('club-invitations-summary')).toBeVisible()
    const open = page.getByTestId('club-invitations-bulk-open')
    await expect(open).toHaveText(uiText('people.invitations.bulk.phone.open', { exact: true, params: { count: 2 } }))
    await open.click()
    const sheet = page.getByTestId('club-invitations-bulk-sheet')
    await expect(sheet.getByTestId('club-invitations-bulk-count-toInvite')).toHaveText('2')
    const names = sheet.getByTestId('club-invitations-bulk-names')
    for (const guardian of [anna, ewa]) await expect(names).toContainText(`${guardian.firstName} ${guardian.lastName}`)
    await expect(names).not.toContainText(bogdan.lastName)
    // Every family of the section is in the coordinator's reach: no line about the club office (hidden at zero, #1902).
    await expect(sheet.getByTestId('club-invitations-bulk-held')).toHaveCount(0)
    await expectNoPageOverflow(page, 375)
    await page.screenshot({ path: testInfo.outputPath('fi06-coordinator-sheet-375.png'), fullPage: true })
    await sheet.getByTestId('club-invitations-bulk-send').click()
    const result = sheet.getByTestId('club-invitations-bulk-result')
    await expect(result).toContainText(uiText('people.invitations.bulk.result', { params: { invited: 2, failed: 0 } }))
    await expect(result).toBeFocused()
    // #1900: Cezary (no e-mail), Dorota (no birth date) and Zenon (shared e-mail) are left: the club office's families.
    const sheetEmpty = sheet.getByTestId('club-invitations-bulk-empty')
    await expect(sheetEmpty).toHaveAttribute('data-reason', 'needs_office')
    await expect(sheetEmpty).toContainText(uiText('people.invitations.bulk.phone.emptyReason.needsOffice'))
    for (const guardian of [families.noEmail, families.sharedEmail]) {
      await expect(sheetEmpty).not.toContainText(guardian.lastName)
    }
    await page.screenshot({ path: testInfo.outputPath('fi06-coordinator-sheet-empty-375.png'), fullPage: true })
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    // Bartek's and Ela's families are now invited (Ala's has joined through Jan already).
    await expect(page.getByTestId('club-invitations-summary-invited').locator('dd')).toHaveText('2')
    expect((await previewBulk(request, club.adminToken)).body?.counts).toMatchObject({ toInvite: 0, invited: 3 })

    // A guardian on Today: nothing of the counter, and no refusal reaches the browser (ISSUE-483 rule).
    await switchBrowserUser(page, request, club, families.joined.userId, String(families.joined.email))
    await page.goto('/club')
    await expect(page.getByTestId('club-invitations-summary')).toHaveCount(0)

    expect(watched.errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
