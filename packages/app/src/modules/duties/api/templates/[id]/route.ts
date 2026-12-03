// `PUT`, `DELETE /api/duties/templates/{id}` → `duties.templates.update` / `.delete` (volunteer duty spec REQ-VD09,
// S-D3; phase 2, #1127): a coordinator of the template's section edits or deletes it with its version; slots made from
// it keep their own copy.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  COMMON_ERRORS,
  commandResultSchema,
  errorSchema,
  routeParam,
  runCommand,
  type RouteContext,
} from '../../shared'
import { templateItemBody } from '../../template-schemas'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['duties.coordinate'] },
  DELETE: { requireAuth: true, requireFeatures: ['duties.coordinate'] },
}

export async function PUT(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.templates.update',
    'duties.templates.update',
    await routeParam(context, 'id'),
    'duties_template_not_found',
  )
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.templates.delete',
    'duties.templates.delete',
    await routeParam(context, 'id'),
    'duties_template_not_found',
  )
}

const updateBody = z.object({
  name: z.string().min(1).max(60).optional(),
  items: z.array(templateItemBody).min(1).max(12).optional(),
  updatedAt: z.string(),
})

const errors = [
  ...COMMON_ERRORS.filter((entry) => entry.status !== 409 && entry.status !== 404),
  {
    status: 404,
    description: '`duties_disabled`, `duties_template_not_found` (also another club’s id)',
    schema: errorSchema,
  },
  { status: 409, description: '`duties_template_name_taken`, `optimistic_lock_conflict`', schema: errorSchema },
]

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duty template',
  methods: {
    PUT: {
      summary: 'Edits a duty template of a section the caller coordinates.',
      requestBody: { contentType: 'application/json', schema: updateBody },
      responses: [{ status: 200, description: 'Saved', schema: commandResultSchema }],
      errors,
    },
    DELETE: {
      summary: 'Deletes a duty template of a section the caller coordinates (slots made from it stay).',
      requestBody: { contentType: 'application/json', schema: z.object({ updatedAt: z.string() }) },
      responses: [{ status: 200, description: 'Deleted', schema: commandResultSchema }],
      errors,
    },
  },
}
