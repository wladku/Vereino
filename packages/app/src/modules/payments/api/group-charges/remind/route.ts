// `POST /api/payments/group-charges/remind` — "Send reminder" on M-18 (payments spec API row
// `/api/payments/group-charges/remind`; REQ-033, TEST-045; issue #117 E07-S10): `payments.group_charges.remind`
// reminds each payer of a child's overdue charges of the caller's group of their list and total, by e-mail and in the
// app, and says how many payers it reached and how many it could not (#1799).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { GroupRemindResult } from '../../../commands/group-charges'
import { groupRemindSchema } from '../../../data/validators'
import { errorSchema } from '../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['payments.groups.collect'] },
}

const responseSchema = z.object({
  ok: z.literal(true),
  charges: z.number().int().describe('Overdue charges with a payer'),
  recipients: z.number().int().describe('Payers reminded (same as `sent`; kept for older clients)'),
  sent: z.number().int().describe('Payers reminded, by e-mail and/or in the app'),
  withoutEmail: z.number().int().describe('Of the payers reminded, those reached only in the app (no e-mail address)'),
  unreachable: z.number().int().describe('Payers with neither an e-mail address nor an account: nothing was sent'),
})

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, GroupRemindResult>('payments.group_charges.remind', {
        input: typeof body === 'object' && body !== null ? body : {},
        ctx,
      })
    return Response.json({
      ok: true,
      charges: result.charges,
      recipients: result.recipients,
      sent: result.reach.sent,
      withoutEmail: result.reach.withoutEmail,
      unreachable: result.reach.unreachable,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'payments.group_charges.remind')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Payments',
  summary: 'Remind payers of overdue charges',
  methods: {
    POST: {
      summary: "Remind the payers of a child's overdue charges of my group",
      description:
        'One reminder per payer listing their overdue charges of the group: by e-mail with an address and in the app ' +
        'with an account. A payer with neither is counted in `unreachable`. Each call sends again.',
      requestBody: { contentType: 'application/json', schema: groupRemindSchema },
      responses: [
        {
          status: 200,
          description: 'How many charges, payers reminded and payers unreachable',
          schema: responseSchema,
        },
      ],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 403, description: '`scope_denied`, `charge_out_of_scope`', schema: errorSchema },
        { status: 404, description: 'Group not found', schema: errorSchema },
      ],
    },
  },
}
