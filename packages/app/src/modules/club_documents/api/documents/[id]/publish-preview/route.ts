// `GET /api/club_documents/documents/{id}/publish-preview` (participation declarations spec *API*, J-PD01 step 3;
// REQ-PD02; #1697): how many people a publish would ask today and how many would be reminded ("Opublikowanie poprosi 34
// osoby o potwierdzenie (52 opiekunów i 3 dorosłych)").
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { publishPreview } from '../../../../services/views'
import { COMMON_READ_ERRORS, documentId, errorSchema, readRoute, type RouteContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return readRoute(request, 'club_documents.documents.publish_preview', async (caller) =>
    publishPreview(caller.ctx.container, caller.em, caller.scope, await documentId(context), new Date()),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Publish preview',
  methods: {
    GET: {
      summary: 'The people a publish would ask and remind today.',
      responses: [
        {
          status: 200,
          description: 'The preview',
          schema: z.object({
            inScope: z.number().int(),
            confirmers: z.number().int(),
            guardians: z.number().int(),
            adults: z.number().int(),
            noConfirmer: z.number().int(),
            nextNumber: z.number().int(),
          }),
        },
      ],
      errors: [...COMMON_READ_ERRORS, { status: 404, description: '`club_documents_not_found`', schema: errorSchema }],
    },
  },
}
