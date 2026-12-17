// `GET /api/club_documents/me/documents/{id}` (participation declarations spec *API*; REQ-PD03; #1697): one document for
// the caller with the current version's text, each subject's state and the confirmation history; 404 when it does not
// apply to the caller or a ward (a draft, another club's, another section's).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { memberDocument } from '../../../../services/views'
import { COMMON_READ_ERRORS, documentId, errorSchema, readRoute, type RouteContext } from '../../../shared'
import { memberDocumentSchema } from '../schemas'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.confirm'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return readRoute(request, 'club_documents.me.document', async (caller) =>
    memberDocument(caller.ctx.container, caller.em, caller.scope, caller.grants, new Date(), await documentId(context)),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'My document',
  methods: {
    GET: {
      summary: 'A document that applies to the caller or a ward, with its current text and history.',
      responses: [
        {
          status: 200,
          description: 'The document',
          schema: memberDocumentSchema.extend({
            body: z.string().nullable(),
            history: z.array(
              z.object({
                id: z.uuid(),
                subjectPersonId: z.uuid(),
                versionNumber: z.number().int(),
                confirmedAt: z.string(),
                confirmedByName: z.string().nullable(),
                channel: z.string(),
              }),
            ),
          }),
        },
      ],
      errors: [...COMMON_READ_ERRORS, { status: 404, description: '`club_documents_not_found`', schema: errorSchema }],
    },
  },
}
