// `POST /api/activities/fixtures/commit` — `activities.fixtures.import` (fixture import spec phase 1, #1853; REQ-FI01,
// REQ-FI02, REQ-FI04, REQ-FI06; DD-FI07, DD-FI08): writes the rows the coordinator kept from the preview. Before the
// command takes the schedule lock, the route classifies the rows once more and, when they still match the preview,
// creates the missing opponents of the new rows through `groups.external_teams.create` (each with its own audit entry
// and transaction; they stay if the import then fails, and the next import reuses them by name). The command then
// classifies again under the lock and answers 409 `fixture_preview_stale` or `fixture_conflict` with nothing written.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { z } from 'zod'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import type { FixtureImportResult } from '../../../commands/fixtures'
import { fixtureCommitSchema } from '../../../data/validators'
import { classifyCommit, missingOpponents } from '../../../services/fixture-import'
import { errorSchema } from '../../shared'
import { authorizedTeam } from '../shared'

const logger = createLogger('activities').child({ component: 'fixture-commit' })

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

const responseSchema = z.object({
  created: z.number().int(),
  adopted: z.number().int(),
  updated: z.number().int(),
  moved: z.number().int(),
  skipped: z.number().int().describe('Rows of the file that were not written (not kept, or not writable).'),
  opponentsCreated: z.number().int(),
  activityIds: z.array(z.uuid()).describe('The new one-off `match` activities.'),
})

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const input = typeof body === 'object' && body !== null ? body : {}
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    let opponentsCreated = 0
    // An invalid body goes straight to the command, which answers 400 with the problems.
    const parsed = fixtureCommitSchema.safeParse(input)
    if (parsed.success && parsed.data.ourTeam) {
      const em = ctx.container.resolve<EntityManager>('em').fork()
      await authorizedTeam(ctx, em, scope, parsed.data.groupId)
      const { kept, fresh } = await classifyCommit(ctx, em, scope, parsed.data, new Date())
      for (const name of fresh ? await missingOpponents(ctx, em, scope, kept) : []) {
        await commandBus.execute('groups.external_teams.create', { input: { name }, ctx })
        opponentsCreated += 1
      }
    }
    const { result } = await commandBus.execute<unknown, FixtureImportResult>('activities.fixtures.import', {
      input,
      ctx,
    })
    logger.info('Fixture import', { ...scope, counts: result.counts, opponentsCreated })
    return Response.json({ ...result.counts, opponentsCreated, activityIds: result.activityIds })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.fixtures.import')
  }
}

const requestSchema = fixtureCommitSchema

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Import fixtures',
  methods: {
    POST: {
      summary: 'Write the kept rows of a fixture preview',
      description:
        'Sends back the readable `fixtures` of the preview, the `rowNo`s the coordinator keeps (`new`, `adopted`, `updated` and `moved` rows only), the form choices and `previewHash` (SHA-256 of the `rowNo:stamp` lines of the kept rows). Missing opponents of new rows are created first. Under the schedule lock the rows are classified again; a new row becomes a one-off `match` with one session, an adopted row stamps its fixture key, and updated and moved rows move their session (the families get the usual "moved" notice). New matches send no notification.',
      requestBody: { contentType: 'application/json', schema: requestSchema },
      responses: [{ status: 200, description: 'What was written', schema: responseSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 403, description: 'Missing feature, or `scope_denied` (a team of another section)', schema: errorSchema },
        { status: 404, description: '`group_not_found`, or an unknown home place', schema: errorSchema },
        {
          status: 409,
          description:
            '`fixture_preview_stale` (the rows changed since the preview, or a concurrent import), `fixture_conflict` with `conflicts`: every kept row that collides, `{ rowNo, kind: place | coach, sessions, blocks }` or `{ rowNo, kind: closed, opening }`; nothing is written',
          schema: errorSchema,
        },
        {
          status: 422,
          description:
            '`fixture_team_unknown` (`ourTeam` missing or named by no row), `activity_type_requires_team`, `activity_group_inactive`, `place_not_bookable`',
          schema: errorSchema,
        },
        { status: 500, description: 'The occupancy provider failed: the import is refused (fails closed)', schema: errorSchema },
      ],
    },
  },
}
