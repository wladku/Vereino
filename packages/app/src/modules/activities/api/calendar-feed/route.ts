// `GET`, `POST`, `PUT`, `DELETE /api/activities/calendar-feed` — the member's own calendar feed (calendar subscription
// feed spec *API*, REQ-CF01, REQ-CF05, REQ-CF06; phase 1 #1827). `GET` answers whether the feed is available (the
// instance switch `VEREINO_CALENDAR_FEEDS` and the perspectives the caller may tick) and the caller's live feed, never
// its address; while the switch is off it answers `enabled: false` and `feed: null` (the profile section hides). The
// writes run `activities.calendar_feed.create|update|revoke` on the caller's own row only; the address appears only in
// the create response. The only feature is `people.self`, which every member holds; the `coach` perspective (phase 2,
// #1852) also needs `activities.coach`, which `available.coach` reports and the commands check.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { z } from 'zod'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { CalendarFeedCommandResult } from '../../commands/calendar-feeds'
import { calendarFeedCreateSchema, calendarFeedUpdateSchema, calendarFeedVersionSchema } from '../../data/validators'
import { calendarFeedState } from '../../services/calendar-feeds'
import { errorSchema } from '../shared'
import { NO_STORE, calendarFeedIssuedSchema, calendarFeedViewSchema, issuedFeedResponse } from './shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['people.self'] },
  POST: { requireAuth: true, requireFeatures: ['people.self'] },
  PUT: { requireAuth: true, requireFeatures: ['people.self'] },
  DELETE: { requireAuth: true, requireFeatures: ['people.self'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope || !ctx.auth?.sub) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const grants = await scopeContract.resolve(ctx)
    return Response.json(await calendarFeedState(ctx.container, scope, grants, ctx.auth.sub), { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.calendar_feed.read')
  }
}

async function write(request: Request, commandId: string, label: string, status: number): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => ({}))
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, CalendarFeedCommandResult>(commandId, { input: body, ctx })
    if (commandId === 'activities.calendar_feed.revoke') return new Response(null, { status: 204, headers: NO_STORE })
    const payload = result.rawToken ? await issuedFeedResponse(ctx.container, result) : { feed: result.feed }
    return Response.json(payload, { status, headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, label)
  }
}

export function POST(request: Request): Promise<Response> {
  return write(request, 'activities.calendar_feed.create', 'activities.calendar_feed.create', 201)
}

export function PUT(request: Request): Promise<Response> {
  return write(request, 'activities.calendar_feed.update', 'activities.calendar_feed.update', 200)
}

export function DELETE(request: Request): Promise<Response> {
  return write(request, 'activities.calendar_feed.revoke', 'activities.calendar_feed.revoke', 204)
}

const stateSchema = z.object({
  available: z.object({ enabled: z.boolean(), self: z.boolean(), wards: z.boolean(), coach: z.boolean() }),
  feed: calendarFeedViewSchema.nullable(),
})

const writeErrors = [
  { status: 400, description: 'Validation failed, lock_token_required', schema: errorSchema },
  {
    status: 404,
    description: 'calendar_feeds_disabled (the switch is off), calendar_feed_not_found',
    schema: errorSchema,
  },
  { status: 409, description: 'optimistic_lock_conflict (a stale `updatedAt`)', schema: errorSchema },
]

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Own calendar feed',
  methods: {
    GET: {
      summary: 'Read whether the calendar feed is available and the caller’s own feed',
      description:
        '`available.enabled` is the instance switch; `self` and `wards` say which perspectives the caller’s grants allow; `coach` whether the caller holds `activities.coach`. `feed` is the caller’s live feed in this club, or null; the address is never returned here.',
      responses: [{ status: 200, description: 'The availability and the feed', schema: stateSchema }],
      errors: [{ status: 401, description: 'Unauthorized', schema: errorSchema }],
    },
    POST: {
      summary: 'Turn on the caller’s calendar feed',
      description:
        'Creates the caller’s feed with the chosen perspectives (`self`, `wards`, `coach`) and options. The response holds the address in three forms, shown only here and after a reissue. 409 `calendar_feed_exists` while a live feed exists; 422 `calendar_feed_perspectives_invalid` for an empty or unknown list; 403 `scope_denied` for `coach` without `activities.coach`.',
      requestBody: { contentType: 'application/json', schema: calendarFeedCreateSchema },
      responses: [{ status: 201, description: 'The feed and its address', schema: calendarFeedIssuedSchema }],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 403, description: 'scope_denied (`coach` without `activities.coach`)', schema: errorSchema },
        { status: 404, description: 'calendar_feeds_disabled', schema: errorSchema },
        { status: 409, description: 'calendar_feed_exists', schema: errorSchema },
        { status: 422, description: 'calendar_feed_perspectives_invalid, locale_unsupported', schema: errorSchema },
      ],
    },
    PUT: {
      summary: 'Change the perspectives, options and language of the caller’s feed',
      description:
        'Send the feed’s `updatedAt`. The address stays the same. `coach` needs `activities.coach` (403 `scope_denied`).',
      requestBody: { contentType: 'application/json', schema: calendarFeedUpdateSchema },
      responses: [{ status: 200, description: 'The changed feed', schema: z.object({ feed: calendarFeedViewSchema }) }],
      errors: [
        ...writeErrors,
        { status: 403, description: 'scope_denied (`coach` without `activities.coach`)', schema: errorSchema },
        { status: 422, description: 'calendar_feed_perspectives_invalid, locale_unsupported', schema: errorSchema },
      ],
    },
    DELETE: {
      summary: 'Turn off the caller’s feed',
      description: 'Revokes the feed: its address answers 404 at once. Send the feed’s `updatedAt`.',
      requestBody: { contentType: 'application/json', schema: calendarFeedVersionSchema },
      responses: [{ status: 204, description: 'The feed is revoked' }],
      errors: writeErrors,
    },
  },
}
