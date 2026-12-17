// `GET /api/club_documents/versions/{id}/print` (participation declarations spec *API*; REQ-PD14, the owner's print
// addition to Q-PD01; #1697): a published document version with its full text for a paper signature — club texts only,
// no person. Phase 1: the club administrator (`club_documents.manage`); phase 2 adds the treasurer and the section
// coordinator. A draft, unknown or other-club version answers 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { versionPrint } from '../../../../services/views'
import { COMMON_READ_ERRORS, documentId, errorSchema, readRoute, type RouteContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return readRoute(request, 'club_documents.versions.print', async (caller) =>
    versionPrint(
      caller.ctx.container,
      caller.em,
      caller.scope,
      await documentId(context, 'club_documents_version_not_found'),
    ),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Document version (print)',
  methods: {
    GET: {
      summary: 'A published version with its full text, for printing with blank name, date and signature lines.',
      responses: [
        {
          status: 200,
          description: 'The version',
          schema: z.object({
            clubName: z.string().nullable(),
            timeZone: z.string(),
            documentId: z.uuid(),
            documentTitle: z.string(),
            kind: z.string(),
            scopeKind: z.string(),
            scopeName: z.string().nullable(),
            number: z.number().int(),
            publishedAt: z.string(),
            asksAgain: z.boolean(),
            changeReason: z.string().nullable(),
            body: z.string(),
            bodySha256: z.string(),
            hashLabel: z.string(),
          }),
        },
      ],
      errors: [
        ...COMMON_READ_ERRORS,
        { status: 404, description: '`club_documents_version_not_found`', schema: errorSchema },
      ],
    },
  },
}
