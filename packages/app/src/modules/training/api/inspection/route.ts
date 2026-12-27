// `GET /api/training/inspection` — the inspection pack of a group and a month (season plan and inspection pack spec,
// phase 1: *Inspection pack of a group and month*, *Printable pack*, *Pack scope*; #2026): every session of the group
// in the calendar month (club time zone) with its outline or none — a session without its own copy is covered by its
// recurring activity's series outline ("from the series") — the cancelled sessions apart, and the counts. For callers
// with `training.inspection.view` (403 without it) whose grants reach the group: a coach of it, a coordinator of its
// section, the club administrator; any other group answers 404 `group_not_in_scope`. Without `groupId` the pack is the
// first group the caller reaches; without `month` the club's current month. `sheets=1` adds the outlines in the print
// layout (the print page). Read-only; the pack carries no created or edited times (gate answer Q6).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { isCalendarMonth } from '../../lib/coverage'
import { OUTLINE_LANGUAGES, outlinePartsSchema } from '../../lib/outline'
import { OUTLINE_REVIEW_STATUSES } from '../../lib/review'
import { readInspectionPack } from '../../services/inspection'
import { errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.inspection.view'] },
}

const querySchema = z.object({
  groupId: z.uuid().optional(),
  month: z
    .string()
    .refine(isCalendarMonth, { message: 'month must be YYYY-MM' })
    .optional()
    .describe('The calendar month, `YYYY-MM`; the club’s current month by default'),
  sheets: z.enum(['0', '1']).optional().describe('`1` adds the outlines in the print layout'),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url)
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid query' }, { status: 400 })
    }
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const pack = await readInspectionPack(ctx.container, scope, await scopeContract.resolve(ctx), {
      groupId: parsed.data.groupId,
      month: parsed.data.month,
      sheets: parsed.data.sheets === '1',
    })
    return Response.json(pack, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.inspection.read')
  }
}

const sessionSchema = z.object({
  id: z.uuid(),
  activityId: z.uuid(),
  activityName: z.string().nullable(),
  type: z.string(),
  status: z.string().describe('`planned`, `done` or `cancelled`'),
  occurrenceDate: z.string().describe('The session’s day in the club calendar'),
  startAt: z.string(),
  endAt: z.string(),
  placeLabel: z.string().nullable(),
  coachName: z.string().nullable(),
})

const sourceSchema = z.enum(['session', 'series']).describe('`series`: the recurring activity’s series outline')

const sheetSchema = z.object({
  id: z.uuid(),
  authorPersonId: z.uuid(),
  authorName: z.string().nullable(),
  sectionId: z.uuid().nullable(),
  groupId: z.uuid().nullable(),
  groupName: z.string().nullable(),
  activityId: z.uuid().nullable(),
  occurrenceId: z.uuid().nullable(),
  sourceOutlineId: z.uuid().nullable(),
  language: z.enum(OUTLINE_LANGUAGES),
  topic: z.string(),
  goal: z.string(),
  specificGoals: z.string(),
  ageCategory: z.string(),
  durationMinutes: z.number().int(),
  playersCount: z.number().int().nullable(),
  equipment: z.string(),
  parts: outlinePartsSchema,
  files: z.array(
    z.object({
      attachmentId: z.uuid(),
      kind: z.enum(['pdf', 'photo']),
      fileName: z.string(),
      size: z.number().int(),
      url: z.string(),
    }),
  ),
  minutes: z.object({
    warm_up: z.number().int(),
    main: z.number().int(),
    cool_down: z.number().int(),
    total: z.number().int(),
  }),
  fileName: z.string(),
  source: sourceSchema,
  session: sessionSchema,
})

const packSchema = z.object({
  groups: z.array(z.object({ id: z.uuid(), name: z.string() })).describe('The groups the caller reaches, by name'),
  group: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  month: z.string(),
  clubName: z.string().nullable(),
  counts: z.object({
    sessions: z.number().int().describe('Sessions that are not cancelled'),
    covered: z.number().int(),
    missing: z.number().int(),
    cancelled: z.number().int(),
  }),
  rows: z.array(
    z.object({
      session: sessionSchema,
      outline: z
        .object({
          id: z.uuid(),
          topic: z.string(),
          source: sourceSchema,
          reviewStatus: z.enum(OUTLINE_REVIEW_STATUSES).describe('The coordinator’s review, informational (#2028)'),
        })
        .nullable(),
    }),
  ),
  cancelled: z.array(sessionSchema),
  sheets: z.array(sheetSchema).optional(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Inspection pack',
  methods: {
    GET: {
      summary: 'Read the inspection pack of a group and a month',
      description:
        'Every session of the group in the calendar month with its outline (own copy, else the series outline) or none, the cancelled sessions apart, and the counts; for a coach of the group, a coordinator of its section and the club administrator. A list of own data, no compliance claim; no created or edited times.',
      query: querySchema,
      responses: [{ status: 200, description: 'The pack', schema: packSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing `training.inspection.view`', schema: errorSchema },
        { status: 404, description: '`group_not_in_scope`', schema: errorSchema },
      ],
    },
  },
}
