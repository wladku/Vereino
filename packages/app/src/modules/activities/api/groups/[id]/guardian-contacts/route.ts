// `GET /api/activities/groups/{id}/guardian-contacts` (#1801; club spec API row, REQ-037, DD-39): the phone and e-mail
// of the consenting guardians (with an account) of the group's participants today, for a coach of that group only —
// the roster is where a coach looks for a parent's phone. A `GET` is not a command, so the read writes its own audit
// row (`activities_contact_access_log`: actor, role, group, person ids, purpose — never the values) and commits it
// before the contacts are read; the platform access log gets a mirror row per guardian.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { readGroupGuardianContacts } from '../../../../services/guardian-contacts'
import { errorSchema } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const personRefSchema = z.object({ personId: z.uuid(), firstName: z.string(), lastName: z.string() })

const contactsSchema = z.object({
  items: z.array(
    personRefSchema.extend({
      phone: z.string().nullable(),
      email: z.string().nullable(),
      wards: z.array(personRefSchema).describe('The group’s participants this guardian is responsible for'),
    }),
  ),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  totalPages: z.number(),
})

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const page = await readGroupGuardianContacts(ctx, scope, id)
    if (!page) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json(page, { headers: { 'cache-control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.group_guardian_contacts')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Guardian contacts of a group for its coach',
  methods: {
    GET: {
      summary: 'Read the consenting guardians’ phone and e-mail of a group (audited)',
      description:
        'The guardians of the group’s participants today who gave the consent to share their contact details with coaches and have an account, with the wards they are responsible for. Only a coach of the group reads it — not a coach assigned to one of its sessions, the coordinator or the administrator. Every read is recorded (actor, group, person ids — never the values) before the data is returned.',
      responses: [{ status: 200, description: 'The consenting guardians’ contacts', schema: contactsSchema }],
      errors: [
        { status: 403, description: 'scope_denied (not a coach of the group)', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
