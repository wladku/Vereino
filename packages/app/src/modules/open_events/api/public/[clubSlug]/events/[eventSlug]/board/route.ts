// `GET /api/open_events/public/{clubSlug}/events/{eventSlug}/board` (open tournaments spec P-OE1, REQ-OE02, BR-OE4,
// BR-OE6, REQ-OE10; #1111): the sign-up block of a published club event — whether sign-up is open, closed or the event
// cancelled, the deadline and the categories with their birth years, fees and a `full` flag (never a count).
// Sessionless: the club comes from the one slug lookup of `clubCorePublicSite` (D-024/D-026), the event from
// `activities.clubEventFacts` by slug within that club. 404 `open_event_not_published` for an unknown club or event,
// a club that publishes no events, a non-public event, or an event without sign-up switched on (the block hides).
// Per-IP 60 per minute; `no-store`. Phase 4 adds the accepted team names and the standings.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { publicBoard } from '../../../../../../services/views'
import { openEventsErrors } from '../../../../../errors'
import { categorySchema, errorSchema, publicRoute, routeParam, type RouteContext } from '../../../../../shared'

export const metadata = {
  GET: { requireAuth: false, rateLimit: { points: 60, duration: 60, keyPrefix: 'open_events_public_board' } },
}

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('open_events.public.board', async () => {
    const board = await publicBoard(
      await createRequestContainer(),
      await routeParam(context, 'clubSlug'),
      await routeParam(context, 'eventSlug'),
    )
    if (!board) {
      const error = await openEventsErrors.create('open_event_not_published')
      return Response.json(error.body, { status: error.status })
    }
    return Response.json(board)
  })
}

const boardSchema = z.object({
  signupState: z.enum(['open', 'closed', 'cancelled']),
  signupClosesAt: z.string().nullable().describe('The deadline (ISO)'),
  timeZone: z.string().describe("The club's time zone, for showing the deadline"),
  categories: z.array(categorySchema.extend({ full: z.boolean().describe('The places are taken (no count)') })),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Public sign-up block of a club event',
  methods: {
    GET: {
      summary: 'The sign-up block of a published club event',
      description: 'Sessionless. Categories with birth years, fees and whether they are full; no counts, no names.',
      responses: [{ status: 200, description: 'The block', schema: boardSchema }],
      errors: [
        { status: 404, description: '`open_event_not_published`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}
