// `GET /api/activities/calendar-feeds/{token}` — the personal calendar subscription feed (calendar subscription feed
// spec *API*, *Architecture and Data Flow*, REQ-CF02…REQ-CF05, REQ-CF07, REQ-CF08; phase 1 #1827). Sessionless: the
// token in the path is the only credential, and the route answers only on the token's own club address (DD-CF07). The
// calendar app fetches it on its own schedule. Rate-limited per client address (sized for shared calendar fetchers,
// Q-CF05) and per token (`TOKEN_READ_LIMIT`, keyed on the token's SHA-256). Every refusal — the switch off, another
// host, an unknown, malformed, foreign, revoked or expired token, a restricted club, an account that is gone, blocked
// or without `people.self` — answers the same 404, never 410. Nothing here logs the path or the token. The body is an
// iCalendar document (RFC 5545) with the minimum content (DD-CF05). (`Referrer-Policy: no-referrer` comes from
// `next.config.ts`.)
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { z } from 'zod'
import { enforceSessionlessLimits, errorResponse, tokenLimit } from '@/modules/foundation'
import { calendarFeedsEnabled } from '../../../lib/calendar-feed'
import { readCalendarFeed } from '../../../services/calendar-feeds'

/** Per client address across the instance (Q-CF05): Google's fetchers share addresses; disabled under integration tests. */
export const metadata = {
  GET: { requireAuth: false, rateLimit: { points: 600, duration: 60, keyPrefix: 'activities_calendar_feed_read' } },
}

type RouteContext = { params: Promise<{ token?: string }> }

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' }

function notFound(): Response {
  return Response.json({ error: 'Not found' }, { status: 404, headers: HEADERS })
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  try {
    // The switch first: no database read and no limiter write while the feed is off.
    if (!calendarFeedsEnabled(process.env)) return notFound()
    const { token } = await context.params
    const limited = await enforceSessionlessLimits(request, [
      tokenLimit('activities_calendar_feed_token_read', token ?? '', 'read'),
    ])
    if (limited) return limited
    const container = await createRequestContainer()
    const body = await readCalendarFeed(container, request.headers.get('host'), token ?? '')
    if (body === null) return notFound()
    return new Response(body, {
      status: 200,
      headers: {
        ...HEADERS,
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="vereino.ics"',
      },
    })
  } catch (error: unknown) {
    const response = errorResponse(error, 'activities.calendar_feed.feed')
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Personal calendar subscription feed',
  methods: {
    GET: {
      summary: 'The holder’s sessions as an iCalendar feed',
      description:
        'Sessionless; the token in the path is the only credential, and only on the club’s own address. Returns `text/calendar` with the sessions of the holder’s own and wards’ groups from 14 days ago to 62 days ahead, computed from the holder’s current grants on every read: group, kind of session, start and end in UTC and the status (`CANCELLED` with a "Cancelled: " title prefix, `TENTATIVE` for a session to reschedule). The place and the wards’ first names only when the holder chose them. Any refusal answers 404 with one body.',
      responses: [{ status: 200, description: 'The iCalendar document', mediaType: 'text/calendar' }],
      errors: [
        { status: 404, description: 'Not found — every refusal', schema: z.object({ error: z.string() }) },
        { status: 429, description: 'Too many requests', schema: z.object({ error: z.string() }) },
      ],
    },
  },
}
