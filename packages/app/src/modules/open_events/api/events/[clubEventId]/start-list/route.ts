// `GET /api/open_events/events/{clubEventId}/start-list` (open tournaments spec M-OE4, M-OE5, REQ-OE12, REQ-OE13,
// DD-OE11, BR-OE5; #1114): the accepted entries of each category of a club event the caller organises, in the order
// they were accepted and numbered — a team's name, club and players, a child's name, birth year and club, the contact
// person and phone, the fee and its state, the check-in — and whether check-in runs today. With `format=csv` the same
// list is a CSV download (`;` separated, a BOM, one block per category; headers in the reader's language). Contacts
// appear only here, never publicly. An event of another club, an unknown one or one the caller does not organise
// answers 404 (D-034).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { errorResponse } from '@/modules/foundation'
import { startListQuerySchema } from '../../../../data/validators'
import { startListCsv, startListFileName, type StartListCsvLabels } from '../../../../lib/start-list'
import { startList } from '../../../../services/day'
import { openEventsErrors } from '../../../errors'
import { NO_STORE, errorSchema, memberContext } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['open_events.entries.manage'] },
}

type Context = { params: Promise<{ clubEventId: string }> }

const COLUMNS = ['number', 'name', 'club', 'players', 'contact', 'phone', 'fee', 'paid'] as const
const CHILD_COLUMNS = ['number', 'child', 'birthYear', 'club', 'guardian', 'phone', 'fee', 'paid'] as const

async function csvLabels(): Promise<StartListCsvLabels> {
  const { locale, translate } = await resolveTranslations()
  const column = (key: string) => translate(`open_events.startList.columns.${key}`, key)
  return {
    decimalSeparator: locale === 'pl' ? ',' : '.',
    yes: translate('open_events.startList.yes', 'yes'),
    no: translate('open_events.startList.no', 'no'),
    team: COLUMNS.map(column) as unknown as StartListCsvLabels['team'],
    individual: CHILD_COLUMNS.map(column) as unknown as StartListCsvLabels['individual'],
  }
}

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const params = z.object({ clubEventId: z.uuid() }).safeParse(await context.params)
    if (!params.success) return await openEventsErrors.throw('open_event_not_found')
    const member = await memberContext(request)
    if (!member.ok) return member.error
    const query = startListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!query.success) return Response.json({ error: 'Validation failed' }, { status: 400 })
    const list = await startList(
      { container: member.ctx.container, scope: member.scope, grants: member.grants },
      params.data.clubEventId,
    )
    if (!list) return await openEventsErrors.throw('open_event_not_found')
    if (query.data.format === 'csv') {
      const csv = startListCsv(
        list.categories.map((category) => ({
          name: category.name,
          kind: category.kind,
          rows: category.entries,
        })),
        await csvLabels(),
      )
      return new Response(csv, {
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="${startListFileName(list.eventName)}"`,
          'cache-control': 'private, no-store',
        },
      })
    }
    return Response.json(list, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'open_events.events.start_list')
  }
}

const entrySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  kind: z.enum(['team', 'individual']),
  teamName: z.string().nullable(),
  clubName: z.string().nullable(),
  playersCount: z.number().int().nullable(),
  childName: z.string().nullable(),
  birthYear: z.number().int().nullable(),
  childClubName: z.string().nullable(),
  contactName: z.string().describe("The team's contact person or the child's guardian"),
  contactPhone: z.string(),
  feeAmount: z.number().int().nullable().describe('Minor units fixed at acceptance'),
  feeState: z.enum(['none', 'due', 'paid', 'cancelled']),
  canRecordFee: z.boolean(),
  checkedInAt: z.string().nullable(),
  checkedInPlayers: z.number().int().nullable(),
  updatedAt: z.string(),
})

const startListSchema = z.object({
  clubEventId: z.uuid(),
  eventName: z.string(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  timeZone: z.string(),
  actingRole: z.string(),
  checkIn: z.object({
    open: z.boolean().describe('Check-in runs today (the day before the event until the day after it ends)'),
    from: z.string().nullable(),
    to: z.string().nullable(),
  }),
  categories: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      kind: z.enum(['team', 'individual']),
      birthYearFrom: z.number().int(),
      birthYearTo: z.number().int(),
      currency: z.string(),
      entries: z.array(entrySchema),
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Start list of a club event',
  methods: {
    GET: {
      summary: 'The accepted entries per category, as JSON or (`format=csv`) a CSV download',
      query: startListQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The start list (or, with `format=csv`, a `text/csv` file)',
          schema: startListSchema,
        },
      ],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 404, description: '`open_event_not_found`', schema: errorSchema },
      ],
    },
  },
}
