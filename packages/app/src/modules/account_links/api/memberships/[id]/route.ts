// `DELETE /api/account_links/memberships/{id}` — unlink a club (guardian account spec J-GA06, BR-GA10, BR-GA4; phase 4,
// #1142). Signed in with `account_links.use`; the id must be a row of the caller's own account (any other id, a club B
// id included, answers 404 `membership_not_found` like an unknown one, D-034), sent with the `updatedAt` the caller saw
// in `GET me` (409 `conflict` when it changed, 400 `version_required` without it). The row is deleted, and the last
// remaining one with it; each club account keeps its records and its current password.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { versionOf } from '../../../lib/rules'
import { unlinkMembership } from '../../../services/merges'
import { accountLinksErrors } from '../../errors'
import { assertEnabled, errorSchema, jsonBody, noStore } from '../../shared'

export const metadata = {
  DELETE: { requireAuth: true, requireFeatures: ['account_links.use'] },
}

type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const bodySchema = z.object({ updatedAt: z.string().describe('The row’s `updatedAt` from `GET me`') })

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  try {
    await assertEnabled()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const id = (await context.params).id
    if (typeof id !== 'string' || !UUID.test(id)) return await accountLinksErrors.throw('membership_not_found')
    const version = versionOf((await jsonBody(request)).updatedAt)
    if (!version) return await accountLinksErrors.throw('version_required')
    await unlinkMembership(ctx.container, scope, ctx.auth.sub, {
      membershipId: id,
      updatedAt: version.toISOString(),
    })
    return noStore(new Response(null, { status: 204 }))
  } catch (error: unknown) {
    return noStore(errorResponse(error, 'account_links.memberships.unlink'))
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Account links',
  summary: 'Unlink a club from the own account',
  methods: {
    DELETE: {
      summary: 'Unlink a club from the own account',
      description:
        'Removes one club of the signed-in user’s own account, and the last remaining one with it. Each club account keeps its records and its current password.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 204, description: 'Unlinked' }],
      errors: [
        { status: 400, description: '`version_required`', schema: errorSchema },
        { status: 401, description: 'Not signed in', schema: errorSchema },
        {
          status: 403,
          description: '`club_read_only` — a club of the unlink is read-only (its pilot lapsed)',
          schema: errorSchema,
        },
        { status: 404, description: '`membership_not_found` or `account_links_off`', schema: errorSchema },
        { status: 409, description: '`conflict` — the row changed since it was read', schema: errorSchema },
      ],
    },
  },
}
