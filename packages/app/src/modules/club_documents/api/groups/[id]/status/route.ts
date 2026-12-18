// `GET /api/club_documents/groups/{id}/status` (participation declarations spec phase 2, J-PD04, REQ-PD06, REQ-PD07,
// REQ-PD09; #1698): one group's published documents with who among its participants is confirmed, missing or has
// nobody to confirm — the phone status page `/club/documents/status?groupId=` opened from the group page. Feature
// `club_documents.status`; the group must be in the caller's reach (the administrator: any; a coordinator: their
// sections' groups; a coach: the groups they coach), else 404 like an unknown one. `canRemind` (the coordinator or the
// administrator holding `remind` or `manage`) adds each document's reminder availability, the open participants'
// confirmers (the paper picker) and the confirmation ids (print); a coach reads names and states only.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { groupStatus } from '../../../../services/staff'
import { COMMON_READ_ERRORS, documentId, errorSchema, readRoute, type RouteContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.status'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return readRoute(request, 'club_documents.groups.status', async (caller) =>
    groupStatus(
      caller.ctx,
      caller.em,
      caller.scope,
      caller.grants,
      await documentId(context, 'club_documents_scope_not_found'),
      new Date(),
    ),
  )
}

const STATES = ['confirmed', 'missing', 'no_confirmer'] as const

const rowSchema = z.object({
  personId: z.uuid(),
  displayName: z.string().nullable(),
  state: z.enum(STATES),
  confirmationId: z.uuid().nullable(),
  confirmedAt: z.string().nullable(),
  confirmedByName: z.string().nullable(),
  channel: z.string().nullable(),
  versionNumber: z.number().int().nullable(),
  confirmers: z
    .array(z.object({ personId: z.uuid(), displayName: z.string().nullable(), role: z.enum(['guardian', 'self']) }))
    .nullable(),
})

const itemSchema = z.object({
  id: z.uuid(),
  kind: z.string(),
  title: z.string(),
  scopeKind: z.string(),
  validFrom: z.string().nullable(),
  validUntil: z.string().nullable(),
  asking: z.boolean(),
  currentVersion: z.object({ id: z.uuid(), number: z.number().int(), publishedAt: z.string() }).nullable(),
  counts: z.object({
    inScope: z.number().int(),
    confirmed: z.number().int(),
    missing: z.number().int(),
    no_confirmer: z.number().int(),
  }),
  reminder: z
    .object({ recipients: z.number().int(), available: z.boolean(), nextAllowedOn: z.string().nullable() })
    .nullable(),
  rows: z.array(rowSchema),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Documents of one group',
  methods: {
    GET: {
      summary: 'The published documents covering a group, with each participant’s confirmation state.',
      responses: [
        {
          status: 200,
          description: 'The group’s documents',
          schema: z.object({
            group: z.object({ id: z.uuid(), name: z.string(), sectionId: z.string().nullable() }),
            today: z.string(),
            canRemind: z.boolean(),
            items: z.array(itemSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [
        ...COMMON_READ_ERRORS,
        {
          status: 404,
          description:
            '`club_documents_scope_not_found` (unknown group, another club’s, or outside the caller’s reach)',
          schema: errorSchema,
        },
      ],
    },
  },
}
