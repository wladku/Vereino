// Shared pieces of the `pilot_register` operator routes (pilot register spec *API, Command, and Error Contracts*,
// *Security*; #993): the operator context (the operator scope from the environment, 503 without it; 403 for a session
// of any other tenant, a platform superadmin included), the command route body and the response schemas.
import { z } from 'zod'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import { LAPSE_STAGES } from '../lib/lapse'
import type { OperatorScope } from '../lib/operator-scope'
import { PILOT_STATUSES } from '../lib/status'
import { operatorScopeOf, readPilot } from '../services/register'
import { pilotRegisterErrors } from './errors'

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

/** The route parameters the API dispatcher passes. */
export type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The `[id]` of the path when it is a UUID, else null (answers 404 like an unknown row). */
export async function pilotIdOf(context: RouteContext): Promise<string | null> {
  const value = (await context.params).id
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null
}

export type OperatorContext = { ctx: CommandRuntimeContext; scope: OperatorScope }

/** The operator's context, or the error response (401, 403 `operator_only`, 503 `configuration_missing`). */
export async function operatorContext(request: Request): Promise<OperatorContext | Response> {
  const ctx = await commandContextForRequest(request)
  if (!ctx?.auth?.sub) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const scope = await operatorScopeOf(ctx.container)
    if (!scope) return await pilotRegisterErrors.throw('configuration_missing')
    if (ctx.auth.tenantId !== scope.tenantId) return await pilotRegisterErrors.throw('operator_only')
    return { ctx, scope }
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.operator')
  }
}

export const NO_STORE = { 'Cache-Control': 'no-store' }

/** Runs an operator command on the row `[id]` with the JSON body and answers the row as the detail route does. */
export async function runPilotCommand(
  request: Request,
  context: RouteContext,
  commandId: string,
  label: string,
): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const id = await pilotIdOf(context)
    if (!id) return await pilotRegisterErrors.throw('pilot_not_found')
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    await operator.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute(commandId, { input: { ...body, id }, ctx: operator.ctx })
    const detail = await readPilot(operator.ctx.container, operator.scope, id)
    return Response.json(detail, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, label)
  }
}

const date = z.string().nullable()

export const pilotViewSchema = z.object({
  id: z.uuid(),
  clubOrganizationId: z.uuid(),
  clubName: z.string(),
  clubSlug: z.string().nullable(),
  clubTimeZone: z.string(),
  clubLocale: z.string(),
  counted: z.boolean(),
  status: z.enum(PILOT_STATUSES),
  startDate: date,
  lengthMonths: z.number().int(),
  endDate: date,
  daysLeft: z.number().int().nullable().describe("Days from the club's today to the end; negative after it"),
  firstPaidMonth: date,
  firstPaidMonthOverridden: z.boolean(),
  priceGuaranteedUntil: date,
  agreedTierLabel: z.string().nullable(),
  decidedAt: date,
  clubDeletedAt: date,
  latestCount: z.number().int().nullable(),
  latestTier: z.string().nullable(),
  lapseStage: z
    .enum(LAPSE_STAGES)
    .nullable()
    .describe('Phase 4: the lapse after an end without a decision (set only while the operator switch is on)'),
  lapseStartedOn: date.describe('The grace start (club time zone)'),
  readOnlyFrom: date,
  deletionDate: date.describe('Due for deletion from this day; nothing is deleted automatically'),
  stagingPilot: z
    .boolean()
    .describe(
      'Operator usage statistics (#1400): a not counted row marked as a staging pilot on a non-production instance',
    ),
  stagingPilotSince: date.describe('The marking day (club time zone)'),
  createdAt: z.string(),
  updatedAt: z.string().describe('The optimistic-lock token every write sends back'),
})

export const snapshotSchema = z.object({
  month: z.string().describe('The first day of the counted month'),
  activePlayers: z.number().int(),
  tierLabel: z.string().nullable().describe('The tier the thresholds gave when the snapshot was taken'),
  takenAt: z.string(),
})

export const pilotDetailSchema = pilotViewSchema.extend({
  note: z.string().nullable(),
  snapshots: z.array(snapshotSchema).describe('The monthly counts, newest month first (phase 2)'),
  stagingPilotAllowed: z
    .boolean()
    .describe('#1400: the row may be marked as a staging pilot (not counted, on a non-production instance)'),
})

export const operatorErrors = [
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  {
    status: 403,
    description: 'Missing the feature, or a session outside the operator tenant (`operator_only`)',
    schema: errorSchema,
  },
  { status: 503, description: 'The operator scope is not configured (`configuration_missing`)', schema: errorSchema },
]

export const writeErrors = [
  ...operatorErrors,
  {
    status: 400,
    description: 'Invalid input (`invalid_first_paid_month`, `length_too_long`, `start_date_required`)',
    schema: errorSchema,
  },
  { status: 404, description: 'Unknown row (`pilot_not_found`)', schema: errorSchema },
  {
    status: 409,
    description:
      'Stale `updatedAt` (`version_conflict`), a refused transition (`pilot_invalid_transition`) or a refused staging pilot mark (`staging_pilot_not_allowed`)',
    schema: errorSchema,
  },
]
