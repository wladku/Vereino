// `GET /api/club_documents/me/documents` (participation declarations spec *API*; REQ-PD03; #1697): the documents that
// apply to the caller and the caller's wards — awaiting first, then confirmed, then archived — with each subject's
// state and current confirmation. `personId` narrows to one of them (the ward and profile widgets); any other person
// answers 404.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { clubDocumentsErrors } from '../../errors'
import { memberDocumentList } from '../../../services/views'
import { COMMON_READ_ERRORS, errorSchema, invalidQuery, isUuid, readRoute } from '../../shared'
import { memberDocumentSchema } from './schemas'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.confirm'] },
}

const querySchema = z.object({ personId: z.string().optional() })

export async function GET(request: Request): Promise<Response> {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return invalidQuery(parsed.error.issues)
  const { personId } = parsed.data
  return readRoute(request, 'club_documents.me.documents', async (caller) => {
    if (personId !== undefined && !isUuid(personId)) return clubDocumentsErrors.throw('club_documents_not_found')
    return memberDocumentList(caller.ctx.container, caller.em, caller.scope, caller.grants, new Date(), personId)
  })
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'My documents',
  methods: {
    GET: {
      summary: 'The documents that apply to the caller and the caller’s wards.',
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'The documents',
          schema: z.object({
            items: z.array(memberDocumentSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [
        ...COMMON_READ_ERRORS,
        { status: 404, description: '`club_documents_not_found` (a person not mine)', schema: errorSchema },
      ],
    },
  },
}
