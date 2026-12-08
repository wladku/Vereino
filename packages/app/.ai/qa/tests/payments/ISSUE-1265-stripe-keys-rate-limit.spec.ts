import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import type { CodedBody } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1265 (security report finding D-6 of PR #1149): saving the club's Stripe keys asks Stripe about the secret
// key, so `PUT /api/payments/stripe-keys` is limited to 10 saves per hour per user (and 30 per hour per client address
// in its route metadata). Over the limit it answers 429 `stripe_keys_rate_limited` with `Retry-After` and never calls
// Stripe: a secret key the runner's account check refuses (`sk_test_unreachable…`, `services/stripe-keys.ts`) gets 429,
// not 422. Another user of the same club still saves. The form shows the localized message. The limits run on the
// opt-in test limiter (header `x-om-test-rate-limit: on`); integration runs switch the platform limiter off.
test.describe.configure({ timeout: 300_000 })

const ROUTE = '/api/payments/stripe-keys'
const LIMITED = { 'x-om-test-rate-limit': 'on' }
const PER_USER = 10

/** Short fake test-mode keys (never the length of a real Stripe key). */
function keysOf(marker: string, tail: string) {
  return {
    publishableKey: `pk_test_${marker}P${tail}`,
    secretKey: `sk_test_${marker}S${tail}`,
    webhookSecret: `whsec_${marker}W${tail}`,
  }
}

// One test on purpose: the per-address key is `global` in the runner and stays spent across a Playwright retry, so one
// attempt makes 13 counted saves and a retry stays under the 30 per address (lesson
// `rate-limits-need-proxy-depth-and-test-opt-in`).
test('ISSUE-1265 saving the Stripe keys is limited per user, over the limit Stripe is not asked and the form says so', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1265')
  try {
    // Before the browser sign-in, which ends the administrator's API token (lesson `sign-in-browser-ends-the-api-token`).
    const treasurer = await signedInStaff(request, club, {
      firstName: 'Beata',
      lastName: 'Skarbnik',
      role: 'treasurer',
    })
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const admin = await getAuthToken(request, club.tenant.email, password)
    const save = (token: string, data: Record<string, string>) =>
      call<CodedBody>(request, 'PUT', ROUTE, token, { data, headers: LIMITED })
    const keys = keysOf('issue1265', 'r001')
    const unreachable = { ...keys, secretKey: 'sk_test_unreachable1265' }

    // Ten saves in the hour are counted, each answered by the key checks as before.
    for (let index = 0; index < PER_USER; index += 1) {
      const refused = await save(admin, { ...keys, publishableKey: keys.secretKey })
      expect(refused.status, JSON.stringify(refused.body)).toBe(422)
      expect(refused.body?.code).toBe('stripe_key_invalid')
    }

    // The form shows the localized message of the eleventh save and stores nothing.
    await page.goto('/backend/payments/online')
    const stored = page.getByTestId('stripe-keys-stored')
    await expect(stored).toHaveAttribute('data-status', 'none')
    for (const [field, value] of Object.entries(keys)) {
      await page.locator(`[data-crud-field-id="${field}"] input`).fill(value)
    }
    await page.setExtraHTTPHeaders(LIMITED)
    await page
      .getByRole('button', { name: uiText('payments.stripeKeys.submit.save') })
      .first()
      .click()
    await expect(page.getByText(uiText('payments.errors.stripe_keys_rate_limited')).first()).toBeVisible()
    await expect(stored).toHaveAttribute('data-status', 'none')

    // Refused before any check: the key Stripe would refuse gets 429, not 422.
    const limited = await save(admin, unreachable)
    expect(limited.status, JSON.stringify(limited.body)).toBe(429)
    expect(limited.body?.code).toBe('stripe_keys_rate_limited')
    expect(Number(limited.response.headers()['retry-after'])).toBeGreaterThan(0)
    // Reading the keys is not limited.
    expect((await call(request, 'GET', ROUTE, admin, { headers: LIMITED })).status).toBe(200)

    // The limit is the user's: the treasurer of the same club, from the same address, is still checked.
    const checked = await save(treasurer.token, unreachable)
    expect(checked.status, JSON.stringify(checked.body)).toBe(422)
    expect(checked.body?.code).toBe('stripe_account_unreachable')
  } finally {
    await club.cleanup()
  }
})
