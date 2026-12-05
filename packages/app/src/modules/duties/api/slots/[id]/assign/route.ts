// `POST /api/duties/slots/{id}/assign` → `duties.signups.assign` (volunteer duty spec REQ-VD14, J-VD04, **Przypisz**;
// phase 4, #1129): the staff who manage the slot assign an eligible person, who must accept. The assignment holds a place
// (201 `proposed` with `expiresAt`) and the person is told; it expires at `min(slot start, max(cut-off, assigned + 12 h))`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { COMMON_ERRORS, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['duties.manage'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return runCommand(
    request,
    'duties.signups.assign',
    'duties.signups.assign',
    await routeParam(context, 'id'),
    'duties_slot_not_found',
    201,
    (result) => ({
      ok: true,
      id: result.id,
      status: result.status,
      updatedAt: result.updatedAt,
      expiresAt: result.expiresAt ?? null,
    }),
  )
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duty assignment',
  methods: {
    POST: {
      summary:
        'Assigns an eligible person to the slot; the assignment holds a place until the person accepts, declines or it expires (at the cut-off, or 12 hours after a late assignment, never after the start).',
      requestBody: { contentType: 'application/json', schema: z.object({ personId: z.uuid() }) },
      responses: [
        {
          status: 201,
          description: 'Assigned (`proposed`)',
          schema: z.object({
            ok: z.literal(true),
            id: z.uuid(),
            status: z.literal('proposed'),
            updatedAt: z.string(),
            expiresAt: z.string().nullable(),
          }),
        },
      ],
      errors: COMMON_ERRORS.map((entry) =>
        entry.status === 404
          ? {
              ...entry,
              description: `${entry.description}, \`duties_candidate_not_found\` (not eligible for the slot)`,
            }
          : entry,
      ),
    },
  },
}
