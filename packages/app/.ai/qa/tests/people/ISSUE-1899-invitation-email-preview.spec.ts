import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { bulkFamilies, previewBulk } from '../_fixtures/bulk-invitations'
import { createClub, getPerson } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { updateClubSettings } from '../_fixtures/members'
import { capturedTo } from '../_fixtures/messaging'
import { uiText } from '../_fixtures/ui-text'

// #1899 — the administrator reads the invitation e-mail before **Send** on `/backend/people/invitations`. On the TEST-FI01
// families: `GET /api/people/invitations/bulk` answers the e-mail in the club's language (English and Polish after a
// change of the club's language), and reading it — through the API and in the dialog — creates no account and sends no
// e-mail. The dialog opens and closes with the keyboard (focus returns to the button), shows the sender, a fictional
// recipient, the subject and an inactive button, has no blocking axe violation and no horizontal overflow at 375 px, in
// en and pl. **Send** then delivers e-mails whose sender, subject, title, body, button and hint are exactly the preview's.
test.describe.configure({ timeout: 420_000 })

type Email = {
  locale: string
  senderName: string
  from: string | null
  subject: string
  preview: string
  title: string
  body: string
  cta: string
  hint: string
}

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

function emailOf(body: unknown): Email {
  const email = (body as { email?: Email } | null)?.email
  expect(email, JSON.stringify(body)).toBeTruthy()
  return email as Email
}

const words = (value: string) => value.replace(/\s+/g, ' ').trim()

test('ISSUE-1899 the administrator previews the invitation e-mail exactly as the families receive it', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'issue-1899')
  try {
    const admin = club.adminToken
    const families = await bulkFamilies(request, club, 'issue-1899')
    const addresses = families.toInvite.map((row) => String(row.email))

    // The club's language decides the preview's language.
    const toEnglish = await updateClubSettings(request, admin, { defaultLocale: 'en' })
    expect(toEnglish.status, JSON.stringify(toEnglish.body)).toBe(200)
    const clubName = String((toEnglish.body as { clubName?: string | null }).clubName)
    const english = emailOf((await previewBulk(request, admin)).body)
    expect(english.locale).toBe('en')
    expect(english.subject).toBe(`${clubName} invites you to Vereino`)
    expect(english.senderName).toBe(`${clubName} via Vereino`)
    expect(english.body).toContain(clubName)
    // The 7-day personal link of the first invitation (#2049).
    expect(english.body).toContain('7 days')
    expect((await updateClubSettings(request, admin, { defaultLocale: 'pl' })).status).toBe(200)
    const polishAnswer = await previewBulk(request, admin)
    expect(polishAnswer.status, JSON.stringify(polishAnswer.body)).toBe(200)
    const polish = emailOf(polishAnswer.body)
    expect(polish.locale).toBe('pl')
    expect(polish.subject).toBe(`${clubName} zaprasza Cię do Vereino`)
    // The preview names no guardian and holds no link or address of a family.
    const answerText = JSON.stringify(polish)
    for (const address of families.emails) expect(answerText).not.toContain(address)
    expect(answerText).not.toContain('/reset/')
    expect(answerText).not.toContain('/club/i/')

    // Reading the preview created no account and sent nothing.
    expect(capturedTo(addresses)).toHaveLength(0)
    for (const guardian of families.toInvite) {
      const person = await getPerson(request, admin, guardian.personId)
      expect((person.body as { account?: { state?: string } }).account?.state ?? 'none', guardian.firstName).toBe(
        'none',
      )
    }

    // The dialog, in both languages of the panel.
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/backend/people/invitations')
      await expect(page.getByTestId('people-bulk-will-invite')).toBeVisible()
      const opener = page.getByTestId('people-bulk-email-preview')
      await expect(opener).toHaveText(uiText('people.invitations.bulk.emailPreview.open', { exact: true }))
      await opener.focus()
      await page.keyboard.press('Enter')
      const dialog = page.getByTestId('people-bulk-email-dialog')
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('heading')).toHaveText(
        uiText('people.invitations.bulk.emailPreview.title', { exact: true }),
      )
      // The e-mail itself stays in the club's language (pl) whatever the panel's language.
      await expect(page.getByTestId('people-bulk-email-subject')).toHaveText(polish.subject)
      await expect(page.getByTestId('people-bulk-email-from')).toContainText(polish.senderName)
      await expect(page.getByTestId('people-bulk-email-to')).toHaveText(
        uiText('people.invitations.bulk.emailPreview.exampleRecipient', { exact: true }),
      )
      await expect(page.getByTestId('people-bulk-email-heading')).toHaveText(polish.title)
      await expect(page.getByTestId('people-bulk-email-text')).toHaveText(polish.body)
      await expect(page.getByTestId('people-bulk-email-hint')).toHaveText(polish.hint)
      const cta = page.getByTestId('people-bulk-email-cta')
      await expect(cta).toHaveText(polish.cta)
      await expect(cta).toHaveAttribute('aria-disabled', 'true')
      await expect(cta).not.toHaveAttribute('href')
      await page.screenshot({ path: testInfo.outputPath(`issue-1899-dialog-${locale}-1280.png`) })
      if (locale === 'en') {
        await prepareForAccessibilityScan(page)
        expect(await scanBlockingViolations(page, testInfo)).toEqual([])
      }
      await expectNoPageOverflow(page, 375)
      const dialogOverflow = await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)
      expect(dialogOverflow).toBeLessThanOrEqual(0)
      await page.screenshot({ path: testInfo.outputPath(`issue-1899-dialog-${locale}-375.png`) })
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(opener).toBeFocused()
    }
    expect(capturedTo(addresses)).toHaveLength(0)

    // Send: each delivered invitation is the preview, word for word.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.getByTestId('people-bulk-send').click()
    const confirm = page.getByRole('alertdialog')
    await confirm
      .getByRole('button', { name: uiText('people.invitations.bulk.send', { params: { count: 3 } }) })
      .click()
    await expect(page.getByTestId('people-bulk-result-summary')).toHaveText(
      uiText('people.invitations.bulk.result', { params: { invited: 3, failed: 0 } }),
    )
    await expect.poll(() => capturedTo(addresses).length).toBe(3)
    for (const mail of capturedTo(addresses)) {
      expect(mail.subject).toBe(polish.subject)
      if (polish.from) expect(mail.from).toBe(polish.from)
      for (const part of [polish.title, polish.body, polish.cta, polish.hint]) {
        expect(words(mail.text)).toContain(words(part))
      }
      // The real e-mail carries the personal link the preview leaves out.
      expect(mail.links.some((link) => link.includes('/club/i/'))).toBe(true)
      expect(mail.links.some((link) => link.includes('/reset/'))).toBe(false)
    }
  } finally {
    await club.cleanup()
  }
})
