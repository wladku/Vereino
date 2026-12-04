// `POST /api/open_events/public/{clubSlug}/events/{eventSlug}/entries` → `open_events.entries.submit` (open tournaments
// spec P-OE2, BR-OE1…BR-OE3, REQ-OE03…REQ-OE05; #1112): a sessionless entry of a team or a child. The honeypot
// `website` is refused (422 `entry_refused`) before anything is read; field errors answer 422 with `fieldErrors`.
// Limits: 10 per 10 minutes per client IP in `metadata`, then 5 an hour per address, failing closed (503 when the
// limiter cannot count). Answers 202 `{ status: 'pending_confirmation' }` for every accepted input, a repeated entry too
// (BR-OE3), so the form never tells whether an address or a team is known.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { emailSubjectLimit, enforceSessionlessLimits } from '@/modules/foundation'
import { entrySubmitSchema } from '../../../../../../data/validators'
import { openEventsErrors } from '../../../../../errors'
import {
  NO_STORE,
  acceptedSchema,
  errorSchema,
  fieldErrorResponse,
  publicRoute,
  routeParam,
  sessionlessContext,
  type RouteContext,
} from '../../../../../shared'

export const metadata = {
  POST: { requireAuth: false, rateLimit: { points: 10, duration: 600, keyPrefix: 'open_events_public_entry' } },
}

/** 5 entries an hour per address, whatever the IP (D-041 pattern). */
const EMAIL_WINDOW = { points: 5, duration: 3600 }

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('open_events.public.submit', async () => {
    const body: unknown = await request.json().catch(() => null)
    const honeypot = (body as { website?: unknown } | null)?.website
    if (typeof honeypot === 'string' && honeypot.trim().length > 0) {
      const error = await openEventsErrors.create('entry_refused')
      return Response.json(error.body, { status: error.status })
    }
    const parsed = entrySubmitSchema.safeParse(body)
    if (!parsed.success) return fieldErrorResponse(parsed.error.issues)
    const limited = await enforceSessionlessLimits(
      request,
      [emailSubjectLimit('open_events_entry_email', parsed.data.email, EMAIL_WINDOW)],
      { failClosed: true },
    )
    if (limited) return limited
    const ctx = await sessionlessContext(request)
    await ctx.container.resolve<CommandBus>('commandBus').execute('open_events.entries.submit', {
      input: {
        clubSlug: await routeParam(context, 'clubSlug'),
        eventSlug: await routeParam(context, 'eventSlug'),
        entry: body,
      },
      ctx,
    })
    return Response.json({ status: 'pending_confirmation' }, { status: 202, headers: NO_STORE })
  })
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Sign up for an open event',
  methods: {
    POST: {
      summary: 'Send an entry of a team or a child',
      description:
        'Sessionless (REQ-OE03, REQ-OE04). `website` is a honeypot (leave it empty). Stores the entry unconfirmed and e-mails a confirmation link valid for 1 hour; nothing reaches the organiser before the confirmation. A repeated entry answers the same and sends a new link. Rate-limited per client IP and per e-mail address (failing closed).',
      requestBody: { contentType: 'application/json', schema: entrySubmitSchema },
      responses: [{ status: 202, description: 'The confirmation e-mail is on its way', schema: acceptedSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 404, description: '`signup_closed`', schema: errorSchema },
        {
          status: 422,
          description:
            '`entry_field_invalid` (with `fieldErrors`), `entry_refused` (honeypot), `category_invalid`, `entry_kind_mismatch`, `birth_year_out_of_range`, `fee_tier_invalid`, `partner_club_invalid`, `event_entry_cap`',
          schema: errorSchema,
        },
        { status: 429, description: 'Too many requests (per IP or per e-mail)', schema: errorSchema },
        { status: 503, description: 'The per-e-mail limiter is unavailable', schema: errorSchema },
      ],
    },
  },
}
