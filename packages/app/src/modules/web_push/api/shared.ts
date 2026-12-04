// Shared pieces of the `web_push` routes (web push spec *API, Command, and Error Contracts*; #1123): the session
// user's context (tenant and organization from the session, the owner is `auth.sub`), the command runner and the
// OpenAPI error rows. Every route acts only on the caller's own rows.
import { z } from 'zod'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { commandContextForRequest, trustedScopeOf } from '@/modules/foundation'
import type { WebPushScope } from '../services/directory'

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

export type OwnContext = { ctx: CommandRuntimeContext; scope: WebPushScope; userId: string }

export async function ownContext(request: Request): Promise<OwnContext | null> {
  const ctx = await commandContextForRequest(request)
  const scope = ctx ? trustedScopeOf(ctx) : null
  const userId = ctx?.auth?.sub
  if (!ctx || !scope || !userId) return null
  return { ctx, scope, userId }
}

export const UNAUTHORIZED = () => Response.json({ error: 'Unauthorized' }, { status: 401 })

export const NO_STORE = { 'Cache-Control': 'no-store' }

export async function runCommand<T>(own: OwnContext, commandId: string, input: unknown): Promise<T> {
  const { result } = await own.ctx.container
    .resolve<CommandBus>('commandBus')
    .execute<unknown, T>(commandId, { input, ctx: own.ctx })
  return result
}

/** The route parameters the API dispatcher passes. */
export type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> }

export async function routeParam(context: RouteContext, name: string): Promise<string> {
  const value = (await context.params)[name]
  return typeof value === 'string' ? value : ''
}

export const UNAUTHORIZED_ERROR = { status: 401, description: 'Unauthorized', schema: errorSchema }
