// `POST /api/club_documents/documents/{id}/reminders` → `club_documents.reminders.send` (participation declarations spec
// *API*; J-PD04, REQ-PD07, Q-PD05; phase 2, #1698): "Remind" — the confirmers of the missing people in the caller's
// reach (the club administrator: the whole club; a coordinator: their sections' groups), optionally of one group or
// some of the missing people, each at most once per document in any 3 days (the reminder at publish included).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import type { RemindResult } from '../../../../commands/reminders'
import { COMMON_WRITE_ERRORS, errorSchema, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['club_documents.remind'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'club_documents.reminders.send', await routeParam(context, 'id'), 202, (result) => {
    const { reminders } = result as RemindResult
    return { recipients: reminders.recipients, nextAllowedAt: reminders.nextAllowedOn }
  })
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Remind about a document',
  methods: {
    POST: {
      summary: 'Reminds the confirmers of the missing people (in the app, by e-mail and push), at most every 3 days.',
      requestBody: {
        contentType: 'application/json',
        schema: z.object({ groupId: z.uuid().nullish(), personIds: z.array(z.uuid()).min(1).max(500).nullish() }),
      },
      responses: [
        {
          status: 202,
          description: 'Reminders queued',
          schema: z.object({ recipients: z.number().int(), nextAllowedAt: z.string().nullable() }),
        },
      ],
      errors: [
        ...COMMON_WRITE_ERRORS.filter((entry) => entry.status !== 404 && entry.status !== 409),
        {
          status: 404,
          description: '`club_documents_not_found`, `club_documents_scope_not_found` (a group outside the reach)',
          schema: errorSchema,
        },
        { status: 409, description: '`club_documents_wrong_status` (the document asks nobody)', schema: errorSchema },
        {
          status: 429,
          description: '`club_documents_reminder_too_soon` with `nextAllowedOn`',
          schema: errorSchema,
        },
      ],
    },
  },
}
