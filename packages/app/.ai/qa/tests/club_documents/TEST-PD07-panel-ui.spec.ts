import { expect, test, type Page } from '@playwright/test'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { documentsClubFor, draftDocument, published } from '../_fixtures/club-documents'
import { expectNoPageOverflow, scanBlockingViolations } from '../_fixtures/axe'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-PD07, panel (participation declarations spec J-PD04, J-PD07, REQ-PD07, REQ-PD09, REQ-PD01; #1698): the club
// administrator, on a 375 px phone in Polish and English, records paper confirmations from the status table (the picker
// names the guardian; a future date is refused at the field; the person nobody may confirm for gets "nobody named"),
// presses "Remind" on the publish day (refused with the next date, the button disabled) and copies the document for the
// next term (inverted dates refused at the field, then the new draft opens). No page overflow, no blocking axe
// violation, no console error.
test.describe.configure({ timeout: 900_000 })

async function setLocale(page: Page, locale: 'pl' | 'en') {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

test('TEST-PD07 panel: record paper, remind and copy for the next term at 375 px', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(900_000)
  const club = await createClub(request, 'test-pd07-panel')
  const consoleErrors: string[] = []
  page.on('console', (message) => {
    // The refused reminder (429 by design) is logged by the browser as a failed resource.
    if (message.type() === 'error' && !/status of 429/.test(message.text())) consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`))
  try {
    const docs = await documentsClubFor(request, club)
    const id = await draftDocument(request, docs.admin, {
      scopeKind: 'section',
      sectionId: docs.section,
      title: 'Regulamin 2026/27',
      validFrom: calendarDate(-30),
      validUntil: calendarDate(300),
    })
    await published(request, docs.admin, id)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const pl = (key: string) => uiTextIn('pl', key)

    await page.goto(`/backend/club/documents/${id}`)
    await setLocale(page, 'pl')
    await page.reload()
    await expect(page.getByTestId('club-documents-status-table')).toContainText('Leo Mazur')
    await expect(page.getByTestId('club-documents-remind')).toHaveText(pl('club_documents.panel.remind.action'))
    await expect(page.getByTestId('club-documents-copy')).toHaveText(pl('club_documents.panel.copy.action'))
    await expectNoPageOverflow(page, 375)
    await page.screenshot({ path: testInfo.outputPath('pl-editor.png'), fullPage: true })

    // Record paper for C3: the picker names the guardian Ewa Mazur; a future date is refused at the field.
    await page.getByTestId(`club-documents-status-paper-${docs.c3}`).click()
    const paper = page.getByTestId('club-documents-paper-dialog')
    await expect(paper).toBeVisible()
    await expect(page.getByTestId('club-documents-paper-by-help')).toHaveText(pl('club_documents.panel.paper.byHelp'))
    await page.getByTestId('club-documents-paper-date').fill('2099-01-01')
    await page.getByTestId('club-documents-paper-confirm').click()
    await expect(page.getByTestId('club-documents-paper-problems')).toContainText(
      pl('club_documents.panel.paper.dateFuture'),
    )
    await expect(page.getByTestId('club-documents-paper-date')).toHaveAttribute('aria-invalid', 'true')
    const today = await page.getByTestId('club-documents-paper-date').getAttribute('max')
    await page.getByTestId('club-documents-paper-date').fill(String(today))
    await expect(page.getByTestId('club-documents-paper-date')).not.toHaveAttribute('aria-invalid', 'true')
    await page.getByTestId('club-documents-paper-by').click()
    await page.getByRole('option', { name: /Ewa Mazur/ }).click()
    await page.getByTestId('club-documents-paper-note').fill('Papier oddany na treningu')
    await page.screenshot({ path: testInfo.outputPath('pl-paper-dialog.png'), fullPage: true })
    const paperBlocking = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
    expect(paperBlocking, JSON.stringify(paperBlocking)).toEqual([])
    await page.getByTestId('club-documents-paper-confirm').click()
    await expect(paper).toBeHidden()
    await expect(page.getByTestId(`club-documents-status-print-${docs.c3}`)).toBeVisible()
    await expect(page.getByTestId(`club-documents-status-paper-${docs.c3}`)).toHaveCount(0)

    // Record paper for the participant nobody may confirm for: only "nobody named".
    await page.getByTestId(`club-documents-status-paper-${docs.nobody}`).click()
    await expect(paper).toBeVisible()
    await expect(page.getByTestId('club-documents-paper-by-help')).toHaveText(
      pl('club_documents.panel.paper.byUnavailable'),
    )
    await page.getByTestId('club-documents-paper-confirm').click()
    await expect(paper).toBeHidden()
    await expect(page.getByTestId(`club-documents-status-print-${docs.nobody}`)).toBeVisible()

    // Remind: the reminder at publish counts, so today is refused with the next date.
    await page.getByTestId('club-documents-remind').click()
    await page
      .locator('[role="alertdialog"], [role="dialog"]')
      .getByRole('button', { name: pl('club_documents.panel.remind.confirm'), exact: true })
      .click()
    await expect(page.getByTestId('club-documents-remind-hint')).toContainText('Można ponownie przypomnieć od')
    await expect(page.getByTestId('club-documents-remind')).toBeDisabled()
    await page.screenshot({ path: testInfo.outputPath('pl-remind.png'), fullPage: true })

    // Copy for the next term: title prefilled, dates a year on; inverted dates refused at the field.
    await page.getByTestId('club-documents-copy').click()
    const copy = page.getByTestId('club-documents-copy-dialog')
    await expect(copy).toBeVisible()
    await expect(page.getByTestId('club-documents-copy-title')).toHaveValue('Regulamin 2026/27')
    await page.getByTestId('club-documents-copy-valid-from').fill(calendarDate(301))
    await page.getByTestId('club-documents-copy-valid-until').fill(calendarDate(200))
    await page.getByTestId('club-documents-copy-confirm').click()
    await expect(page.getByTestId('club-documents-copy-problems')).toBeVisible()
    await expect(page.getByTestId('club-documents-copy-valid-until')).toHaveAttribute('aria-invalid', 'true')
    await page.getByTestId('club-documents-copy-valid-until').fill(calendarDate(665))
    await page.getByTestId('club-documents-copy-title').fill('Regulamin 2027/28')
    await page.screenshot({ path: testInfo.outputPath('pl-copy-dialog.png'), fullPage: true })
    const copyBlocking = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
    expect(copyBlocking, JSON.stringify(copyBlocking)).toEqual([])
    await page.getByTestId('club-documents-copy-confirm').click()
    await expect(page).not.toHaveURL(new RegExp(`/backend/club/documents/${id}$`))
    await expect(page.getByTestId('club-documents-edit-title')).toHaveText('Regulamin 2027/28')
    await expect(page.getByTestId('club-documents-edit-status')).toHaveText(pl('club_documents.panel.status.draft'))
    await expect(page.getByTestId('club-documents-remind')).toHaveCount(0)

    // English: the editor of the published document with its dialogs.
    await setLocale(page, 'en')
    await page.goto(`/backend/club/documents/${id}`)
    await expect(page.getByTestId('club-documents-copy')).toHaveText(uiTextIn('en', 'club_documents.panel.copy.action'))
    await expect(page.getByTestId(`club-documents-status-paper-${docs.c1}`)).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('en-editor.png'), fullPage: true })
    await expectNoPageOverflow(page, 375)
    const editorBlocking = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
    expect(editorBlocking, JSON.stringify(editorBlocking)).toEqual([])
    await page.getByTestId(`club-documents-status-paper-${docs.c1}`).click()
    await expect(page.getByTestId('club-documents-paper-dialog')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('en-paper-dialog.png'), fullPage: true })
    await page.getByTestId('club-documents-paper-cancel').click()
    expect(consoleErrors, consoleErrors.join('\n')).toEqual([])
  } finally {
    await club.cleanup()
  }
})
