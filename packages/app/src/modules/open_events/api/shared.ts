// Shared pieces of the `open_events` routes (#1111, #1112): the error schema, the signed-in caller's trusted scope and
// grants, the sessionless command context, the field errors of the public form and the no-store answers.
import { z } from 'zod'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { Scope } from '@vereino/core'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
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

export const NO_STORE = { 'Cache-Control': 'no-store' } as const

/** The context of a sessionless command: no session; the slug or the token names the club inside the command. */
export async function sessionlessContext(request: Request): Promise<CommandRuntimeContext> {
  const container = await createRequestContainer()
  return {
    container,
    auth: null,
    organizationScope: null,
    selectedOrganizationId: null,
    organizationIds: null,
    request,
  }
}

/** 422 with the issues as field errors (`{ field: message }`), the way the form shows them at their field. */
export function fieldErrorResponse(issues: readonly z.core.$ZodIssue[]): Response {
  const fieldErrors: Record<string, string> = {}
  for (const issue of issues) {
    const field = issue.path.map(String).join('.') || 'form'
    if (!(field in fieldErrors)) fieldErrors[field] = issue.message
  }
  return Response.json(
    { error: 'Validation failed', code: 'entry_field_invalid', fieldErrors },
    { status: 422, headers: NO_STORE },
  )
}

export const acceptedSchema = z.object({ status: z.literal('pending_confirmation') })

export const uniformAcceptedSchema = z.object({ status: z.literal('accepted') })

export const entryListItemSchema = z.object({
  id: z.uuid(),
  clubEventId: z.uuid(),
  eventName: z.string(),
  categoryId: z.uuid(),
  categoryName: z.string(),
  kind: z.enum(['team', 'individual']),
  state: z.enum(['new', 'waiting', 'accepted', 'rejected', 'withdrawn', 'cancelled']),
  tab: z.enum(['new', 'waiting', 'accepted', 'closed']).nullable(),
  source: z.enum(['form', 'organiser']),
  title: z.string().describe("A team's name, or the child's name"),
  subtitle: z.string().nullable().describe("The team's club, or the child's birth year"),
  feeTierClaim: z.enum(['standard', 'member', 'partner']),
  feeTier: z
    .enum(['standard', 'member', 'partner'])
    .nullable()
    .describe('The tier the organiser confirmed on accept (#1113)'),
  feeAmount: z.number().int().nullable().describe('Minor units fixed at acceptance'),
  currency: z.string(),
  feeState: z.enum(['none', 'due', 'paid', 'cancelled']),
  paidAfterClose: z.boolean().describe('A closed entry whose fee was paid (DD-OE09)'),
  confirmedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  waitingNumber: z.number().int().nullable(),
  updatedAt: z.string(),
})

export const entryCategorySummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(['team', 'individual']),
  places: z.number().int().nullable(),
  taken: z.number().int(),
  waiting: z.number().int(),
  new: z.number().int(),
})

export const decidedResponseSchema = z.object({
  ok: z.literal(true),
  id: z.uuid(),
  state: z.string(),
  updatedAt: z.string(),
  waitingNumber: z.number().int().nullable().optional(),
})
