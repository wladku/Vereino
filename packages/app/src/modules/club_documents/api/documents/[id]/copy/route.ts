// `POST /api/club_documents/documents/{id}/copy` → `club_documents.documents.copy` (participation declarations spec
// *API*; J-PD07, REQ-PD01, DD-PD07; phase 2, #1698): "Copy for the next term" — a new draft with the same kind, scope
// and text and the new term's dates. Undoable while the copy is an unpublished draft.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  COMMON_WRITE_ERRORS,
  commandResultSchema,
  errorSchema,
  routeParam,
  runCommand,
  type RouteContext,
} from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'club_documents.documents.copy', await routeParam(context, 'id'), 201)
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Copy a document for the next term',
  methods: {
    POST: {
      summary: 'Creates a draft with the same kind, scope and text, with new term dates.',
      requestBody: {
        contentType: 'application/json',
        schema: z.object({
          title: z.string().max(120).nullish(),
          validFrom: z.string().nullish(),
          validUntil: z.string().nullish(),
        }),
      },
      responses: [{ status: 201, description: 'The new draft', schema: commandResultSchema }],
      errors: [
        ...COMMON_WRITE_ERRORS,
        {
          status: 422,
          description: '`club_documents_invalid` (`validUntil` before `validFrom`)',
          schema: errorSchema,
        },
      ],
    },
  },
}
