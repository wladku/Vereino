// Shared pieces of the `lifts` routes (parent lifts spec *API, Command, and Error Contracts*; #922): the member
// context, the command route body, the per-user write limit (#942), the phone reveal's audit entries and the schemas.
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
import type { LiftsCommandResult } from '../commands/shared'
import { liftsWriteLimit, retryAfterFromHeader } from '../lib/write-limits'
import { logPhoneReveals as logReveals } from '../services/phone-reveals'
import type { LiftsScope } from '../services/directory'
import { liftsErrors } from './errors'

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

export type MemberContext = {
  ctx: CommandRuntimeContext & { auth: { sub: string } }
  scope: LiftsScope
  grants: Scope
  /** The person the caller is (`self` grant); null for an account linked to no person. */
  personId: string | null
  /** The caller’s wards (`guardian` grant). */
  wards: string[]
}

/** The signed-in member's trusted scope and grants, or null (401). */
export async function memberContext(request: Request): Promise<MemberContext | null> {
  const ctx = await commandContextForRequest(request)
  const scope = ctx ? trustedScopeOf(ctx) : null
  const sub = ctx?.auth?.sub
  if (!ctx || !sub || !scope) return null
  const grants = await scopeContract.resolve(ctx)
  return {
    ctx: ctx as MemberContext['ctx'],
    scope,
    grants,
    personId: grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null,
    wards: grants.filter((grant) => grant.kind === 'guardian').flatMap((grant) => grant.ids ?? []),
  }
}

export const UNAUTHORIZED = () => Response.json({ error: 'Unauthorized' }, { status: 401 })

/**
 * Counts one lifts write of the signed-in user (spec *Abuse and failure modes*, #942): null while the user is within
 * the limit, else 429 `lifts_rate_limited` with `Retry-After` and `retryAfterSeconds`. Fails open like the platform
 * limiter; integration runs count only with `x-om-test-rate-limit: on`.
 */
export async function limitLiftsWrite(
  request: Request,
  auth: { sub?: string | null; tenantId?: string | null } | null | undefined,
): Promise<Response | null> {
  if (!auth?.sub || !auth.tenantId) return null
  const limited = await enforceSessionlessLimits(request, [
    liftsWriteLimit({ tenantId: auth.tenantId, userId: auth.sub }),
  ])
  if (!limited || limited.status !== 429) return limited
  const retryAfterSeconds = retryAfterFromHeader(limited.headers.get('Retry-After'))
  const error = await liftsErrors.create('lifts_rate_limited', { retryAfterSeconds })
  return Response.json(error.body, { status: error.status, headers: limited.headers })
}

/** REQ-LF06: logs the caller's first sight of each counterpart's phone. */
export function logPhoneReveals(member: MemberContext, requestIds: readonly string[]): Promise<void> {
  return logReveals(member.ctx, member.scope, member.ctx.auth.sub, requestIds)
}

export const commandResultSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  ids: z.array(z.uuid()).optional(),
  status: z.string(),
  updatedAt: z.string(),
})

/** Runs a `lifts` command for a member with the body (and the route's `{id}`) as its input. */
export async function runCommand(
  request: Request,
  commandId: string,
  label: string,
  id: string | null,
  status = 200,
): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return UNAUTHORIZED()
    const limited = await limitLiftsWrite(request, ctx.auth)
    if (limited) return limited
    if (id !== null && !isUuid(id)) return await liftsErrors.throw('lifts_request_not_found')
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), ...(id !== null ? { id } : {}) }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, LiftsCommandResult>(commandId, { input, ctx })
    return Response.json(
      {
        ok: true,
        id: result.id,
        ...(result.ids ? { ids: result.ids } : {}),
        status: result.status,
        updatedAt: result.updatedAt,
      },
      { status },
    )
  } catch (error: unknown) {
    return errorResponse(error, label)
  }
}

/** 429 of the per-user write limit (#942). */
export const RATE_LIMITED_ERROR = {
  status: 429,
  description: '`lifts_rate_limited` (with `Retry-After`)',
  schema: z.object({ error: z.string(), code: z.literal('lifts_rate_limited'), retryAfterSeconds: z.number() }),
}

const COMMON_ERRORS = [
  { status: 400, description: 'Invalid input, `lock_token_required`', schema: errorSchema },
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 403, description: '`lifts_consent_required`, `lifts_minor_read_only`', schema: errorSchema },
  {
    status: 404,
    description: '`lifts_disabled`, `lifts_session_not_found`, `lifts_request_not_found`, `lifts_offer_not_found`',
    schema: errorSchema,
  },
  {
    status: 409,
    description:
      '`lifts_session_closed`, `lifts_notice_required`, `lifts_invalid_transition`, `lifts_seats_full`, `lifts_passenger_taken`, `optimistic_lock_conflict`',
    schema: errorSchema,
  },
  RATE_LIMITED_ERROR,
]

/** The OpenAPI document of a command route. */
export function commandDoc(summary: string, description: string, body: z.ZodType, status = 200): OpenApiRouteDoc {
  return {
    tag: 'Lifts',
    summary,
    methods: {
      POST: {
        summary: description,
        requestBody: { contentType: 'application/json', schema: body },
        responses: [{ status, description: 'Done', schema: commandResultSchema }],
        errors: COMMON_ERRORS,
      },
    },
  }
}

export const versionedBody = z.object({ updatedAt: z.string() })

export { COMMON_ERRORS }
