// Shared pieces of the `open_events` routes (#1111): the error schema, the signed-in caller's trusted scope and grants,
// and the no-store answers of the public route.
import { z } from 'zod'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { Scope } from '@vereino/core'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

export function noStore(response: Response): Response {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

/** The route parameters the API dispatcher passes. */
export type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> }

export async function routeParam(context: RouteContext, name: string): Promise<string> {
  const value = (await context.params)[name]
  return typeof value === 'string' ? value : ''
}

/** Runs a public route body; every answer carries `no-store`. */
export async function publicRoute(label: string, run: () => Promise<Response>): Promise<Response> {
  try {
    return noStore(await run())
  } catch (error: unknown) {
    return noStore(errorResponse(error, label))
  }
}

/** The trusted scope and grants of a signed-in caller, or a 401 answer. */
export type MemberContext =
  | {
      ok: true
      ctx: CommandRuntimeContext & { auth: { sub: string } }
      scope: { tenantId: string; organizationId: string }
      grants: Scope
    }
  | { ok: false; error: Response }

export async function memberContext(request: Request): Promise<MemberContext> {
  const ctx = await commandContextForRequest(request)
  const scope = ctx ? trustedScopeOf(ctx) : null
  const sub = ctx?.auth?.sub
  if (!ctx || !sub || !scope) return { ok: false, error: Response.json({ error: 'Unauthorized' }, { status: 401 }) }
  const grants = await scopeContract.resolve(ctx)
  return { ok: true, ctx: ctx as CommandRuntimeContext & { auth: { sub: string } }, scope, grants }
}

export const categorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(['team', 'individual']),
  birthYearFrom: z.number().int(),
  birthYearTo: z.number().int(),
  places: z.number().int().nullable().describe('Null: no limit'),
  feeStandard: z.number().int().describe('Minor units of `currency`'),
  feeMember: z.number().int().nullable().describe('Individual categories only'),
  feePartner: z.number().int().nullable(),
  currency: z.string(),
})
