// `GET`, `PUT /api/club_documents/documents/{id}` (participation declarations spec *API*; REQ-PD01; #1697): the panel
// editor's document with its draft text and versions, and `club_documents.documents.update` (lock token
// `updatedAt`; kind and scope fixed after the first publish).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { DOCUMENT_KINDS, SCOPE_KINDS } from '../../../lib/documents'
import { documentDetail } from '../../../services/views'
import {
  COMMON_READ_ERRORS,
  COMMON_WRITE_ERRORS,
  commandResultSchema,
  documentId,
  errorSchema,
  readRoute,
  routeParam,
  runCommand,
  type RouteContext,
} from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
  PUT: { requireAuth: true, requireFeatures: ['club_documents.manage'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return readRoute(request, 'club_documents.documents.read', async (caller) =>
    documentDetail(caller.ctx.container, caller.em, caller.scope, await documentId(context)),
  )
}

export async function PUT(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(request, 'club_documents.documents.update', await routeParam(context, 'id'))
}

const versionSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  title: z.string(),
  asksAgain: z.boolean(),
  changeReason: z.string().nullable(),
  publishedAt: z.string(),
  bodySha256: z.string(),
})

const updateBody = z.object({
  updatedAt: z.string(),
  kind: z.enum(DOCUMENT_KINDS).optional(),
  title: z.string().min(1).max(120).optional(),
  scopeKind: z.enum(SCOPE_KINDS).optional(),
  sectionId: z.uuid().nullable().optional(),
  groupId: z.uuid().nullable().optional(),
  validFrom: z.string().nullable().optional(),
  validUntil: z.string().nullable().optional(),
  draftBody: z.string().nullable().optional(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Club document',
  methods: {
    GET: {
      summary: 'A document with its draft text and its versions, newest first.',
      responses: [
        {
          status: 200,
          description: 'The document',
          schema: z
            .object({ id: z.uuid(), draftBody: z.string().nullable(), versions: z.array(versionSchema) })
            .loose(),
        },
      ],
      errors: [...COMMON_READ_ERRORS, { status: 404, description: '`club_documents_not_found`', schema: errorSchema }],
    },
    PUT: {
      summary: 'Edits a document (the draft text of the next version, title, dates; kind and scope until published).',
      requestBody: { contentType: 'application/json', schema: updateBody },
      responses: [{ status: 200, description: 'Saved', schema: commandResultSchema }],
      errors: [
        ...COMMON_WRITE_ERRORS,
        { status: 422, description: '`club_documents_invalid` (with `field`)', schema: errorSchema },
      ],
    },
  },
}
