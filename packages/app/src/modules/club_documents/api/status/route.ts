// `GET /api/club_documents/status` (participation declarations spec *API*; REQ-PD06; #1697, #1698): who in a
// document's scope is confirmed, missing or has nobody to confirm, filtered by section, group and state, paged. Feature
// `club_documents.status` (the club administrator through `club_documents.*`, the coordinator and the coach); the club
// administrator reads the whole club, a coordinator the participants of their sections' groups, a coach those of the
// groups they coach (record grants, never a role name). A staff member without any of these grants lists nobody.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { clubDocumentsErrors } from '../errors'
import { staffReach } from '../../lib/staff'
import { reachableGroups } from '../../services/staff'
import { PAGE_SIZE_MAX, statusTable } from '../../services/views'
import { COMMON_READ_ERRORS, errorSchema, invalidQuery, isUuid, readRoute } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.status'] },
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
    const reach = staffReach(caller.grants)
    const groups = await reachableGroups(caller.ctx.container, caller.scope, reach, caller.em)
    return statusTable(
      caller.ctx.container,
      caller.em,
      caller.scope,
      { documentId, ...(sectionId ? { sectionId } : {}), ...(groupId ? { groupId } : {}), ...rest },
      new Date(),
      groups === null ? null : new Set(groups.keys()),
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
          description:
            '`club_documents_not_found`, `club_documents_scope_not_found` (also a group outside the caller’s reach)',
          schema: errorSchema,
        },
      ],
    },
  },
}
