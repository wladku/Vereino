// `POST /api/activities/calendar-feed/reissue` — a new address for the member's own calendar feed (calendar
// subscription feed spec *API*, REQ-CF06, J-CF04; phase 1 #1827): `activities.calendar_feed.reissue` revokes the old
// feed and issues a new one with the same options in one transaction. The old address answers 404 at once; the new one
// appears only in this response.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { CalendarFeedCommandResult } from '../../../commands/calendar-feeds'
import { calendarFeedVersionSchema } from '../../../data/validators'
import { errorSchema } from '../../shared'
import { NO_STORE, calendarFeedIssuedSchema, issuedFeedResponse } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['people.self'] },
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, CalendarFeedCommandResult>(
      'activities.calendar_feed.reissue',
      { input: body, ctx },
    )
    return Response.json(await issuedFeedResponse(ctx.container, result), { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.calendar_feed.reissue')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Reissue the calendar feed address',
  methods: {
    POST: {
      summary: 'Revoke the caller’s feed address and issue a new one',
      description:
        'Send the feed’s `updatedAt`. The old address answers 404 at once; the new address, in three forms, appears only in this response.',
      requestBody: { contentType: 'application/json', schema: calendarFeedVersionSchema },
      responses: [{ status: 200, description: 'The new feed and its address', schema: calendarFeedIssuedSchema }],
      errors: [
        { status: 400, description: 'Validation failed, lock_token_required', schema: errorSchema },
        { status: 404, description: 'calendar_feeds_disabled, calendar_feed_not_found', schema: errorSchema },
        { status: 409, description: 'optimistic_lock_conflict', schema: errorSchema },
      ],
    },
  },
}
