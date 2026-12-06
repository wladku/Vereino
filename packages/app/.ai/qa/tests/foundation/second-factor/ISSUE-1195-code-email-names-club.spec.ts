import { expect, test } from '@playwright/test'
import { createClub } from '../../_fixtures/club'
import { updateClubSettings } from '../../_fixtures/members'
import { capturedTo } from '../../_fixtures/messaging'
import { uiTextIn } from '../../_fixtures/ui-text'
import { challenged, cleanApi } from './_fixtures/second-factor'

// ISSUE-1195: the second-factor code e-mail names the club the code is for. A club without a public short name (as a
// sign-in outside a club) keeps the Vereino wording; once the club has a short name, the subject and the intro carry
// it. The code, expiry and "not you" lines stay the same.
test.describe.configure({ timeout: 180_000 })

const LOCALES = ['en', 'pl'] as const

function filled(text: string, params: Record<string, string>): string {
  return Object.entries(params).reduce((result, [name, value]) => result.replaceAll(`{${name}}`, value), text)
}

/** The newest captured e-mail to `email`, sent after the `since`-th one. */
function newestSince(email: string, since: number) {
  const messages = capturedTo([email]).slice(since)
  expect(messages.length).toBeGreaterThan(0)
  return messages[messages.length - 1]
}

/** The expected texts of `key` in either locale (the request's locale picks one). */
function either(key: string, params: Record<string, string> = {}): string[] {
  return LOCALES.map((locale) => filled(uiTextIn(locale, key), params))
}

test('ISSUE-1195 the sign-in code e-mail names the club, or Vereino without a club name', async ({
  request,
  playwright,
  baseURL,
}) => {
  const club = await createClub(request, 'issue-1195')
  const api = await cleanApi(playwright, baseURL)
  try {
    const email = club.tenant.email
    const shortName = `KS Victoria ${Date.now().toString(36)}`

    // (1) No short name yet: the Vereino wording.
    expect((await updateClubSettings(request, club.adminToken, { shortName: null })).status).toBe(200)
    const plain = await challenged(api, email, club.tenant.password)
    const plainMail = newestSince(email, plain.since)
    const plainCode = `${plain.code.slice(0, 3)} ${plain.code.slice(3)}`
    expect(either('foundation.secondFactor.email.subject', { code: plainCode })).toContain(plainMail.subject)
    expect(plainMail.subject).not.toContain(shortName)
    const plainIntro = either('foundation.secondFactor.email.intro')
    expect(plainIntro.some((intro) => plainMail.text.includes(intro))).toBe(true)

    // (2) With a short name: the subject and the intro name the club.
    expect((await updateClubSettings(request, club.adminToken, { shortName })).status).toBe(200)
    const named = await challenged(api, email, club.tenant.password)
    const namedMail = newestSince(email, named.since)
    const namedCode = `${named.code.slice(0, 3)} ${named.code.slice(3)}`
    expect(either('foundation.secondFactor.email.clubSubject', { club: shortName, code: namedCode })).toContain(
      namedMail.subject,
    )
    const namedIntro = either('foundation.secondFactor.email.clubIntro', { club: shortName })
    expect(namedIntro.some((intro) => namedMail.text.includes(intro))).toBe(true)

    // (3) The code, expiry and "not you" lines are unchanged.
    for (const mail of [plainMail, namedMail]) {
      for (const key of ['foundation.secondFactor.email.expiry', 'foundation.secondFactor.email.ignore']) {
        expect(either(key).some((line) => mail.text.includes(line))).toBe(true)
      }
    }
    expect(namedMail.text).toContain(namedCode)
  } finally {
    await api.dispose()
    await club.cleanup()
  }
})
