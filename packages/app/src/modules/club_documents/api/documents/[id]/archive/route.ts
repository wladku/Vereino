// `POST /api/club_documents/documents/{id}/archive` → `club_documents.documents.archive` (participation declarations spec
// *API*, *Domain Vocabulary* → Status; REQ-PD01; #1697). Undoable.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { COMMON_WRITE_ERRORS, commandResultSchema, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'club_documents.documents.archive', await routeParam(context, 'id'))
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Archives a published document: it asks nobody, its versions and confirmations stay.',
  methods: {
    POST: {
      summary: 'Archives a published document: it asks nobody, its versions and confirmations stay.',
      requestBody: { contentType: 'application/json', schema: z.object({ updatedAt: z.string() }) },
      responses: [{ status: 200, description: 'Done', schema: commandResultSchema }],
      errors: COMMON_WRITE_ERRORS,
    },
  },
}
