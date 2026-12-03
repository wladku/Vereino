// `POST /api/open_events/public/{clubSlug}/entries/resend-confirmation` → `open_events.entries.resend_confirmation` (open tournaments spec
// P-OE2 "Send again", REQ-OE05; #1112): a new confirmation link for each of the address's unconfirmed entries in that club (the old links stop working). Uniform 202 whether or not the address is known;
// per address and club 3 an hour (`linkRequestEmailLimit`): a spent limit sends nothing and still answers 202.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { linkRequestEmailLimit, sessionlessSubjectAllowed } from '@/modules/foundation'
import { entryEmailSchema } from '../../../../../data/validators'
import {
  errorSchema,
  publicRoute,
  routeParam,
  sessionlessContext,
  uniformAcceptedSchema,
  type RouteContext,
} from '../../../../shared'

export const metadata = {
  POST: {
    requireAuth: false,
    rateLimit: { points: 10, duration: 600, keyPrefix: 'open_events_public_resend_confirmation' },
  },
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('open_events.public.resend_confirmation', async () => {
    const body: unknown = await request.json().catch(() => null)
    const parsed = entryEmailSchema.safeParse(body)
    if (!parsed.success) return Response.json({ error: 'Validation failed' }, { status: 400 })
    const clubSlug = await routeParam(context, 'clubSlug')
    if (
      !(await sessionlessSubjectAllowed(
        request,
        linkRequestEmailLimit('open_events_resend_confirmation_email', clubSlug, parsed.data.email),
      ))
    ) {
      return Response.json({ status: 'accepted' }, { status: 202 })
    }
    const ctx = await sessionlessContext(request)
    await ctx.container.resolve<CommandBus>('commandBus').execute('open_events.entries.resend_confirmation', {
      input: { ...parsed.data, clubSlug },
      ctx,
    })
    return Response.json({ status: 'accepted' }, { status: 202 })
  })
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'New entry link',
  methods: {
    POST: {
      summary: 'E-mail new confirmation links to an address',
      description: 'Sessionless. Always 202: the answer never tells whether the address is known.',
      requestBody: { contentType: 'application/json', schema: entryEmailSchema },
      responses: [{ status: 202, description: 'Accepted', schema: uniformAcceptedSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
