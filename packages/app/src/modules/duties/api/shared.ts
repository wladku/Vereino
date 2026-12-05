// Shared pieces of the `duties` routes (volunteer duty spec *API, Command, and Error Contracts*; #1126): the caller's
// context, the command route body, the per-user write limit and the OpenAPI pieces. Order of checks in every route:
// the switch (404 `duties_disabled`, except `status`), the feature (403, route metadata), scope and eligibility (404),
// a minor on member writes (403), state (409).
import { z } from 'zod'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  commandContextForRequest,
  enforceSessionlessLimits,
  errorResponse,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import type { Scope } from '@vereino/core'
import type { DutiesCommandResult } from '../commands/shared'
import { dutiesWriteLimit, retryAfterFromHeader } from '../lib/write-limits'
import type { DutiesScope } from '../services/directory'
import { assertDutiesOn, type DutiesOn } from '../services/session'
import { dutiesErrors } from './errors'

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

/** The route parameters the API dispatcher passes. */
export type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> }

export async function routeParam(context: RouteContext, name: string): Promise<string> {
  const value = (await context.params)[name]
  return typeof value === 'string' ? value : ''
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID.test(value)
}

export type CallerContext = {
  ctx: CommandRuntimeContext & { auth: { sub: string } }
  scope: DutiesScope
  grants: Scope
  /** The person the caller is (`self` grant); null for an account linked to no person. */
  personId: string | null
}

/** The signed-in caller's trusted scope and grants, or null (401). */
export async function callerContext(request: Request): Promise<CallerContext | null> {
  const ctx = await commandContextForRequest(request)
  const scope = ctx ? trustedScopeOf(ctx) : null
  const sub = ctx?.auth?.sub
  if (!ctx || !sub || !scope) return null
  const grants = await scopeContract.resolve(ctx)
  return {
    ctx: ctx as CallerContext['ctx'],
    scope,
    grants,
    personId: grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null,
  }
}

/** The switch of every route but `status` (404 `duties_disabled`). */
export function dutiesOn(caller: CallerContext): Promise<DutiesOn> {
  return assertDutiesOn(caller.ctx.container, caller.scope)
}

export const UNAUTHORIZED = () => Response.json({ error: 'Unauthorized' }, { status: 401 })

export const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Counts one duties write of the signed-in user: null while within the limit, else 429 `duties_rate_limited` with
 * `Retry-After`. Fails open like the platform limiter; integration runs count only with `x-om-test-rate-limit: on`.
 */
export async function limitDutiesWrite(
  request: Request,
  auth: { sub?: string | null; tenantId?: string | null } | null | undefined,
): Promise<Response | null> {
  if (!auth?.sub || !auth.tenantId) return null
  const limited = await enforceSessionlessLimits(request, [
    dutiesWriteLimit({ tenantId: auth.tenantId, userId: auth.sub }),
  ])
  if (!limited || limited.status !== 429) return limited
  const retryAfterSeconds = retryAfterFromHeader(limited.headers.get('Retry-After'))
  const error = await dutiesErrors.create('duties_rate_limited', { retryAfterSeconds })
  return Response.json(error.body, { status: error.status, headers: limited.headers })
}

export const commandResultSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  status: z.string(),
  updatedAt: z.string(),
})

/**
 * Runs a `duties` command with the body (and the route's `{id}`) as its input. The switch is checked first, so while
 * duties are off every write answers 404 `duties_disabled` before anything else.
 */
export async function runCommand(
  request: Request,
  commandId: string,
  label: string,
  id: string | null,
  notFound:
    'duties_slot_not_found' | 'duties_signup_not_found' | 'duties_template_not_found' | 'duties_session_not_found',
  status = 200,
  respond: (result: DutiesCommandResult) => Record<string, unknown> = (result) => ({
    ok: true,
    id: result.id,
    status: result.status,
    updatedAt: result.updatedAt,
  }),
): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return UNAUTHORIZED()
    await assertDutiesOn(ctx.container, scope)
    const limited = await limitDutiesWrite(request, ctx.auth)
    if (limited) return limited
    if (id !== null && !isUuid(id)) return await dutiesErrors.throw(notFound)
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), ...(id !== null ? { id } : {}) }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, DutiesCommandResult>(commandId, { input, ctx })
    return Response.json(respond(result), { status })
  } catch (error: unknown) {
    return errorResponse(error, label)
  }
}

export const RATE_LIMITED_ERROR = {
  status: 429,
  description: '`duties_rate_limited` (with `Retry-After`)',
  schema: z.object({ error: z.string(), code: z.literal('duties_rate_limited'), retryAfterSeconds: z.number() }),
}

export const COMMON_ERRORS = [
  { status: 400, description: 'Invalid input, `duties_window_invalid`, `lock_token_required`', schema: errorSchema },
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 403, description: 'Without the feature, `duties_minor_read_only`', schema: errorSchema },
  {
    status: 404,
    description:
      '`duties_disabled`, `duties_session_not_found`, `duties_slot_not_found`, `duties_signup_not_found` (also for an id of another club)',
    schema: errorSchema,
  },
  {
    status: 409,
    description:
      '`duties_slot_closed`, `duties_slot_full`, `duties_capacity_below_taken`, `duties_already_signed_up`, `duties_overlap`, `duties_after_cutoff`, `duties_invalid_transition`, `duties_audience_excludes_volunteer`, `optimistic_lock_conflict`',
    schema: errorSchema,
  },
  RATE_LIMITED_ERROR,
]

/** The OpenAPI document of a command route. */
export function commandDoc(
  summary: string,
  description: string,
  body: z.ZodType,
  status = 200,
  method: 'POST' | 'PUT' = 'POST',
): OpenApiRouteDoc {
  return {
    tag: 'Duties',
    summary,
    methods: {
      [method]: {
        summary: description,
        requestBody: { contentType: 'application/json', schema: body },
        responses: [{ status, description: 'Done', schema: commandResultSchema }],
        errors: COMMON_ERRORS,
      },
    },
  }
}

export const versionedBody = z.object({ updatedAt: z.string() })
