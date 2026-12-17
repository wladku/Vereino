// Shared pieces of the `club_documents` routes (participation declarations spec *API, Command, and Error Contracts*;
// #1697): the caller's context, the command route body and the OpenAPI pieces. Order of checks: the feature (403, route
// metadata), the trusted scope (401), ids in the club and grants (404), the caller's role for a confirmation (403),
// state (409, 422).
import { z } from 'zod'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { Scope } from '@vereino/core'
import type { DocumentsCommandResult } from '../commands/shared'
import { forkEm, type DocumentsScope, type EntityManager } from '../services/directory'
import { clubDocumentsErrors } from './errors'

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

/** The route parameters the API dispatcher passes. */
export type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> }

export async function routeParam(context: RouteContext | undefined, name: string): Promise<string> {
  const value = context ? (await context.params)[name] : undefined
  return typeof value === 'string' ? value : ''
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID.test(value)
}

export type CallerContext = {
  ctx: CommandRuntimeContext
  scope: DocumentsScope
  grants: Scope
  em: EntityManager
}

/** The signed-in caller's trusted scope and grants, or null (401). */
export async function callerContext(request: Request): Promise<CallerContext | null> {
  const ctx = await commandContextForRequest(request)
  const scope = ctx ? trustedScopeOf(ctx) : null
  if (!ctx || !ctx.auth?.sub || !scope) return null
  const grants = await scopeContract.resolve(ctx)
  return { ctx, scope, grants, em: forkEm(ctx.container) }
}

export const UNAUTHORIZED = () => Response.json({ error: 'Unauthorized' }, { status: 401 })

export const NO_STORE = { 'Cache-Control': 'no-store' }

/** Runs a read with the caller's context; errors answer through the foundation error response. */
export async function readRoute(
  request: Request,
  label: string,
  read: (caller: CallerContext) => Promise<unknown>,
): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    return Response.json(await read(caller), { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, label)
  }
}

/** 400 with the issues of a query that does not parse. */
export function invalidQuery(issues: unknown): Response {
  return Response.json({ error: 'Invalid query', details: issues }, { status: 400 })
}

/** Runs a `club_documents` command with the body (and the route's `{id}`) as its input. */
export async function runCommand(
  request: Request,
  commandId: string,
  id: string | null,
  status = 200,
  respond: (result: DocumentsCommandResult) => Record<string, unknown> = (result) => ({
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
    if (id !== null && !isUuid(id)) return await clubDocumentsErrors.throw('club_documents_not_found')
    const body: unknown = await request.json().catch(() => ({}))
    const input = { ...(body && typeof body === 'object' ? body : {}), ...(id !== null ? { id } : {}) }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, DocumentsCommandResult>(commandId, { input, ctx })
    return Response.json(respond(result), { status })
  } catch (error: unknown) {
    return errorResponse(error, commandId)
  }
}

export const commandResultSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  status: z.string(),
  updatedAt: z.string(),
})

export const COMMON_WRITE_ERRORS = [
  { status: 400, description: 'Invalid input, `lock_token_required`', schema: errorSchema },
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 403, description: 'Without the feature', schema: errorSchema },
  { status: 404, description: '`club_documents_not_found` (also a document of another club)', schema: errorSchema },
  {
    status: 409,
    description: 'Stale `updatedAt` (`optimistic_lock_conflict`), `club_documents_wrong_status`',
    schema: errorSchema,
  },
]

export const COMMON_READ_ERRORS = [
  { status: 400, description: 'Invalid query', schema: errorSchema },
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 403, description: 'Without the feature', schema: errorSchema },
]

/** A route `{id}` that is no UUID reads as unknown (404), never as a 400 that tells it apart. */
export async function documentId(
  context: RouteContext | undefined,
  code:
    | 'club_documents_not_found'
    | 'club_documents_version_not_found'
    | 'club_documents_confirmation_not_found'
    | 'club_documents_scope_not_found' = 'club_documents_not_found',
): Promise<string> {
  const id = await routeParam(context, 'id')
  if (!isUuid(id)) return clubDocumentsErrors.throw(code)
  return id
}

export const PAGE_QUERY = {
  page: z.coerce.number().int().min(1).default(1),
}
