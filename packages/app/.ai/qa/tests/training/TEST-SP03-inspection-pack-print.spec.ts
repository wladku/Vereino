import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { packUrl, seedInspectionMonth, type PackBody } from '../_fixtures/inspection'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Season plan and inspection pack spec TEST-SP03 (*Printable pack*; #2026): the print page of Żaki's month shows a cover
// (club, group, month, "3 of 4 with an outline", the sessions with their topics, "from the series" or "no outline"),
// then the three outlines in the PZPN layout of the single-outline print page, in session order — the series outline
// printed for the session it covers — and no created or edited times. In print media only the cover and the sheets
// are visible; the browser prints it to a PDF.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-SP03 the print page of the pack has a cover and every outline of the month in session order', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sp03')
  try {
    const seeded = await seedInspectionMonth(request, club)
    const { family, month } = seeded
    const [s1, s2, , s4] = seeded.sessions

    // --- The API with the sheets: one per covered session, in session order, without times ---
    const read = await call<PackBody>(request, 'GET', packUrl(family.zaki, month, true), family.coach.token)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    const sheets = read.body?.sheets ?? []
    expect(sheets.map((sheet) => [sheet.session.id, sheet.id, sheet.source])).toEqual([
      [s1.id, seeded.firstCopyId, 'session'],
      [s2.id, seeded.seriesOutlineId, 'series'],
      [s4.id, seeded.lastCopy.id, 'session'],
    ])
    for (const sheet of sheets) {
      expect(Object.keys(sheet)).not.toEqual(expect.arrayContaining(['createdAt']))
      expect(Object.keys(sheet)).not.toEqual(expect.arrayContaining(['updatedAt']))
    }
    for (const key of ['"createdAt"', '"updatedAt"']) expect(JSON.stringify(read.body)).not.toContain(key)

    // --- The print page ---
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/training/inspection?groupId=${family.zaki}&month=${month}`)
    await page.context().addCookies([{ name: 'locale', value: 'en', url: new URL(page.url()).origin }])
    await page.goto(`/club/training/inspection?groupId=${family.zaki}&month=${month}`)
    await page.getByTestId('training-inspection-print').click()
    await expect(page).toHaveURL(new RegExp(`/club/training/inspection/print\\?groupId=${family.zaki}&month=${month}$`))
    const cover = page.getByTestId('training-inspection-cover')
    await expect(cover).toBeVisible()
    await expect(cover).toContainText('Żaki')
    await expect(cover).toContainText(
      uiText('training.inspection.counts.covered', { params: { covered: 3, sessions: 4 } }),
    )
    const coverRows = page.getByTestId('training-inspection-cover-sessions').locator('tbody tr')
    await expect(coverRows).toHaveCount(4)
    await expect(coverRows.nth(1)).toContainText(seeded.seriesTopic)
    await expect(coverRows.nth(1)).toContainText(uiText('training.inspection.fromSeries'))
    await expect(coverRows.nth(3)).toContainText(uiText('training.inspection.noOutline'))

    // The sheets: the single-outline layout, Polish labels (the outlines' language), the session's date in each.
    const printed = page.getByTestId('training-print-sheet')
    await expect(printed).toHaveCount(3)
    await expect(printed.nth(0)).toHaveAttribute('lang', 'pl')
    await expect(printed.nth(0).getByRole('heading', { level: 1 })).toHaveText(
      uiTextIn('pl', 'training.print.sheet.title'),
    )
    await expect(printed.nth(1).getByTestId('training-print-header')).toContainText(seeded.seriesTopic)
    await expect(printed.nth(1).getByTestId('training-print-header')).toContainText(
      new Date(`${s2.occurrenceDate}T12:00:00`).toLocaleDateString('pl-PL'),
    )
    await expect(printed.nth(2).getByTestId('training-print-header')).toContainText(seeded.lastCopy.topic)
    for (const part of ['warm_up', 'main', 'cool_down']) {
      await expect(printed.nth(0).getByTestId(`training-print-part-${part}`)).toBeVisible()
    }
    await expect(printed.nth(0).getByTestId('training-print-part-main')).toContainText('Rondo 5×2')

    // --- Print media: only the cover and the sheets ---
    await expect(page.getByTestId('training-print-toolbar')).toBeVisible()
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByTestId('training-print-toolbar')).toBeHidden()
    await expect(cover).toBeVisible()
    const chrome = await page.evaluate(() =>
      [...document.querySelectorAll('nav, header, footer, aside, [role="navigation"]')]
        .filter((element) => !element.closest('[data-print-sheet]'))
        .filter(
          (element) =>
            getComputedStyle(element).visibility !== 'hidden' && (element as HTMLElement).offsetParent !== null,
        )
        .map((element) => element.tagName),
    )
    expect(chrome).toEqual([])
    const pdf = await page.pdf({ format: 'A4', printBackground: true })
    expect(pdf.subarray(0, 4).toString('latin1')).toBe('%PDF')
    await testInfo.attach('inspection-pack.pdf', { body: pdf, contentType: 'application/pdf' })
  } finally {
    await club.cleanup()
  }
})
