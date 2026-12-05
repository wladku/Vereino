// `POST /api/duties/slots/{id}/help-request` → `duties.slots.request_help` (volunteer duty spec REQ-VD13, "Poproś o
// pomoc"; phase 3, #1128): the session's staff ask the eligible people not on a slot with free places for help, at most
// once per slot every 6 hours (429 `duties_help_too_soon` with `nextAt`). Answers how many people it went to.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { COMMON_ERRORS, errorSchema, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.slots.request_help',
    'duties.slots.request_help',
    await routeParam(context, 'id'),
    'duties_slot_not_found',
    200,
    (result) => ({
      ok: true,
      id: result.id,
      status: result.status,
      updatedAt: result.updatedAt,
      recipientCount: result.recipientCount ?? 0,
      nextHelpRequestAt: result.nextHelpRequestAt ?? null,
    }),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duty help request',
  methods: {
    POST: {
      summary:
        'Sends "ask for help" for a slot with free places to the eligible people not on it; at most once per slot every 6 hours.',
      requestBody: { contentType: 'application/json', schema: z.object({}) },
      responses: [
        {
          status: 200,
          description: 'Sent',
          schema: z.object({
            ok: z.literal(true),
            id: z.uuid(),
            status: z.string(),
            updatedAt: z.string(),
            recipientCount: z.number().int(),
            nextHelpRequestAt: z.string().nullable(),
          }),
        },
      ],
      errors: [
        ...COMMON_ERRORS.filter((entry) => entry.status !== 429),
        {
          status: 429,
          description: '`duties_help_too_soon` (with `nextAt`), `duties_rate_limited` (with `Retry-After`)',
          schema: errorSchema.extend({ nextAt: z.string().optional(), retryAfterSeconds: z.number().optional() }),
        },
      ],
    },
  },
}
