// `POST /api/duties/occurrences/{id}/apply-template` → `duties.slots.apply_template` (volunteer duty spec REQ-VD09,
// J-VD02, **From a template** in S-D1; phase 2, #1127): the session's staff create every item of a template of the
// session's section as an independent open slot in one step. An item whose window breaks the slot window rule, or has
// started, is named in the refusal and nothing is created.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { COMMON_ERRORS, errorSchema, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.slots.apply_template',
    'duties.slots.apply_template',
    await routeParam(context, 'id'),
    'duties_session_not_found',
    201,
    (result) => ({ ok: true, ids: result.ids ?? [] }),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Apply a duty template',
  methods: {
    POST: {
      summary: 'Adds every duty of a template of the session’s section to a planned session (staff of the session).',
      requestBody: { contentType: 'application/json', schema: z.object({ templateId: z.uuid() }) },
      responses: [
        {
          status: 201,
          description: 'The slots created, in the template’s order',
          schema: z.object({ ok: z.literal(true), ids: z.array(z.uuid()) }),
        },
      ],
      errors: [
        ...COMMON_ERRORS.filter((entry) => ![400, 404, 409].includes(entry.status)),
        {
          status: 400,
          description: '`duties_template_window_invalid` (names the item `item`), invalid input',
          schema: errorSchema,
        },
        {
          status: 404,
          description:
            '`duties_disabled`, `duties_session_not_found`, `duties_template_not_found` (another section’s or club’s template)',
          schema: errorSchema,
        },
        {
          status: 409,
          description: '`duties_slot_closed`, `duties_template_item_started` (names the item)',
          schema: errorSchema,
        },
      ],
    },
  },
}
