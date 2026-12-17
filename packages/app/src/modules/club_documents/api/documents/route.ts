// `GET`, `POST /api/club_documents/documents` (participation declarations spec *API*; REQ-PD01; #1697): the panel list
// of the club's documents with today's confirmed and in-scope counts, and `club_documents.documents.create`. The club
// administrator only (`club_documents.manage`, the `club_admin` grant in the command).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { DOCUMENT_KINDS, DOCUMENT_STATUSES, SCOPE_KINDS } from '../../lib/documents'
import { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX, listDocuments } from '../../services/views'
import { COMMON_READ_ERRORS, COMMON_WRITE_ERRORS, errorSchema, invalidQuery, readRoute, runCommand } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
  POST: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

const querySchema = z.object({
  status: z.enum(DOCUMENT_STATUSES).optional(),
  kind: z.enum(DOCUMENT_KINDS).optional(),
  scopeKind: z.enum(SCOPE_KINDS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
})

export async function GET(request: Request): Promise<Response> {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return invalidQuery(parsed.error.issues)
  return readRoute(request, 'club_documents.documents.list', (caller) =>
    listDocuments(caller.ctx.container, caller.em, caller.scope, parsed.data, new Date()),
  )
}

export async function POST(request: Request): Promise<Response> {
  return runCommand(request, 'club_documents.documents.create', null, 201)
}

const documentRow = z.object({
  id: z.uuid(),
  kind: z.enum(DOCUMENT_KINDS),
  title: z.string(),
  scopeKind: z.enum(SCOPE_KINDS),
  sectionId: z.uuid().nullable(),
  groupId: z.uuid().nullable(),
  scopeName: z.string().nullable(),
  validFrom: z.string().nullable(),
  validUntil: z.string().nullable(),
  status: z.enum(DOCUMENT_STATUSES),
  currentVersionId: z.uuid().nullable(),
  currentVersionNumber: z.number().int().nullable(),
  updatedAt: z.string(),
  inScopeCount: z.number().int(),
  confirmedCount: z.number().int(),
  missingCount: z.number().int(),
  noConfirmerCount: z.number().int(),
})

const createBody = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  title: z.string().min(1).max(120),
  scopeKind: z.enum(SCOPE_KINDS),
  sectionId: z.uuid().nullable().optional(),
  groupId: z.uuid().nullable().optional(),
  validFrom: z.string().nullable().optional(),
  validUntil: z.string().nullable().optional(),
  draftBody: z.string().nullable().optional(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Club documents',
  methods: {
    GET: {
      summary: 'The club’s documents with today’s confirmed and in-scope counts.',
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'The documents',
          schema: z.object({
            items: z.array(documentRow),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: COMMON_READ_ERRORS,
    },
    POST: {
      summary: 'Adds a draft document (not shown to members until published).',
      requestBody: { contentType: 'application/json', schema: createBody },
      responses: [
        { status: 201, description: 'Created', schema: z.object({ ok: z.literal(true), id: z.uuid() }).loose() },
      ],
      errors: [
        ...COMMON_WRITE_ERRORS.filter((entry) => entry.status !== 409),
        { status: 404, description: '`club_documents_scope_not_found`', schema: errorSchema },
        { status: 422, description: '`club_documents_invalid` (with `field`)', schema: errorSchema },
      ],
    },
  },
}
