// `GET /api/club_documents/confirmations/{id}` (participation declarations spec *API*; REQ-PD08; #1697): the print
// payload of a confirmation for the adult subject, a guardian of the subject or the club administrator — the club, the
// document, the version's full text, the subject's name and birth year, the confirmer, role, channel, times, hash and
// reference number. Anyone else (a treasurer, another family) gets 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { confirmationPrint } from '../../../services/views'
import { COMMON_READ_ERRORS, documentId, errorSchema, readRoute, type RouteContext } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.confirm'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return readRoute(request, 'club_documents.confirmations.read', async (caller) =>
    confirmationPrint(
      caller.ctx.container,
      caller.em,
      caller.scope,
      caller.grants,
      await documentId(context, 'club_documents_confirmation_not_found'),
    ),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Confirmation (print)',
  methods: {
    GET: {
      summary: 'The printable confirmation.',
      responses: [
        {
          status: 200,
          description: 'The confirmation',
          schema: z
            .object({
              id: z.uuid(),
              reference: z.string(),
              clubName: z.string().nullable(),
              bodySha256: z.string(),
              channel: z.string(),
              confirmedAt: z.string(),
            })
            .loose(),
        },
      ],
      errors: [
        ...COMMON_READ_ERRORS,
        { status: 404, description: '`club_documents_confirmation_not_found`', schema: errorSchema },
      ],
    },
  },
}
