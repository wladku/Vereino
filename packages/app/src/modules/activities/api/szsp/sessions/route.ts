// `GET /api/activities/szsp/sessions` (SZSP copy view spec REQ-SZ02, REQ-SZ03, DD-SZ01; #1020): the "Do SZSP" list of
// `/club/reports/pzpn` — one school team's sessions of a period (≤ 92 days) in SZSP's field order, with the "planned in
// SZSP" mark and whether the session changed since; from phase 3 (#1022) the attendance in SZSP's terms, the "copied
// to SZSP" mark and the lock time. Grants of the PZPN exports (`services/szsp-view.ts`). Nothing here
// reads from or writes to SZSP (REQ-SZ11).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { szspSessionsQuerySchema } from '../../../data/validators'
import { SZSP_LEVELS } from '../../../lib/szsp'
import { SZSP_WARNINGS } from '../../../lib/szsp-dictionary'
import { readSzspSessions } from '../../../services/szsp-view'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = szspSessionsQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const page = await readSzspSessions(ctx, scope, query)
    return Response.json(page, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp.sessions')
  }
}

const itemSchema = z.object({
  occurrenceId: z.string(),
  date: z.string().describe('`YYYY-MM-DD` in the club’s time zone'),
  start: z.string().describe('`HH:mm`'),
  end: z.string().describe('`HH:mm`'),
  place: z.string().nullable(),
  kind: z.string().describe('The session kind (training, match, sparring, tournament, camp, other)'),
  type: z.string().nullable().describe('The effective SZSP event type code (session, else series, else kind default)'),
  typeLabel: z
    .string()
    .nullable()
    .describe('Its label in the club’s dictionary (the code when the dictionary lacks it)'),
  subtype: z.string().nullable(),
  subtypeLabel: z.string().nullable(),
  typeSource: z.enum(['session', 'series', 'default']).nullable(),
  billable: z.boolean().nullable().describe('Counts for coach pay; null without a known type'),
  warnings: z
    .array(z.enum(SZSP_WARNINGS))
    .describe('Entries SZSP would reject: match_as_training, over_two_hours, unknown_type'),
  topic: z.string().describe('The outline topic, else the topic the SZSP type proposes, else the series name'),
  cancelled: z.boolean(),
  lateForPlanning: z.boolean().describe('Created or moved into its period after the SZSP planning deadline'),
  plannedFingerprint: z.string().describe('The fingerprint of the values shown; a tick sends it back'),
  planned: z
    .object({
      at: z.string(),
      by: z.object({ personId: z.string(), name: z.string().nullable() }).nullable(),
    })
    .nullable()
    .describe('The "planned in SZSP" mark; null when not marked'),
  plannedChanged: z.boolean().describe('The session changed since it was marked'),
  attendance: z
    .array(
      z.object({
        personId: z.string(),
        lastName: z.string(),
        firstName: z.string(),
        status: z.enum(['present', 'excused', 'absent']).nullable().describe('null while the player is not marked'),
        overridden: z.boolean().describe('The status is the coordinator’s override'),
        attendanceUpdatedAt: z.string().nullable().describe('The attendance row’s version; null without a row'),
      }),
    )
    .describe('The players in SZSP’s order (surname, first name) and terms; empty for a cancelled session'),
  copiedFingerprint: z.string().describe('The fingerprint of the statuses shown; a "copied" tick sends it back'),
  copied: z
    .object({
      at: z.string(),
      by: z.object({ personId: z.string(), name: z.string().nullable() }).nullable(),
    })
    .nullable()
    .describe('The "copied to SZSP" mark of the attendance; null when not marked'),
  copiedChanged: z.boolean().describe('The attendance in SZSP’s terms changed since it was marked copied'),
  lockAt: z.string().describe('When SZSP locks the attendance: 216 h (green) or 72 h after the start'),
  locked: z.boolean(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'The "Do SZSP" list of a school team',
  methods: {
    GET: {
      summary: 'A school team’s sessions of a period in SZSP’s field order, with the "planned in SZSP" mark',
      description:
        'The sessions of `groupId` starting in `from`…`to` (club time zone; at most 92 days), cancelled ones included, by start, in pages of at most 100. Each session carries the values a coach copies into PZPN’s SZSP (the SZSP type and subtype from the club’s dictionary — the session’s, else the series’, else the session kind’s default — with `billable` and the rejection `warnings`; date, start, end, place, topic — the outline topic, else the topic the type proposes, else the series name), `lateForPlanning`, the "planned in SZSP" mark with who and when, and `plannedChanged` when the values differ from those the mark was made on; and (phase 3) the players in SZSP’s order and terms (the coordinator’s override, else present/late → present, absent with a final "no" declared before the start → excused, other absence → absent, not marked → null), the "copied to SZSP" mark with `copiedChanged`, and `lockAt`, when SZSP locks the attendance. `planningDeadline` is the last day to plan the period `from` falls in: the Sunday before the week at the green level, the day 7 days before the 1st of the month at bronze, silver and gold. With `activities.reports.view` the club administrator reads any team and a coordinator the teams of their sections; with `activities.reports.view_own` a coach the groups they coach. Errors: 400 `szsp_period_invalid`; 403 `scope_denied`; 404 `report_group_not_found` (a team outside that reach, another club’s id), `szsp_not_enabled` (the club has no PZPN certification level, or the group is no team of a school section).',
      query: szspSessionsQuerySchema,
      responses: [
        {
          status: 200,
          description: 'One page of the list',
          schema: z.object({
            items: z.array(itemSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
            level: z.enum(SZSP_LEVELS),
            planningPeriod: z.object({ from: z.string(), to: z.string() }),
            planningDeadline: z.string().describe('The last day (`YYYY-MM-DD`) to plan `planningPeriod` in SZSP'),
            canOverride: z
              .boolean()
              .describe(
                'The caller may override a player’s SZSP status: the section’s coordinator or the club administrator',
              ),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'szsp_period_invalid, validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'scope_denied', schema: errorSchema },
        { status: 404, description: 'report_group_not_found, szsp_not_enabled', schema: errorSchema },
      ],
    },
  },
}
