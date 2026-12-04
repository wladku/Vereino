import { describe, expect, it } from '@jest/globals'
import {
  STRIPE_KEY_FIELDS,
  STRIPE_MODES,
  STRIPE_PINNED_API_VERSION,
  keyTail,
  stripeKeyMode,
  stripeKeysProblem,
  stripeKeysSummary,
  type StripeKeys,
} from '../stripe-keys'

// Short fake bodies: well-formed for the shape check, never the length of a real Stripe key. The live secret key is
// assembled from parts so `secrets:check` reads no live key in the source (lesson
// `secrets-check-sample-values-are-assembled`).
const TEST_KEYS: StripeKeys = {
  publishableKey: 'pk_test_fakePk0001',
  secretKey: 'sk_test_fakeSk0002',
  webhookSecret: 'whsec_fakeWh0003',
}
const LIVE_KEYS: StripeKeys = {
  publishableKey: 'pk_live_fakePk0004',
  secretKey: ['sk', 'live', 'fakeSk0005'].join('_'),
  webhookSecret: 'whsec_fakeWh0006',
}

describe('stripe key vocabularies', () => {
  it('lists the fields, the modes and the pinned version', () => {
    expect(STRIPE_KEY_FIELDS).toEqual(['publishableKey', 'secretKey', 'webhookSecret'])
    expect(STRIPE_MODES).toEqual(['test', 'live'])
    expect(STRIPE_PINNED_API_VERSION).toBe('2025-02-24.acacia')
  })
})

describe('stripeKeyMode', () => {
  it('reads the mode of a publishable key', () => {
    expect(stripeKeyMode(TEST_KEYS.publishableKey)).toBe('test')
    expect(stripeKeyMode(LIVE_KEYS.publishableKey)).toBe('live')
  })

  it('is null for anything else', () => {
    expect(stripeKeyMode(undefined)).toBeNull()
    expect(stripeKeyMode(42)).toBeNull()
    expect(stripeKeyMode('sk_test_fakeSk0002')).toBeNull()
    expect(stripeKeyMode('pk_test_short')).toBeNull()
    expect(stripeKeyMode('pk_test_has space1')).toBeNull()
  })
})

describe('stripeKeysProblem', () => {
  it('accepts a test and a live set', () => {
    expect(stripeKeysProblem(TEST_KEYS)).toBeNull()
    expect(stripeKeysProblem(LIVE_KEYS)).toBeNull()
  })

  it('names the first malformed key in field order', () => {
    expect(stripeKeysProblem({ ...TEST_KEYS, publishableKey: 'sk_test_fakeSk0002' })).toEqual({
      code: 'stripe_key_invalid',
      field: 'publishableKey',
    })
    expect(stripeKeysProblem({ ...TEST_KEYS, secretKey: 'pk_test_fakePk0001' })).toEqual({
      code: 'stripe_key_invalid',
      field: 'secretKey',
    })
    expect(stripeKeysProblem({ ...TEST_KEYS, secretKey: 'rk_test_fakeRk0007' })).toEqual({
      code: 'stripe_key_invalid',
      field: 'secretKey',
    })
    expect(stripeKeysProblem({ ...TEST_KEYS, webhookSecret: 'sk_test_fakeSk0002' })).toEqual({
      code: 'stripe_key_invalid',
      field: 'webhookSecret',
    })
    expect(stripeKeysProblem({ ...TEST_KEYS, webhookSecret: 'whsec_short' })).toEqual({
      code: 'stripe_key_invalid',
      field: 'webhookSecret',
    })
  })

  it('refuses a publishable and a secret key of different modes', () => {
    expect(stripeKeysProblem({ ...TEST_KEYS, secretKey: LIVE_KEYS.secretKey })).toEqual({
      code: 'stripe_keys_mode_mismatch',
      field: 'secretKey',
    })
    expect(stripeKeysProblem({ ...LIVE_KEYS, secretKey: TEST_KEYS.secretKey })).toEqual({
      code: 'stripe_keys_mode_mismatch',
      field: 'secretKey',
    })
  })
})

describe('keyTail', () => {
  it('keeps the last four characters', () => {
    expect(keyTail('sk_test_fakeSk0002')).toBe('0002')
  })

  it('is null for a missing or a too short value', () => {
    expect(keyTail(undefined)).toBeNull()
    expect(keyTail(null)).toBeNull()
    expect(keyTail(1234567)).toBeNull()
    expect(keyTail('abcd')).toBeNull()
  })
})

describe('stripeKeysSummary', () => {
  it('summarizes stored keys without any whole key', () => {
    const summary = stripeKeysSummary({ ...TEST_KEYS })
    expect(summary).toEqual({
      configured: true,
      mode: 'test',
      publishableKeyLast4: '0001',
      secretKeyLast4: '0002',
      webhookSecretLast4: '0003',
    })
    expect(JSON.stringify(summary)).not.toContain('fake')
  })

  it('is not configured without credentials or with a key missing', () => {
    expect(stripeKeysSummary(null)).toEqual({
      configured: false,
      mode: null,
      publishableKeyLast4: null,
      secretKeyLast4: null,
      webhookSecretLast4: null,
    })
    expect(stripeKeysSummary({ publishableKey: LIVE_KEYS.publishableKey, secretKey: LIVE_KEYS.secretKey })).toEqual({
      configured: false,
      mode: 'live',
      publishableKeyLast4: '0004',
      secretKeyLast4: '0005',
      webhookSecretLast4: null,
    })
    expect(stripeKeysSummary({ secretKey: TEST_KEYS.secretKey, webhookSecret: TEST_KEYS.webhookSecret })).toMatchObject(
      { configured: false, mode: null },
    )
  })
})
