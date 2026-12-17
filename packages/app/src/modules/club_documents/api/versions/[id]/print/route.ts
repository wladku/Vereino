// `GET /api/club_documents/versions/{id}/print` (participation declarations spec *API*; REQ-PD14, the owner's print
// addition to Q-PD01; #1697): a published document version with its full text for a paper signature — club texts only,
// no person. Feature `club_documents.confirm` (every member role) plus a grant: the club administrator and the
// treasurer print every version, the section coordinator those of their sections' documents and their sections' groups'
// documents (phase 2, #1698). A draft, unknown or other-club version, or one outside the caller's grants, answers 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { versionPrint } from '../../../../services/views'
import { COMMON_READ_ERRORS, documentId, errorSchema, readRoute, type RouteContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.confirm'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return readRoute(request, 'club_documents.versions.print', async (caller) =>
    versionPrint(
      caller.ctx.container,
      caller.em,
      caller.scope,
      caller.grants,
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
        {
          status: 404,
          description: '`club_documents_version_not_found` (also a version outside the caller’s grants)',
          schema: errorSchema,
        },
      ],
    },
  },
}
