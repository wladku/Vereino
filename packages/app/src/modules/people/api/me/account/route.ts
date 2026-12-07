// `GET` and `DELETE /api/people/me/account` (Google Play spec *API* rows, DD-GP06, REQ-GP06, J-GP03; E40-S03 #1192):
// "Delete account" — what the page offers (the blockers, whether the person is a minor, the erasure tick, a social
// link) and the deletion of the member's own login in this club through `people.accounts.self_delete`. The tenant,
// the organization, the user and the person come only from the session; the body carries nothing but the typed
// phrase and the tick. A deletion clears the session cookies in the same response. 429 with `Retry-After` after 3
// attempts in an hour.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { clearSessionCookies, commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { peopleErrors } from '../../errors'
import type { SelfDeleteAccountCommandResult } from '../../../commands/accounts'
import { selfDeleteAccountSchema } from '../../../data/validators'
import { accountDeletionState } from '../../../services/account-deletion'
import { limitAccountDeletion } from '../../../services/account-limits'
import { clubToday } from '../../../services/club-clock'
import { memberPerson } from '../../../services/departure-requests-read'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['people.self'] },
  DELETE: { requireAuth: true, requireFeatures: ['people.self'] },
}

async function memberSession(request: Request) {
  const ctx = await commandContextForRequest(request)
  const scope = ctx ? trustedScopeOf(ctx) : null
  if (!ctx?.auth || !scope) return null
  const person = await memberPerson(ctx.container, scope, ctx.auth.sub)
  return { ctx, scope, userId: ctx.auth.sub, person }
}

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await memberSession(request)
    if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (!session.person) return await peopleErrors.throw('person_not_linked')
    const today = await clubToday(session.ctx.container, session.scope)
    const state = await accountDeletionState(
      session.ctx.container,
      session.scope,
      session.person,
      session.userId,
      today,
    )
    return Response.json(state, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'people.me.account.read')
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const session = await memberSession(request)
    if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (!session.person) return await peopleErrors.throw('person_not_linked')
    const limited = await limitAccountDeletion(session.ctx.container, request, {
      tenantId: session.scope.tenantId,
      callerPersonId: session.person.id,
    })
    if (limited) return limited
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = session.ctx.container.resolve<CommandBus>('commandBus')
    await commandBus.execute<unknown, SelfDeleteAccountCommandResult>('people.accounts.self_delete', {
      input: body,
      ctx: session.ctx,
    })
    const response = NextResponse.json({ deleted: true }, { headers: { 'cache-control': 'private, no-store' } })
    clearSessionCookies(response)
    return response
  } catch (error: unknown) {
    return errorResponse(error, 'people.accounts.self_delete')
  }
}

const blockerSchema = z.enum(['last_club_admin', 'cash_held'])

export const openApi: OpenApiRouteDoc = {
  tag: 'People',
  summary: "The member's own account in this club",
  methods: {
    GET: {
      summary: 'What deleting my account would do',
      description:
        "Whether the signed-in member may delete their own login in this club now, the blockers (the club's last active administrator, cash of a cash handover still held), whether the member is a minor (who may delete without the erasure request) and whether the login has a Google or Facebook link.",
      responses: [
        {
          status: 200,
          description: 'Deletion state',
          schema: z.object({
            canDelete: z.boolean(),
            blockers: z.array(blockerSchema),
            isMinor: z.boolean(),
            canRequestErasure: z.boolean(),
            hasSocialLinks: z.boolean(),
          }),
        },
      ],
      errors: [{ status: 404, description: 'person_not_linked', schema: errorSchema }],
    },
    DELETE: {
      summary: 'Delete my account',
      description:
        "Deletes the signed-in member's own login in this club: sessions and API tokens end, the Google/Facebook links and the push subscriptions are deleted, the session cookies are cleared. The person record, guardianships, roles in history, attendance and payments stay with the club. With `requestErasure` an adult also files a departure request with erasure, which the club decides. The administrators are told. Not undoable; at most 3 attempts in an hour.",
      requestBody: { contentType: 'application/json', schema: selfDeleteAccountSchema },
      responses: [{ status: 200, description: 'Account deleted', schema: z.object({ deleted: z.literal(true) }) }],
      errors: [
        {
          status: 400,
          description: 'account_delete_confirm (the typed phrase is not "USUŃ" or "DELETE")',
          schema: errorSchema,
        },
        { status: 404, description: 'person_not_linked', schema: errorSchema },
        {
          status: 409,
          description: 'account_delete_blocked, with `blockers`',
          schema: z.object({
            error: z.string(),
            code: z.literal('account_delete_blocked'),
            blockers: z.array(blockerSchema),
          }),
        },
        { status: 422, description: 'last_club_admin', schema: errorSchema },
        {
          status: 429,
          description: 'Too many requests',
          schema: z.object({ error: z.string(), code: z.literal('rate_limited'), retryAfterSeconds: z.number() }),
        },
      ],
    },
  },
}
