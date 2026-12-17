// `POST /api/club_documents/documents/{id}/confirmations` → `club_documents.confirmations.confirm` (participation
// declarations spec *API*; REQ-PD03–PD05; #1697): the caller confirms the current version for themself (an adult) or
// for wards (1–10 subjects). Phase 2 (#1698): a body with `channel: 'paper'` records a signed paper received by staff
// (`club_documents.confirmations.record_paper`: the club administrator, or the section coordinator for their sections'
// groups, holding `club_documents.remind` or `.manage`) with the date on the paper and the confirmer it names.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { COMMON_WRITE_ERRORS, errorSchema, routeParam, runCommand, type RouteContext } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['club_documents.confirm'] },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null)
  const paper = !!body && typeof body === 'object' && (body as { channel?: unknown }).channel === 'paper'
  return runCommand(
    request,
    paper ? 'club_documents.confirmations.record_paper' : 'club_documents.confirmations.confirm',
    await routeParam(context, 'id'),
    201,
    (result) => ({ items: result.confirmations ?? [], skipped: result.skipped ?? [] }),
  )
}

const bodySchema = z.union([
  z.object({ versionId: z.uuid(), subjectPersonIds: z.array(z.uuid()).min(1).max(10) }),
  z.object({
    channel: z.literal('paper'),
    versionId: z.uuid(),
    subjectPersonIds: z.array(z.uuid()).min(1).max(10),
    confirmedOn: z.string().describe('The date on the paper, YYYY-MM-DD: not after today, not before the version.'),
    byPersonId: z.uuid().nullish().describe('The confirmer the paper names (a guardian or the adult), or none.'),
    note: z.string().max(200).nullish(),
  }),
])

export const openApi: OpenApiRouteDoc = {
  tag: 'Club documents',
  summary: 'Confirm a club document',
  methods: {
    POST: {
      summary:
        'Confirms the current version for the caller or the caller’s wards, or (staff, `channel: paper`) records a signed paper; idempotent per subject.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [
        {
          status: 201,
          description: 'Recorded',
          schema: z.object({
            items: z.array(z.object({ subjectPersonId: z.uuid(), confirmationId: z.uuid(), created: z.boolean() })),
            skipped: z.array(z.object({ subjectPersonId: z.uuid(), reason: z.string() })),
          }),
        },
      ],
      errors: [
        ...COMMON_WRITE_ERRORS.filter((entry) => entry.status !== 409 && entry.status !== 403),
        { status: 403, description: '`club_documents_not_confirmer`', schema: errorSchema },
        {
          status: 422,
          description:
            '`club_documents_invalid` (paper: `confirmedOn` in the future or before the version, `byPersonId`)',
          schema: errorSchema,
        },
        {
          status: 409,
          description: '`club_documents_version_changed` (with `currentVersionId`), `club_documents_wrong_status`',
          schema: errorSchema,
        },
      ],
    },
  },
}
