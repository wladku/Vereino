// The club's own Stripe keys (club payments spec REQ-012b, DD-43; #1147): read the write-only summary, ask Stripe
// whether the secret key reaches an account, and store the keys for the club's own tenant and organization. The keys
// live where the platform keeps them — `integrationCredentialsService` (encrypted with the tenant's key) and
// `integrationStateService` of the installed `integrations` module — so the checkout, the webhook route and the
// connection badge read them as before. No key leaves this file except into those services.
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import {
  STRIPE_PINNED_API_VERSION,
  stripeKeysSummary,
  type StripeKeys,
  type StripeKeysSummary,
} from '../lib/stripe-keys'
import type { PaymentsScope } from './directory'
import { STRIPE_INTEGRATION_ID } from './online-connection'

const logger = createLogger('payments').child({ component: 'stripe-keys' })

type Scope = { tenantId: string; organizationId: string }

type CredentialsService = {
  getRaw(integrationId: string, scope: Scope): Promise<Record<string, unknown> | null>
  getRowUpdatedAt(integrationId: string, scope: Scope): Promise<Date | null>
  save(integrationId: string, credentials: Record<string, unknown>, scope: Scope): Promise<void>
}
type StateService = {
  isEnabled(integrationId: string, scope: Scope): Promise<boolean>
  upsert(integrationId: string, input: { isEnabled?: boolean; apiVersion?: string }, scope: Scope): Promise<unknown>
}
type LogService = {
  scoped(
    integrationId: string,
    scope: Scope,
  ): { info(message: string, details?: Record<string, unknown>): Promise<unknown> }
}
type HealthCheck = {
  check(credentials: Record<string, unknown>): Promise<{ status: string; details?: Record<string, unknown> }>
}

const CREDENTIALS_SERVICE = 'integrationCredentialsService'
const STATE_SERVICE = 'integrationStateService'
const LOG_SERVICE = 'integrationLogService'
/** The account check of the installed `gateway_stripe` (`accounts.retrieveCurrent` with the secret key). */
const STRIPE_HEALTH_CHECK = 'stripeHealthCheck'

function scopeOf(scope: PaymentsScope): Scope {
  return { tenantId: scope.tenantId, organizationId: scope.organizationId }
}

/** The stored keys as the page shows them, with the integration switch and the lock token of the credentials row. */
export type StoredStripeKeys = StripeKeysSummary & { enabled: boolean; updatedAt: string | null }

export async function readStripeKeys(container: AwilixContainer, scope: PaymentsScope): Promise<StoredStripeKeys> {
  const scoped = scopeOf(scope)
  const credentials = container.resolve<CredentialsService>(CREDENTIALS_SERVICE)
  const [raw, updatedAt, enabled] = await Promise.all([
    credentials.getRaw(STRIPE_INTEGRATION_ID, scoped),
    credentials.getRowUpdatedAt(STRIPE_INTEGRATION_ID, scoped),
    container.resolve<StateService>(STATE_SERVICE).isEnabled(STRIPE_INTEGRATION_ID, scoped),
  ])
  return { ...stripeKeysSummary(raw), enabled, updatedAt: updatedAt ? updatedAt.toISOString() : null }
}

/** The write-only summary of the stored keys alone: the audit snapshot before a save. */
export async function storedStripeKeysSummary(
  container: AwilixContainer,
  scope: PaymentsScope,
): Promise<StripeKeysSummary> {
  const raw = await container
    .resolve<CredentialsService>(CREDENTIALS_SERVICE)
    .getRaw(STRIPE_INTEGRATION_ID, scopeOf(scope))
  return stripeKeysSummary(raw)
}

/** The lock token of the stored keys: the credentials row's `updated_at`, null before the first save. */
export function storedStripeKeysVersion(container: AwilixContainer, scope: PaymentsScope): Promise<Date | null> {
  return container
    .resolve<CredentialsService>(CREDENTIALS_SERVICE)
    .getRowUpdatedAt(STRIPE_INTEGRATION_ID, scopeOf(scope))
}

/**
 * The account check of the ephemeral integration runner (`OM_INTEGRATION_TEST=true`), which has no network to Stripe:
 * a secret key whose body starts with `unreachable` is refused, any other well-formed key reaches a fixed account.
 * A deployment never takes this branch, like the gateway test adapter (`checkoutProviderKey`, #110).
 */
function testAccountCheck(secretKey: string): string | null {
  return /^sk_(test|live)_unreachable/.test(secretKey) ? null : 'acct_vereino_integration'
}

/**
 * Whether the secret key reaches a Stripe account: the account id, or null when Stripe refuses the key or cannot be
 * reached. The reason is logged without the key; the caller answers one error code for both.
 */
export async function stripeAccountOf(container: AwilixContainer, keys: StripeKeys): Promise<string | null> {
  if (process.env.OM_INTEGRATION_TEST === 'true') return testAccountCheck(keys.secretKey)
  if (!container.hasRegistration(STRIPE_HEALTH_CHECK)) {
    logger.warn('The gateway_stripe account check is not registered')
    return null
  }
  try {
    const result = await container.resolve<HealthCheck>(STRIPE_HEALTH_CHECK).check({ secretKey: keys.secretKey })
    const accountId = result.details?.accountId
    if (result.status === 'healthy' && typeof accountId === 'string') return accountId
    const reason = result.details?.error
    logger.warn('Stripe refused the club keys', { reason: typeof reason === 'string' ? reason : result.status })
    return null
  } catch (error) {
    logger.warn('The Stripe account check failed', { err: error instanceof Error ? error.message : 'unknown' })
    return null
  }
}

/**
 * Stores the keys for the club and switches its Stripe integration on with the pinned API version; the integration
 * log gets one line with the mode and the account, never a key.
 */
export async function storeStripeKeys(
  container: AwilixContainer,
  scope: PaymentsScope,
  keys: StripeKeys,
  facts: { mode: string; accountId: string },
): Promise<void> {
  const scoped = scopeOf(scope)
  await container.resolve<CredentialsService>(CREDENTIALS_SERVICE).save(STRIPE_INTEGRATION_ID, { ...keys }, scoped)
  await container
    .resolve<StateService>(STATE_SERVICE)
    .upsert(STRIPE_INTEGRATION_ID, { isEnabled: true, apiVersion: STRIPE_PINNED_API_VERSION }, scoped)
  if (container.hasRegistration(LOG_SERVICE)) {
    await container
      .resolve<LogService>(LOG_SERVICE)
      .scoped(STRIPE_INTEGRATION_ID, scoped)
      .info('The club saved its Stripe keys in the payments panel.', {
        ...facts,
        apiVersion: STRIPE_PINNED_API_VERSION,
      })
  }
}
