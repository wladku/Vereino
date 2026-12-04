// `GET`, `POST /api/duties/templates` (volunteer duty spec REQ-VD09, S-D3; phase 2, #1127): the duty templates the
// caller may see — of one session's section (`occurrenceId`, staff of the session: the "From a template" sheet), of one
// section (`sectionId`: its coordinators and the coaches of its groups), or of every section the caller coordinates —
// with the sections they write templates for; and `duties.templates.create` for a coordinator of the section.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { dutiesErrors } from '../errors'
import { TEMPLATES_PAGE_SIZE_DEFAULT, TEMPLATES_PAGE_SIZE_MAX, readTemplates } from '../../services/templates'
import {
  COMMON_ERRORS,
  NO_STORE,
  UNAUTHORIZED,
  callerContext,
  commandResultSchema,
  dutiesOn,
  errorSchema,
  isUuid,
  runCommand,
} from '../shared'
import { templateItemBody, templateViewSchema } from '../template-schemas'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.manage'] },
  POST: { requireAuth: true, requireFeatures: ['duties.coordinate'] },
}

const querySchema = z.object({
  sectionId: z.string().optional(),
  occurrenceId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(TEMPLATES_PAGE_SIZE_MAX).default(TEMPLATES_PAGE_SIZE_DEFAULT),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    const on = await dutiesOn(caller)
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query', details: parsed.error.issues }, { status: 400 })
    }
    const { sectionId, occurrenceId, page, pageSize } = parsed.data
    if (occurrenceId !== undefined && !isUuid(occurrenceId)) return await dutiesErrors.throw('duties_session_not_found')
    if (sectionId !== undefined && !isUuid(sectionId)) return await dutiesErrors.throw('duties_template_not_found')
    const list = await readTemplates(caller.ctx.container, caller.scope, caller.grants, caller.personId, on, {
      ...(sectionId ? { sectionId } : {}),
      ...(occurrenceId ? { occurrenceId } : {}),
      page,
      pageSize,
    })
    return Response.json(list, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.templates.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  return runCommand(
    request,
    'duties.templates.create',
    'duties.templates.create',
    null,
    'duties_template_not_found',
    201,
  )
}

const listSchema = z.object({
  items: z.array(templateViewSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalPages: z.number().int(),
  sections: z.array(z.object({ id: z.uuid(), name: z.string() })),
})

const createBody = z.object({
  sectionId: z.uuid(),
  name: z.string().min(1).max(60),
  items: z.array(templateItemBody).min(1).max(12),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duty templates',
  methods: {
    GET: {
      summary: 'The duty templates of a session’s section, of one section, or of every section the caller coordinates.',
      query: querySchema,
      responses: [{ status: 200, description: 'The templates', schema: listSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.manage`', schema: errorSchema },
        {
          status: 404,
          description:
            '`duties_disabled`, `duties_session_not_found`, `duties_template_not_found` (a section the caller may not use)',
          schema: errorSchema,
        },
      ],
    },
    POST: {
      summary: 'Adds a duty template to a section the caller coordinates.',
      requestBody: { contentType: 'application/json', schema: createBody },
      responses: [{ status: 201, description: 'Created', schema: commandResultSchema }],
      errors: [
        ...COMMON_ERRORS.filter((entry) => entry.status !== 409 && entry.status !== 404),
        { status: 404, description: '`duties_disabled`, `duties_template_not_found`', schema: errorSchema },
        { status: 409, description: '`duties_template_name_taken`', schema: errorSchema },
      ],
    },
  },
}
