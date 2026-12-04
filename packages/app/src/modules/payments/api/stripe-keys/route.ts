// `/api/payments/stripe-keys` — the club's own Stripe keys (club payments spec REQ-012b, DD-43; #1147): the read
// returns only the mode, the last four characters of each stored key, the integration switch and the lock token;
// the write is the `payments.stripe_keys.save` command of the club administrator or the treasurer. Both answer for
// the caller's own club only: the scope is the session's, never a request field.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { StripeKeysCommandResult } from '../../commands/stripe-keys'
import { stripeKeysSaveSchema } from '../../data/validators'
import { STRIPE_MODES, STRIPE_PINNED_API_VERSION } from '../../lib/stripe-keys'
import { readStripeKeys } from '../../services/stripe-keys'
import { errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['gateway_stripe.view'] },
  PUT: { requireAuth: true, requireFeatures: ['gateway_stripe.configure'] },
}

const unauthorized = (): Response => Response.json({ error: 'Unauthorized' }, { status: 401 })

async function view(request: Request): Promise<Response> {
  const ctx = await commandContextForRequest(request)
  const scope = ctx ? trustedScopeOf(ctx) : null
  if (!ctx || !scope) return unauthorized()
  return Response.json({ ...(await readStripeKeys(ctx.container, scope)), apiVersion: STRIPE_PINNED_API_VERSION })
}

export async function GET(request: Request): Promise<Response> {
  try {
    return await view(request)
  } catch (error: unknown) {
    return errorResponse(error, 'payments.stripe_keys.read')
  }
}

export async function PUT(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx || !trustedScopeOf(ctx)) return unauthorized()
    const body: unknown = await request.json().catch(() => null)
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    await commandBus.execute<unknown, StripeKeysCommandResult>('payments.stripe_keys.save', { input: body ?? {}, ctx })
    return await view(request)
  } catch (error: unknown) {
    return errorResponse(error, 'payments.stripe_keys.save')
  }
}

const last4 = z.string().length(4).nullable()

const stripeKeysResponseSchema = z.object({
  configured: z.boolean().describe('True when all three keys are stored'),
  mode: z.enum(STRIPE_MODES).nullable().describe("The publishable key's mode; null when none is stored"),
  publishableKeyLast4: last4.describe('The last four characters of the stored publishable key'),
  secretKeyLast4: last4.describe('The last four characters of the stored secret key'),
  webhookSecretLast4: last4.describe('The last four characters of the stored webhook signing secret'),
  enabled: z.boolean().describe('Whether the Stripe integration of the club is switched on'),
  apiVersion: z
    .string()
    .describe('The Stripe API version the club integration is pinned to; create the webhook with it'),
  updatedAt: z.string().nullable().describe('The lock token of the stored keys; null before the first save'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Payments',
  summary: "The club's Stripe keys",
  methods: {
    GET: {
      summary: "Read the club's Stripe key summary",
      description: 'Returns the mode and the last four characters of each stored key, never a key (write-only).',
      responses: [{ status: 200, description: 'The stored key summary', schema: stripeKeysResponseSchema }],
      errors: [{ status: 401, description: 'Unauthorized', schema: errorSchema }],
    },
    PUT: {
      summary: "Save or rotate the club's Stripe keys",
      description:
        'The club administrator or the treasurer enters all three keys. They are checked (one mode for `pk_` and `sk_`, a `whsec_` secret, an account Stripe reaches with the secret key), stored encrypted for the club and the integration is switched on with the pinned API version. Send the lock token in the platform optimistic-lock header once keys are stored.',
      requestBody: { contentType: 'application/json', schema: stripeKeysSaveSchema },
      responses: [{ status: 200, description: 'The new key summary', schema: stripeKeysResponseSchema }],
      errors: [
        { status: 400, description: 'Invalid input, `lock_token_required`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`', schema: errorSchema },
        { status: 409, description: '`optimistic_lock_conflict`', schema: errorSchema },
        {
          status: 422,
          description: '`stripe_key_invalid`, `stripe_keys_mode_mismatch`, `stripe_account_unreachable` (with `field`)',
          schema: errorSchema,
        },
      ],
    },
  },
}
