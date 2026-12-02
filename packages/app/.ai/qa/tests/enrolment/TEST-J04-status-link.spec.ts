import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { emailsTo } from '../_fixtures/communication'
import { publicCall } from '../_fixtures/declaration-links'
import {
  NEW_LINK_SUBJECT,
  applicationIn,
  applicationStatus,
  childApplication,
  confirmedApplication,
  createGroup,
  openApplications,
  publicApplicationsApi,
  statusToken,
} from '../_fixtures/enrolment'
import { uiText } from '../_fixtures/ui-text'

// TEST-J04 (section sign-up form spec phase 2, E26-S03 #799; REQ-J09, AC-J05): the status link shows the state of
// that application only and lets the applicant withdraw it; asking for a new link by e-mail answers 202 for any
// address and replaces the old link, which stops working; a withdrawn application moves to Closed with an e-mail; a
// second withdrawal answers 409. In the browser (AC-J05, #1034), at 375 px in en and pl, axe clean in light and dark,
// no sideways scroll: the status page P-J4 shows the state; a link that no longer works offers "Send me a new link",
// the new link replaces the old one, and the applicant withdraws through the dialog. The administrator opens the
// back-office list B-J1 and one application.
test.describe.configure({ timeout: 600_000 })

test('TEST-J04 status link, new link and withdrawal', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-j04-status')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `j04-${tag}`
    const sectionSlug = `pilka-${tag}`
    const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna J04' })
    const group = await createGroup(request, admin, {
      sectionId: section,
      name: 'Żaki',
      kind: 'class_group',
      ageFrom: 7,
      ageTo: 9,
    })
    await openApplications(request, club, { clubSlug, sectionId: section, sectionSlug, groupIds: [group] })

    const email = `anna-${tag}@example.test`
    const { statusToken: first } = await confirmedApplication(clubSlug, sectionSlug, childApplication(email))
    const status = await applicationStatus(clubSlug, first)
    expect(status.status, status.text).toBe(200)
    expect(status.body).toMatchObject({
      state: 'new',
      sectionName: 'Piłka nożna J04',
      canWithdraw: true,
      groupName: null,
    })
    expect(status.text).not.toContain(email)

    // A new link for the address; any other address gets the same answer.
    const unknown = await publicCall('POST', publicApplicationsApi(clubSlug, 'resend-link'), {
      email: `nobody-${tag}@example.test`,
    })
    expect(unknown.status, unknown.text).toBe(202)
    const asked = await publicCall('POST', publicApplicationsApi(clubSlug, 'resend-link'), { email })
    expect(asked.status, asked.text).toBe(202)
    expect(asked.body).toEqual(unknown.body)
    const second = await statusToken(email, NEW_LINK_SUBJECT)
    expect(second).not.toBe(first)
    const old = await applicationStatus(clubSlug, first)
    expect(old.status, old.text).toBe(410)

    const withdrawn = await publicCall('POST', publicApplicationsApi(clubSlug, 'withdraw'), { token: second })
    expect(withdrawn.status, withdrawn.text).toBe(200)
    await expect.poll(() => emailsTo(email, 'Application withdrawn').length).toBe(1)
    const after = await applicationStatus(clubSlug, second)
    expect(after.status, after.text).toBe(200)
    expect(after.body).toMatchObject({ state: 'withdrawn', canWithdraw: false })
    const twice = await publicCall('POST', publicApplicationsApi(clubSlug, 'withdraw'), { token: second })
    expect(twice.status, twice.text).toBe(409)
    expect(twice.body?.code).toBe('application_state_conflict')

    expect(await applicationIn(request, admin, 'new', 'Ola Nowak')).toBeUndefined()
    expect(await applicationIn(request, admin, 'closed', 'Ola Nowak')).toMatchObject({ state: 'withdrawn' })

    // The status page P-J4 on the phone.
    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    const statusPage = (token: string) => `/p/${clubSlug}/applications/status/${token}`
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      const address = `ewa-${locale}-${tag}@example.test`
      const { statusToken: browserFirst } = await confirmedApplication(
        clubSlug,
        sectionSlug,
        childApplication(address, { participantFirstName: `Ewa${locale}` }),
      )

      // The state of the application; reading it spends nothing, so the scan may reload the page.
      await page.goto(statusPage(browserFirst))
      const shown = async (): Promise<void> => {
        await expect(page.getByTestId('enrolment-status-state')).toHaveAttribute('data-state', 'new')
        await expect(page.getByTestId('enrolment-status-section')).toHaveText('Piłka nożna J04')
        await expect(page.getByTestId('enrolment-withdraw')).toBeVisible()
      }
      await shown()
      await expect(page.getByTestId('enrolment-status-state')).toContainText(
        uiText('enrolment.public.status.state.new'),
      )
      await expect(page.locator('body')).not.toContainText(address)
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `P-J4 status (${locale})`, shown))

      // A link that no longer works offers a new one by e-mail.
      await page.goto(statusPage(`unknown-${tag}`))
      const expiredShown = async (): Promise<void> => {
        await expect(page.getByTestId('enrolment-status-expired')).toBeVisible()
        await expect(page.getByTestId('enrolment-new-link-form')).toBeVisible()
      }
      await expiredShown()
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `P-J4 expired (${locale})`, expiredShown))
      await page.getByTestId('enrolment-new-link-submit').click()
      await expect(page.getByTestId('enrolment-field-error-email')).toBeVisible()
      await page.getByTestId('enrolment-new-link-email').fill(address)
      await page.getByTestId('enrolment-new-link-submit').click()
      await expect(page.getByTestId('enrolment-new-link-sent')).toBeVisible()
      const browserSecond = await statusToken(address, NEW_LINK_SUBJECT)
      expect(browserSecond).not.toBe(browserFirst)

      // The old link stops working; the new one shows the application and withdraws it through the dialog.
      await page.goto(statusPage(browserFirst))
      await expect(page.getByTestId('enrolment-status-expired')).toBeVisible()
      await page.goto(statusPage(browserSecond))
      await shown()
      await page.getByTestId('enrolment-withdraw').click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await expect(dialog).toContainText('Piłka nożna J04')
      await expectNoPageOverflow(page, 375)
      await page.getByTestId('enrolment-withdraw-confirm').click()
      await expect(dialog).toBeHidden()
      await expect(page.getByTestId('enrolment-withdrawn')).toBeVisible()
      await expect(page.getByTestId('enrolment-status-state')).toHaveAttribute('data-state', 'withdrawn')
      await expect(page.getByTestId('enrolment-withdraw')).toHaveCount(0)
      await expect.poll(() => emailsTo(address, 'Application withdrawn').length).toBe(1)
    }
    expect(violations).toEqual({})

    // The administrator's back office B-J1: the list and one application.
    await page.setViewportSize({ width: 1280, height: 900 })
    const closed = await applicationIn(request, admin, 'closed', 'Ewaen Nowak')
    expect(closed, 'the withdrawn application in Closed').toBeTruthy()
    // Signing the browser in ends the administrator's API token (lesson `sign-in-browser-ends-the-api-token`).
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const backofficeViolations: Record<string, unknown> = {}
    await page.goto('/backend/enrolment/applications?tab=closed')
    const listShown = async (): Promise<void> => {
      await expect(page.getByTestId('enrolment-list')).toHaveAttribute('data-tab', 'closed')
      await expect(page.getByTestId('enrolment-row').filter({ hasText: 'Ewaen Nowak' })).toBeVisible()
    }
    await listShown()
    Object.assign(
      backofficeViolations,
      await scanInColorSchemes(page, testInfo, 'B-J1 list', listShown, { platformBaseline: true }),
    )
    // On a tablet the table is wider than its scroll wrapper: the participant link keeps that region reachable by
    // keyboard (axe `scrollable-region-focusable`; CI fonts made it overflow at 1280 px too, #1034).
    await page.setViewportSize({ width: 768, height: 1024 })
    Object.assign(
      backofficeViolations,
      await scanInColorSchemes(page, testInfo, 'B-J1 list 768', listShown, { platformBaseline: true }),
    )
    await page.setViewportSize({ width: 1280, height: 900 })
    // The row opens by keyboard: its participant name is a link.
    const rowLink = page.getByRole('link', { name: 'Ewaen Nowak' })
    await expect(rowLink).toHaveAttribute('data-testid', 'enrolment-row')
    await rowLink.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/backend/enrolment/applications/${String(closed?.id)}$`))
    const detailShown = async (): Promise<void> => {
      await expect(page.getByTestId('enrolment-application')).toBeVisible()
      await expect(page.getByTestId('enrolment-application')).toContainText('Ewaen Nowak')
    }
    await detailShown()
    Object.assign(
      backofficeViolations,
      await scanInColorSchemes(page, testInfo, 'B-J1 application', detailShown, { platformBaseline: true }),
    )
    expect(backofficeViolations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
