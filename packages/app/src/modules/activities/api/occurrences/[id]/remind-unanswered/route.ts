// `POST /api/activities/occurrences/{id}/remind-unanswered` — "Remind who has not answered" on the coach's attendance
// list (#2101, gap analysis round 4 P48): `activities.declaration_links.remind_unanswered` e-mails the existing personal
// declaration link to the families of the session's participants without an answer, at most once per session. Read by
// the check-off grants (a coach of the group, the session's assigned coach, the coordinator of the section, the club
// administrator).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { RemindUnansweredResult } from '../../../../commands/declaration-links'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const responseSchema = z.object({
  ok: z.literal(true),
  sent: z.boolean().describe('False when nobody was left to remind; the session may then still be reminded later'),
  unanswered: z.number().int().describe('Participants without an answer'),
  recipients: z.number().int().describe('Guardians (or participants without a guardian) sent the link'),
  sentAt: z.string().nullable().describe('When the reminder was sent; null when nothing was sent'),
})

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, RemindUnansweredResult>('activities.declaration_links.remind_unanswered', {
        input: { id },
        ctx,
      })
    return Response.json({
      ok: true,
      sent: result.sent,
      unanswered: result.unanswered,
      recipients: result.recipients,
      sentAt: result.sentAt,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.declaration_links.remind_unanswered')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Remind the families who have not answered',
  methods: {
    POST: {
      summary: 'E-mail the personal declaration link to the unanswered families of one session',
      description:
        'Only for a planned `confirm` session that has not started, and once per session. Families who answered get nothing.',
      responses: [{ status: 200, description: 'Whether a reminder was sent, and to how many', schema: responseSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied` (a session outside my groups)', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
        {
          status: 409,
          description:
            '`family_reminder_closed` (cancelled, done or started), `family_reminder_not_confirm` (an `absence_only` session) or `family_reminder_already_sent` (with `sentAt`)',
          schema: errorSchema,
        },
      ],
    },
  },
}
