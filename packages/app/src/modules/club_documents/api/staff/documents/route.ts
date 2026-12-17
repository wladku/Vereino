// `GET /api/club_documents/staff/documents` (participation declarations spec phase 2, REQ-PD14; #1698): the published
// documents the caller may print as a blank version on the phone — the administrator and the treasurer every one, the
// section coordinator those of their sections and their sections' groups. Feature `club_documents.confirm` (every
// member role); a member without such a grant gets an empty list, never a 403, so the member page may always ask.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { staffDocuments } from '../../../services/staff'
import { COMMON_READ_ERRORS, readRoute } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.confirm'] },
}

export async function GET(request: Request): Promise<Response> {
  return readRoute(request, 'club_documents.staff.documents', async (caller) =>
    staffDocuments(caller.ctx.container, caller.em, caller.scope, caller.grants),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Documents to print (staff)',
  methods: {
    GET: {
      summary: 'The published documents the caller may print as a blank version for a paper signature.',
      responses: [
        {
          status: 200,
          description: 'The documents',
          schema: z.object({
            items: z.array(
              z.object({
                id: z.uuid(),
                kind: z.string(),
                title: z.string(),
                scopeKind: z.string(),
                scopeName: z.string().nullable(),
                validFrom: z.string().nullable(),
                validUntil: z.string().nullable(),
                currentVersion: z.object({ id: z.uuid(), number: z.number().int(), publishedAt: z.string() }),
              }),
            ),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: COMMON_READ_ERRORS,
    },
  },
}
