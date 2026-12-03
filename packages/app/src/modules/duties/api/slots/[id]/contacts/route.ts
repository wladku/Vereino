// `GET /api/duties/slots/{id}/contacts` (volunteer duty spec REQ-VD06, VD-D04, "Pokaż telefony"; #1126): the full names
// and phones of a slot's volunteers for a coordinator of its section or the club administrator. The reveal is written to
// the action log (`duties.audit.contacts_revealed`, ids only) before the consent-gated `sharedContacts` is read; a
// volunteer who does not share contact data with the club's staff shows `shared: false` and no phone.
import { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { dutiesErrors } from '../../../errors'
import { readSlotContacts } from '../../../../services/views'
import {
  NO_STORE,
  UNAUTHORIZED,
  callerContext,
  dutiesOn,
  errorSchema,
  isUuid,
  routeParam,
  type RouteContext,
} from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['duties.coordinate'] },
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    const caller = await callerContext(request)
    if (!caller) return UNAUTHORIZED()
    await dutiesOn(caller)
    const id = await routeParam(context, 'id')
    if (!isUuid(id)) return await dutiesErrors.throw('duties_slot_not_found')
    const em = caller.ctx.container.resolve<EntityManager>('em').fork()
    const result = await readSlotContacts(caller.ctx, em, caller.scope, id, caller.grants)
    return Response.json(result, { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'duties.slots.contacts')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Duties',
  summary: 'Duty volunteer contacts',
  methods: {
    GET: {
      summary: "The phones of a slot's volunteers who share contact data with staff (coordinator; logged).",
      responses: [
        {
          status: 200,
          description: 'The contacts',
          schema: z.object({
            items: z.array(
              z.object({
                personId: z.uuid(),
                fullName: z.string(),
                phone: z.string().nullable(),
                shared: z.boolean(),
              }),
            ),
          }),
        },
      ],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Without `duties.coordinate`', schema: errorSchema },
        { status: 404, description: '`duties_disabled`, `duties_slot_not_found`', schema: errorSchema },
      ],
    },
  },
}
