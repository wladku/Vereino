// `GET /api/club_documents/public/{clubSlug}/versions/{versionId}` (participation declarations spec *API* → the public
// page `/p/[club]/documents/[versionId]`, REQ-PD11, Q-PD17, phase 3; #1699): the title and full text of a published
// version of a club- or section-wide document, under the club's public slug, for the applicant of the sign-up form.
// No session; rate-limited per client IP. An unknown slug, a club without a published page, an unknown version and a
// version of another club, of a draft, archived or group-wide document all answer the same 404
// `club_documents_version_not_found` without detail.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { DOCUMENT_KINDS } from '../../../../../lib/documents'
import { publicDocumentPage } from '../../../../../services/public-document'
import { clubDocumentsErrors } from '../../../../errors'

/** 120 requests per minute per client IP, like the other public pages (S8.6); disabled under integration tests. */
export const metadata = {
  GET: { requireAuth: false, rateLimit: { points: 120, duration: 60, keyPrefix: 'club_documents_public_version' } },
}

type RouteContext = { params: Promise<{ clubSlug?: string; versionId?: string }> }

/** A page without a session branch may use shared caching (S8.6); an archived document drops out within a minute. */
const CACHE_CONTROL = 'public, s-maxage=60'

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  try {
    const params = await context.params
    const container = await createRequestContainer()
    const page = await publicDocumentPage(container, params.clubSlug ?? '', params.versionId ?? '')
    if (!page) {
      const error = await clubDocumentsErrors.create('club_documents_version_not_found')
      return Response.json(error.body, { status: error.status, headers: { 'Cache-Control': CACHE_CONTROL } })
    }
    return Response.json(page, { headers: { 'Cache-Control': CACHE_CONTROL } })
  } catch (error: unknown) {
    return errorResponse(error, 'club_documents.public.version')
  }
}

const pageSchema = z.object({
  club: z
    .object({ name: z.string(), slug: z.string() })
    .loose()
    .describe("The club's public header (logo, contact, links, accent, navigation), as on every public club page"),
  timeZone: z.string().describe("The club's time zone, for the publish date"),
  version: z.object({
    id: z.uuid(),
    title: z.string(),
    kind: z.enum(DOCUMENT_KINDS),
    number: z.number().int(),
    publishedAt: z.string(),
    asksAgain: z.boolean(),
    changeReason: z.string().nullable().describe('The reason of a correction that does not ask again; else null'),
    body: z.string().describe("The club's exact text of the version, plain text with line breaks"),
    current: z.boolean().describe("Whether this is the document's current version"),
  }),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Public document text',
  methods: {
    GET: {
      summary: 'Read the public text of a published club- or section-wide document version',
      description:
        'Sessionless (Q-PD17). The title and the full text the sign-up form links to; no person, no count. Rate-limited per client IP.',
      responses: [{ status: 200, description: 'The version', schema: pageSchema }],
      errors: [
        {
          status: 404,
          description: '`club_documents_version_not_found` — the same answer for every unknown or foreign target',
          schema: z.object({ error: z.string(), code: z.string().optional() }),
        },
        { status: 429, description: 'Too many requests', schema: z.object({ error: z.string() }) },
      ],
    },
  },
}
