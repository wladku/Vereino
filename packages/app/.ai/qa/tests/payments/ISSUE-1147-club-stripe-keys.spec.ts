import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { OPTIMISTIC_LOCK_HEADER, actionLogs, call, createClub, createStaff, signInAs } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import type { CodedBody, PaymentsSettingsBody } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1147 (club payments spec REQ-012b, DD-43, AC-012b; owner decision of 2026-12-03 on #1147): the club
// administrator and the treasurer enter and rotate the club's own Stripe keys on Finance › Online payment.
// - the keys are checked before saving: a malformed key, a publishable and a secret key of different modes, and a
//   secret key Stripe refuses answer 422 with the field (the integration runner's account check refuses a secret key
//   whose body starts with `unreachable`, `services/stripe-keys.ts`);
// - after saving only the mode and the last four characters leave the server, the club's connection badge follows,
//   a stale or missing lock token is refused, and the audit log has the change without any key;
// - one club's keys are never visible to or usable by another club: club B reads no keys, its connection stays
//   "not connected", and its save stores keys for club B only;
// - a member without the club grant gets 403.
test.describe.configure({ timeout: 300_000 })

const ROUTE = '/api/payments/stripe-keys'

type StripeKeysBody = CodedBody & {
  configured?: boolean
  mode?: 'test' | 'live' | null
  publishableKeyLast4?: string | null
  secretKeyLast4?: string | null
  webhookSecretLast4?: string | null
  enabled?: boolean
  apiVersion?: string
  updatedAt?: string | null
  field?: string
}

/** Short fake keys of one club (never the length of a real Stripe key); the marker shows any leak. */
function keysOf(marker: string, mode: 'test' | 'live', tail: string) {
  return {
    publishableKey: `pk_${mode}_${marker}P${tail}`,
    secretKey: `sk_${mode}_${marker}S${tail}`,
    webhookSecret: `whsec_${marker}W${tail}`,
  }
}

test('ISSUE-1147 the club enters and rotates its own Stripe keys, write-only, audited and never seen by another club', async ({
  request,
}) => {
  const clubA = await createClub(request, 'issue-1147-a')
  const clubB = await createClub(request, 'issue-1147-b')
  try {
    const adminA = clubA.adminToken
    const adminB = clubB.adminToken
    const read = async (token: string) => {
      const response = await call<StripeKeysBody>(request, 'GET', ROUTE, token)
      expect(response.status, JSON.stringify(response.body)).toBe(200)
      return response.body ?? {}
    }
    const save = (token: string, data: Record<string, string>, version?: string | null) =>
      call<StripeKeysBody>(request, 'PUT', ROUTE, token, {
        data,
        headers: version ? { [OPTIMISTIC_LOCK_HEADER]: version } : {},
      })
    const connection = async (token: string) => {
      const settings = await call<PaymentsSettingsBody>(request, 'GET', '/api/payments/settings', token)
      expect(settings.status, JSON.stringify(settings.body)).toBe(200)
      return settings.body?.onlineConnection
    }

    // Nothing stored yet: no keys, the pinned API version for the webhook.
    expect(await read(adminA)).toMatchObject({
      configured: false,
      mode: null,
      publishableKeyLast4: null,
      enabled: false,
      apiVersion: '2025-02-24.acacia',
      updatedAt: null,
    })

    // The checks before saving, each naming its field.
    const testA = keysOf('clubAone', 'test', 'a001')
    for (const [data, code, field] of [
      [{ ...testA, publishableKey: testA.secretKey }, 'stripe_key_invalid', 'publishableKey'],
      [{ ...testA, webhookSecret: 'whsec_x' }, 'stripe_key_invalid', 'webhookSecret'],
      [{ ...testA, secretKey: keysOf('clubAone', 'live', 'a001').secretKey }, 'stripe_keys_mode_mismatch', 'secretKey'],
      [{ ...testA, secretKey: 'sk_test_unreachableA1' }, 'stripe_account_unreachable', 'secretKey'],
    ] as const) {
      const refused = await save(adminA, data)
      expect(refused.status, JSON.stringify(refused.body)).toBe(422)
      expect(refused.body).toMatchObject({ code, field })
    }
    expect((await save(adminA, { publishableKey: testA.publishableKey })).status).toBe(400)
    expect((await read(adminA)).configured).toBe(false)

    // The treasurer saves club A's test keys: only the mode and the tails come back.
    const treasurer = await signedInStaff(request, clubA, {
      firstName: 'Beata',
      lastName: 'Skarbnik',
      role: 'treasurer',
    })
    const saved = await save(treasurer.token, testA)
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(saved.body).toMatchObject({
      configured: true,
      mode: 'test',
      publishableKeyLast4: 'a001',
      secretKeyLast4: 'a001',
      webhookSecretLast4: 'a001',
      enabled: true,
    })
    expect(JSON.stringify(saved.body)).not.toContain('clubAone')
    expect(await connection(adminA)).toBe('connected_test')

    // Club B sees none of it: no keys, not connected, and its own save stays its own.
    const seenByB = await read(adminB)
    expect(seenByB).toMatchObject({ configured: false, mode: null, enabled: false, updatedAt: null })
    expect(JSON.stringify(seenByB)).not.toContain('a001')
    expect(await connection(adminB)).toBe('not_connected')
    const testB = keysOf('clubBtwo', 'test', 'b002')
    const savedB = await save(adminB, testB)
    expect(savedB.status, JSON.stringify(savedB.body)).toBe(200)
    expect(savedB.body?.publishableKeyLast4).toBe('b002')
    expect((await read(adminA)).publishableKeyLast4).toBe('a001')
    // Club B's lock token never moves club A's keys: it is stale for club A.
    expect((await save(adminA, keysOf('clubAone', 'live', 'a002'), savedB.body?.updatedAt)).status).toBe(409)

    // Rotation by the administrator: without the token 400, a stale token 409, the current token switches to live.
    const liveA = keysOf('clubAone', 'live', 'a003')
    const missing = await save(adminA, liveA)
    expect(missing.status, JSON.stringify(missing.body)).toBe(400)
    expect(missing.body?.code).toBe('lock_token_required')
    expect((await save(adminA, liveA, '2020-01-01T00:00:00.000Z')).status).toBe(409)
    const rotated = await save(adminA, liveA, saved.body?.updatedAt)
    expect(rotated.status, JSON.stringify(rotated.body)).toBe(200)
    expect(rotated.body).toMatchObject({ mode: 'live', secretKeyLast4: 'a003' })
    expect(await connection(adminA)).toBe('connected_live')
    expect(await connection(adminB)).toBe('connected_test')

    // The audit log of club A has the administrator's change with the tails and no key at all.
    const entries = await actionLogs(request, adminA, clubA.tenant.organizationId)
    const keyEntries = entries.filter((entry) => entry.commandId === 'payments.stripe_keys.save')
    expect(keyEntries.length, JSON.stringify(entries)).toBeGreaterThanOrEqual(1)
    const logged = JSON.stringify(keyEntries)
    expect(logged).toContain('a003')
    expect(logged).not.toContain('clubAone')
    expect(logged).not.toContain('clubBtwo')
    expect(JSON.stringify(await actionLogs(request, adminB, clubA.tenant.organizationId))).not.toContain(
      'payments.stripe_keys.save',
    )

    // A member of club A without the club grant cannot read or save the keys.
    const member = await createStaff(request, clubA, {
      firstName: 'Zofia',
      lastName: 'Członek',
      birthDate: '1990-05-05',
    })
    const memberToken = await signInAs(request, clubA, member.userId, member.email)
    expect((await call(request, 'GET', ROUTE, memberToken)).status).toBe(403)
    expect((await save(memberToken, keysOf('clubAone', 'test', 'a004'))).status).toBe(403)
  } finally {
    await clubB.cleanup()
    await clubA.cleanup()
  }
})

test('ISSUE-1147 Finance › Online payment saves the keys and then shows only their tails', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1147-ui')
  try {
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const admin = await getAuthToken(request, club.tenant.email, password)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/backend/payments/online')
    const stored = page.getByTestId('stripe-keys-stored')
    await expect(stored).toHaveAttribute('data-status', 'none')
    await expect(page.getByTestId('stripe-keys-api-version')).toHaveText('2025-02-24.acacia')
    await expect(page.getByTestId('stripe-keys-webhook-url')).toContainText('/api/payment_gateways/webhook/stripe')

    const keys = keysOf('uiClub', 'test', 'u001')
    for (const [field, value] of Object.entries(keys)) {
      await page.locator(`[data-crud-field-id="${field}"] input`).fill(value)
    }
    await page
      .getByRole('button', { name: uiText('payments.stripeKeys.submit.save') })
      .first()
      .click()
    await expect(stored).toHaveAttribute('data-status', 'test')
    await expect(page.getByTestId('stripe-keys-last4-secretKey')).toHaveText('••••u001')
    // Write-only: the fields are empty again and the page holds no key.
    await expect(page.locator('[data-crud-field-id="secretKey"] input')).toHaveValue('')
    expect(await page.content()).not.toContain('uiClub')
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(scrollWidth).toBeLessThanOrEqual(375)

    const settings = await call<PaymentsSettingsBody>(request, 'GET', '/api/payments/settings', admin)
    expect(settings.body?.onlineConnection).toBe('connected_test')
  } finally {
    await club.cleanup()
  }
})
