// `POST /api/activities/fixtures/commit` — `activities.fixtures.import` (fixture import spec phase 1, #1853; REQ-FI01,
// REQ-FI02, REQ-FI04, REQ-FI06; DD-FI07, DD-FI08): writes the rows the coordinator kept from the preview. Before the
// command takes the schedule lock, the route classifies the rows once more and, when they still match the preview,
// creates the missing opponents of the new rows through `groups.external_teams.create` (each with its own audit entry
// and transaction; they stay if the import then fails, and the next import reuses them by name). The command then
// classifies again under the lock and answers 409 `fixture_preview_stale` or `fixture_conflict` with nothing written.
// Phase 2 (#1870; REQ-FI07, DD-FI13): the answer carries the import's `undoToken`; `{ undoToken }` alone undoes the
// caller's own import (409 `fixture_undo_blocked` when a match was used), and `GET ?groupId=` returns the caller's last
// import of that team that can still be undone (the page's history line). Both go through this route, as the bulk move
// of `groups` does, because a coordinator holds `activities.manage` but not the platform's `audit_logs.undo_self`.
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { z } from 'zod'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { activitiesErrors } from '../../errors'
import { FIXTURE_IMPORT_RESOURCE_KIND, type FixtureImportResult } from '../../../commands/fixtures'
import { fixtureCommitSchema } from '../../../data/validators'
import { authorizedTeam, classifyCommit, fixtureEm, missingOpponents } from '../../../services/fixture-import'
import { errorSchema } from '../../shared'

const logger = createLogger('activities').child({ component: 'fixture-commit' })

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.manage'] },
  POST: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

const IMPORT_COMMAND_ID = 'activities.fixtures.import'

type ImportLog = {
  id: string
  commandId?: string | null
  actorUserId?: string | null
  tenantId?: string | null
  organizationId?: string | null
  executionState?: string | null
  createdAt?: Date | string | null
  undoToken?: string | null
  contextJson?: unknown
}

type ActionLogReader = {
  findByUndoToken(token: string): Promise<ImportLog | null>
  latestUndoableForResource(params: {
    actorUserId: string
    tenantId: string
    organizationId: string
    resourceKind: string
    resourceId: string
  }): Promise<ImportLog | null>
}

const undoSchema = z.object({ undoToken: z.string().min(1).max(200) }).strict()
const lastImportQuerySchema = z.object({ groupId: z.uuid() })

const responseSchema = z.object({
  created: z.number().int(),
  adopted: z.number().int(),
  updated: z.number().int(),
  moved: z.number().int(),
  skipped: z.number().int().describe('Rows of the file that were not written (not kept, or not writable).'),
  opponentsCreated: z.number().int(),
  activityIds: z.array(z.uuid()).describe('The new one-off `match` activities.'),
  undoToken: z.string().nullable().describe('Sent back as `{ undoToken }` to undo this import.'),
})

const lastImportSchema = z.object({
  lastImport: z
    .object({
      at: z.string().describe('When the import ran (ISO 8601).'),
      created: z.number().int(),
      adopted: z.number().int(),
      updated: z.number().int(),
      moved: z.number().int(),
      undoToken: z.string(),
    })
    .nullable()
    .describe("The caller's own last import of the team that can still be undone, or null."),
})

/**
 * Undoes an import with its undo token: only the caller's own import in the caller's club, still undoable; the
 * command's replay check then confirms the team is in the caller's planning scope. Another token answers 422.
 */
async function undoImport(ctx: CommandRuntimeContext, undoToken: string): Promise<void> {
  const log = await ctx.container.resolve<ActionLogReader>('actionLogService').findByUndoToken(undoToken)
  const scope = trustedScopeOf(ctx)
  const own =
    log !== null &&
    log.commandId === IMPORT_COMMAND_ID &&
    log.executionState === 'done' &&
    Boolean(ctx.auth?.sub) &&
    log.actorUserId === ctx.auth?.sub &&
    scope !== null &&
    log.tenantId === scope.tenantId &&
    log.organizationId === scope.organizationId
  if (!own) await activitiesErrors.throw('activities_reference_invalid', { field: 'undoToken' })
  await ctx.container.resolve<CommandBus>('commandBus').undo(undoToken, ctx)
}

