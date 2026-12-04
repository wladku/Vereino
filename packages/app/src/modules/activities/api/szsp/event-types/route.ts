// `GET, POST /api/activities/szsp/event-types` (SZSP copy view spec phase 2, REQ-SZ05; owner decision on #1021): the
// club's SZSP event type and subtype dictionary. Read with `activities.view` — the session forms and the "Do SZSP" list
// offer its entries; a club not seeded yet reads the provisional default (`seeded: false`, entries without an id).
// Added to by the club administrator (`activities.manage` and the `club_admin` grant) through
// `activities.szsp_event_types.create`. Nothing here reads from or writes to SZSP (REQ-SZ11). `?groupId=` (#1108) adds
// `schoolTeam`, whether that group is a team of the club's certified school: the series create form shows the pickers
// only then; a group unknown in the club answers 404 `report_group_not_found`.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { SzspEventTypeCommandResult } from '../../../commands/szsp-dictionary'
import { szspEventTypeCreateSchema } from '../../../data/validators'
import { SZSP_DICTIONARY_VERSION, SZSP_EVENT_KINDS } from '../../../lib/szsp-dictionary'
import { SZSP_LEVELS } from '../../../lib/szsp'
import { clubPzpnSchool } from '../../../services/directory'
import { readSzspDictionaryPage } from '../../../services/szsp-dictionary'
import { groupIsSchoolTeam } from '../../../services/szsp-view'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.view'] },
  POST: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = listQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const [{ items, seeded }, school, schoolTeam] = await Promise.all([
      readSzspDictionaryPage(ctx.container, scope),
      clubPzpnSchool(ctx.container, scope),
      query.groupId ? groupIsSchoolTeam(ctx.container, scope, query.groupId) : Promise.resolve(null),
    ])
    return Response.json(
      {
        items,
        total: items.length,
        page: 1,
        pageSize: Math.max(1, items.length),
        totalPages: 1,
        seeded,
        level: school.level,
        defaultVersion: SZSP_DICTIONARY_VERSION,
        schoolTeam,
      },
      { headers: { 'cache-control': 'private, no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp.event_types.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SzspEventTypeCommandResult>(
      'activities.szsp_event_types.create',
      { input: body, ctx },
    )
    return Response.json(
      { ok: true, id: result.entity.id, updatedAt: result.entity.updatedAt.toISOString() },
      { status: 201 },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp_event_types.create')
  }
}

const listQuerySchema = z.object({
  groupId: z.uuid().optional().describe('A group of the club: the answer adds `schoolTeam` for it (#1108)'),
})

const szspEventTypeItemSchema = z.object({
  id: z.string().nullable().describe('Null while the club reads the provisional default (not seeded yet)'),
  code: z.string(),
  label: z.string(),
  parentCode: z.string().nullable().describe('The type of a subtype; null for a type'),
  billable: z.boolean().describe('Counts for coach pay'),
  kind: z.enum(SZSP_EVENT_KINDS).describe('How SZSP treats it: a training or a match'),
  topic: z.string().nullable().describe('The topic it proposes when the session has no outline topic'),
  isActive: z.boolean(),
  position: z.number().int(),
  updatedAt: z.string().nullable(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'The club’s SZSP event type and subtype dictionary',
  methods: {
    GET: {
      summary: 'List the club’s SZSP event types and subtypes',
      description:
        'Every entry of the club’s dictionary, types each followed by their subtypes, deactivated ones included. A club whose dictionary has not been seeded yet (it is seeded when the club turns PZPN certification on) reads the provisional default, with `seeded: false` and `id: null`. `level` is the club’s PZPN certification level (null = not certified). With `groupId`, `schoolTeam` says whether that group is a team of the club’s certified school (null without `groupId`); a group unknown in the club answers 404.',
      query: listQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The dictionary',
          schema: z.object({
            items: z.array(szspEventTypeItemSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
            seeded: z.boolean(),
            level: z.enum(SZSP_LEVELS).nullable(),
            defaultVersion: z.string().describe('The version of the provisional default'),
            schoolTeam: z
              .boolean()
              .nullable()
              .describe('With `groupId`: whether that group is a team of the certified school; else null'),
          }),
        },
      ],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 400, description: 'Invalid `groupId`', schema: errorSchema },
        { status: 403, description: 'Missing activities.view', schema: errorSchema },
        { status: 404, description: 'report_group_not_found: `groupId` is no group of the club', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Add an SZSP event type or subtype',
      description:
        'The club administrator adds a type (`parentCode` null) or a subtype of an existing type. `code` (lower-case letters, digits and `_`, at most 40) is unique in the club and never changes. The provisional default is seeded first when the club has no dictionary yet.',
      requestBody: { contentType: 'application/json', schema: szspEventTypeCreateSchema },
      responses: [
        {
          status: 201,
          description: 'Created',
          schema: z.object({ ok: z.literal(true), id: z.string(), updatedAt: z.string() }),
        },
      ],
      errors: [
        {
          status: 400,
          description: 'szsp_entry_code_invalid, szsp_entry_parent_invalid, validation failed',
          schema: errorSchema,
        },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Missing activities.manage, scope_denied (not the club administrator)',
          schema: errorSchema,
        },
        { status: 409, description: 'szsp_entry_duplicate', schema: errorSchema },
      ],
    },
  },
}
