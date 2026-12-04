// Pure rules of the club's own Stripe keys (club payments spec REQ-012b, DD-43; owner decision of 2026-12-03 on
// #1147, which supersedes DD-C11 of the payments parity spec): the shape check before the account check, the mode of
// a key pair and the write-only summary the page shows after saving — the mode and the last four characters of each
// key, never a whole key. Nothing here reads the database or calls Stripe.

/** The three keys the `gateway_stripe` integration stores (its `integration.ts` credential fields). */
export const STRIPE_KEY_FIELDS = ['publishableKey', 'secretKey', 'webhookSecret'] as const
export type StripeKeyField = (typeof STRIPE_KEY_FIELDS)[number]
export type StripeKeys = Record<StripeKeyField, string>

export const STRIPE_MODES = ['test', 'live'] as const
export type StripeMode = (typeof STRIPE_MODES)[number]

/**
 * The Stripe API version a club's integration is pinned to, the default of the installed `gateway_stripe` and the
 * version its `configure-from-env` applies; a club creates its webhook endpoint with the same version (#1147 Notes).
 */
export const STRIPE_PINNED_API_VERSION = '2025-02-24.acacia'

/** Visible characters of a stored key: enough to tell two keys apart, never enough to use one. */
const VISIBLE_TAIL = 4

/** Stripe key bodies are letters, digits and underscores; the bounds only refuse a truncated or a pasted-twice key. */
const KEY_BODY = /^[A-Za-z0-9_]{8,247}$/

const PREFIXES: Record<Exclude<StripeKeyField, 'webhookSecret'>, Record<StripeMode, string>> = {
  publishableKey: { test: 'pk_test_', live: 'pk_live_' },
  secretKey: { test: 'sk_test_', live: 'sk_live_' },
}
const WEBHOOK_PREFIX = 'whsec_'

/** Why a key set is refused before Stripe is asked, or null when its shape is right. */
export type StripeKeysProblem =
  { code: 'stripe_key_invalid'; field: StripeKeyField } | { code: 'stripe_keys_mode_mismatch'; field: 'secretKey' }

/** The mode a key's prefix names, or null when it is not a key of that kind. */
function modeOf(field: 'publishableKey' | 'secretKey', value: string): StripeMode | null {
  for (const mode of STRIPE_MODES) {
    const prefix = PREFIXES[field][mode]
    if (value.startsWith(prefix) && KEY_BODY.test(value.slice(prefix.length))) return mode
  }
  return null
}

/** The mode of a publishable key (`pk_test_…` / `pk_live_…`), or null for anything else. */
export function stripeKeyMode(publishableKey: unknown): StripeMode | null {
  return typeof publishableKey === 'string' ? modeOf('publishableKey', publishableKey) : null
}

/**
 * The shape check of DD-43 in field order: `pk_` and `sk_` of a known mode, `whsec_` with a key body, and the
 * publishable and secret key of one mode. Stripe's webhook signing secret names no mode, so it is checked by prefix
 * only; the account check that follows proves the secret key works.
 */
export function stripeKeysProblem(keys: StripeKeys): StripeKeysProblem | null {
  const publishable = modeOf('publishableKey', keys.publishableKey)
  if (!publishable) return { code: 'stripe_key_invalid', field: 'publishableKey' }
  const secret = modeOf('secretKey', keys.secretKey)
  if (!secret) return { code: 'stripe_key_invalid', field: 'secretKey' }
  const webhook = keys.webhookSecret
  if (!webhook.startsWith(WEBHOOK_PREFIX) || !KEY_BODY.test(webhook.slice(WEBHOOK_PREFIX.length))) {
    return { code: 'stripe_key_invalid', field: 'webhookSecret' }
  }
  if (publishable !== secret) return { code: 'stripe_keys_mode_mismatch', field: 'secretKey' }
  return null
}

/** The last characters of a stored key, or null when the field holds no key. */
export function keyTail(value: unknown): string | null {
  if (typeof value !== 'string' || value.length <= VISIBLE_TAIL) return null
  return value.slice(-VISIBLE_TAIL)
}

/** What the page and the audit log show of the stored keys: never a whole key (write-only, DD-43). */
export type StripeKeysSummary = {
  configured: boolean
  mode: StripeMode | null
  publishableKeyLast4: string | null
  secretKeyLast4: string | null
  webhookSecretLast4: string | null
}

/** The write-only summary of stored credentials; `configured` only when all three keys are there. */
export function stripeKeysSummary(credentials: Record<string, unknown> | null): StripeKeysSummary {
  const publishableKeyLast4 = keyTail(credentials?.publishableKey)
  const secretKeyLast4 = keyTail(credentials?.secretKey)
  const webhookSecretLast4 = keyTail(credentials?.webhookSecret)
  return {
    configured: publishableKeyLast4 !== null && secretKeyLast4 !== null && webhookSecretLast4 !== null,
    mode: stripeKeyMode(credentials?.publishableKey),
    publishableKeyLast4,
    secretKeyLast4,
    webhookSecretLast4,
  }
}
