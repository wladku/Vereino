// `GET /api/club_documents/status` (participation declarations spec *API*; REQ-PD06; #1697): who in a document's scope
// is confirmed, missing or has nobody to confirm, filtered by section, group and state, paged. Phase 1: the club
// administrator's panel status table (`club_documents.manage`); phase 2 adds the coach and coordinator grants.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { clubDocumentsErrors } from '../errors'
import { PAGE_SIZE_MAX, statusTable } from '../../services/views'
import { COMMON_READ_ERRORS, errorSchema, invalidQuery, isUuid, readRoute } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

const STATES = ['confirmed', 'missing', 'no_confirmer'] as const

const querySchema = z.object({
  documentId: z.string(),
  sectionId: z.string().optional(),
  groupId: z.string().optional(),
  state: z.enum(STATES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(50),
})

export async function GET(request: Request): Promise<Response> {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return invalidQuery(parsed.error.issues)
  const { documentId, sectionId, groupId, ...rest } = parsed.data
  return readRoute(request, 'club_documents.status', async (caller) => {
    if (!isUuid(documentId)) return clubDocumentsErrors.throw('club_documents_not_found')
    if ((sectionId && !isUuid(sectionId)) || (groupId && !isUuid(groupId))) {
      return clubDocumentsErrors.throw('club_documents_scope_not_found')
    }
    return statusTable(
      caller.ctx.container,
      caller.em,
      caller.scope,
      { documentId, ...(sectionId ? { sectionId } : {}), ...(groupId ? { groupId } : {}), ...rest },
      new Date(),
    )
  })
}

const rowSchema = z.object({
  personId: z.uuid(),
  displayName: z.string().nullable(),
  groups: z.array(z.object({ id: z.uuid(), name: z.string() })),
  state: z.enum(STATES),
  confirmationId: z.uuid().nullable(),
  confirmedAt: z.string().nullable(),
  confirmedByName: z.string().nullable(),
  channel: z.string().nullable(),
  versionNumber: z.number().int().nullable(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Confirmation status',
  methods: {
    GET: {
      summary: 'Who in a document’s scope has a current confirmation, is missing, or has nobody to confirm.',
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'The status rows',
          schema: z.object({
            items: z.array(rowSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
            counts: z.object({
              inScope: z.number().int(),
              confirmed: z.number().int(),
              missing: z.number().int(),
              no_confirmer: z.number().int(),
            }),
          }),
        },
      ],
      errors: [
        ...COMMON_READ_ERRORS,
        {
          status: 404,
          description: '`club_documents_not_found`, `club_documents_scope_not_found`',
          schema: errorSchema,
        },
      ],
    },
  },
}