function countOf(counts: Record<string, unknown>, key: string): number {
  const value = counts[key]
  return typeof value === 'number' && Number.isInteger(value) ? value : 0
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope || !ctx.auth?.sub) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = lastImportQuerySchema.safeParse({ groupId: new URL(request.url).searchParams.get('groupId') })
    if (!query.success) return await activitiesErrors.throw('fixture_group_not_found', { field: 'groupId' })
    await authorizedTeam(ctx, fixtureEm(ctx), scope, query.data.groupId)
    const log = await ctx.container.resolve<ActionLogReader>('actionLogService').latestUndoableForResource({
      actorUserId: ctx.auth.sub,
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      resourceKind: FIXTURE_IMPORT_RESOURCE_KIND,
      resourceId: query.data.groupId,
    })
    if (!log || log.commandId !== IMPORT_COMMAND_ID || !log.undoToken || !log.createdAt) {
      return Response.json({ lastImport: null }, { headers: { 'cache-control': 'private, no-store' } })
    }
    const context = (log.contextJson && typeof log.contextJson === 'object' ? log.contextJson : {}) as {
      counts?: Record<string, unknown>
    }
    const counts = context.counts ?? {}
    return Response.json(
      {
        lastImport: {
          at: new Date(log.createdAt).toISOString(),
          created: countOf(counts, 'created'),
          adopted: countOf(counts, 'adopted'),
          updated: countOf(counts, 'updated'),
          moved: countOf(counts, 'moved'),
          undoToken: log.undoToken,
        },
      },
      { headers: { 'cache-control': 'private, no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'activities.fixtures.last_import')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const input = typeof body === 'object' && body !== null ? body : {}
    if ('undoToken' in input) {
      await undoImport(ctx, undoSchema.parse(input).undoToken)
      return Response.json({ ok: true })
    }
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    let opponentsCreated = 0
    // An invalid body goes straight to the command, which answers 400 with the problems.
    const parsed = fixtureCommitSchema.safeParse(input)
    if (parsed.success && parsed.data.ourTeam) {
      const em = fixtureEm(ctx)
      await authorizedTeam(ctx, em, scope, parsed.data.groupId)
      const { kept, fresh } = await classifyCommit(ctx, em, scope, parsed.data, new Date())
      for (const name of fresh ? await missingOpponents(ctx, em, scope, kept) : []) {
        await commandBus.execute('groups.external_teams.create', { input: { name }, ctx })
        opponentsCreated += 1
      }
    }
    const executed = await commandBus.execute<unknown, FixtureImportResult>(IMPORT_COMMAND_ID, { input, ctx })
    const result = executed.result
    const logEntry: unknown = executed.logEntry
    logger.info('Fixture import', { ...scope, counts: result.counts, opponentsCreated })
    const undoToken = (logEntry as { undoToken?: unknown } | null | undefined)?.undoToken
    return Response.json({
      ...result.counts,
      opponentsCreated,
      activityIds: result.activityIds,
      undoToken: typeof undoToken === 'string' ? undoToken : null,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.fixtures.import')
  }
}

const requestSchema = z.union([fixtureCommitSchema, undoSchema])

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Import fixtures',
  methods: {
    GET: {
      summary: "The caller's last fixture import of a team that can still be undone",
      description:
        "Returns the caller's own last import of the team (`groupId`) whose undo token is still valid, with its counts, or `lastImport: null`. A team outside the caller's coordinator or club administrator scope answers 403 `scope_denied`; another club's or an unknown group 404 `fixture_group_not_found`.",
      query: lastImportQuerySchema,
      responses: [{ status: 200, description: 'The last undoable import, or null', schema: lastImportSchema }],
      errors: [
        {
          status: 403,
          description: 'Missing feature, or `scope_denied` (a team of another section)',
          schema: errorSchema,
        },
        { status: 404, description: '`fixture_group_not_found`', schema: errorSchema },
        { status: 422, description: '`activity_type_requires_team` (a class group)', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Write the kept rows of a fixture preview',
      description:
        'Sends back the readable `fixtures` of the preview, the `rowNo`s the coordinator keeps (`new`, `adopted`, `updated` and `moved` rows only), the form choices and `previewHash` (SHA-256 of the `rowNo:stamp` lines of the kept rows). Missing opponents of new rows are created first. Under the schedule lock the rows are classified again; a new row becomes a one-off `match` with one session, an adopted row stamps its fixture key, and updated and moved rows move their session (the families get the usual "moved" notice). New matches send no notification. The answer carries `undoToken`; sending `{ undoToken }` alone undoes the caller\'s own import: the created matches are deleted, adopted matches lose their key, and updated and moved sessions go back to their time, place and venue (the families get the "moved" notice again); opponents created by the import stay. The undo answers 409 `fixture_undo_blocked` with `blockers` (`attendance`, `score`, `completed` or `not_planned`, each with `activityId` and `occurrenceId`) when a created match was used or a touched session is no longer planned, and changes nothing.',
      requestBody: { contentType: 'application/json', schema: requestSchema },
      responses: [
        {
          status: 200,
          description: 'What was written, or `{ ok: true }` for an undo',
          schema: z.union([responseSchema, z.object({ ok: z.literal(true) })]),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        {
          status: 403,
          description: 'Missing feature, or `scope_denied` (a team of another section)',
          schema: errorSchema,
        },
        { status: 404, description: '`fixture_group_not_found`, or an unknown home place', schema: errorSchema },
        {
          status: 409,
          description:
            '`fixture_preview_stale` (the rows changed since the preview, or a concurrent import), `fixture_conflict` with `conflicts`: every kept row that collides, `{ rowNo, kind: place | coach, sessions, blocks }` or `{ rowNo, kind: closed, opening }`; nothing is written. For an undo: `fixture_undo_blocked` with `blockers`, or a place or coach conflict of a session moved back',
          schema: errorSchema,
        },
        {
          status: 422,
          description:
            "`fixture_team_unknown` (`ourTeam` missing or named by no row), `activity_type_requires_team`, `activity_group_inactive`, `place_not_bookable`; for an undo `activities_reference_invalid` (`field: undoToken`: not the caller's own undoable import)",
          schema: errorSchema,
        },
        {
          status: 500,
          description: 'The occupancy provider failed: the import is refused (fails closed)',
          schema: errorSchema,
        },
      ],
    },
  },
}
