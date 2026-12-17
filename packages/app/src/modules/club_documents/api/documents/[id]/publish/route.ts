// `POST /api/club_documents/documents/{id}/publish` → `club_documents.documents.publish` (participation declarations
// spec *API*; REQ-PD01, REQ-PD02; #1697): freezes the draft text into the next version; `asksAgain: false` with a
// reason publishes a correction that keeps the earlier confirmations current.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { COMMON_WRITE_ERRORS, errorSchema, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'club_documents.documents.publish', await routeParam(context, 'id'), 200, (result) => ({
    ok: true,
    id: result.id,
    status: result.status,
    updatedAt: result.updatedAt,
    versionId: result.version?.id ?? null,
    number: result.version?.number ?? null,
    askedCount: result.version?.askedCount ?? 0,
  }))
}

const bodySchema = z.object({
  updatedAt: z.string(),
  asksAgain: z.boolean().optional(),
  changeReason: z.string().max(200).nullable().optional(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Publish a club document version',
  methods: {
    POST: {
      summary: 'Publishes the draft text as the next version; reminds the confirmers once when it asks again.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [
        {
          status: 200,
          description: 'Published',
          schema: z.object({
            ok: z.literal(true),
            id: z.uuid(),
            status: z.string(),
            updatedAt: z.string(),
            versionId: z.uuid(),
            number: z.number().int(),
            askedCount: z.number().int(),
          }),
        },
      ],
      errors: [
        ...COMMON_WRITE_ERRORS,
        {
          status: 422,
          description: '`club_documents_empty_body`, `club_documents_reason_required`, `club_documents_invalid`',
          schema: errorSchema,
        },
      ],
    },
  },
}
