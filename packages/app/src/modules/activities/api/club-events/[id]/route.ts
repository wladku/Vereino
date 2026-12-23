// `GET /api/activities/club-events/{id}` — one club event with its parts (club events spec REQ-T02, REQ-T11, *API,
// Command, and Error Contracts*; #376): readable club-wide by a coordinator and by the club administrator (Q-T18), with
// the derived dates and place, `mayManage`, and each part — for a part with a group its session's time, coach, status,
// gathering time, deadline and declared count; for an open part its own times and status — in time order.
import { z } from 'zod'
import { clubAddressBase, clubPathAddress } from '@vereino/core'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  assertInScope,
  commandContextForRequest,
  errorResponse,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import { CLUB_EVENT_DOCUMENT_KINDS, CLUB_EVENT_PICTURE_KINDS } from '../../../lib/club-event-files'
import { clubEventPictureViews } from '../../../services/club-event-pictures'
import { clubEventRecordManagerRole, clubEventTarget } from '../../../services/club-event-scope'
import {
  clubEventDerived,
  clubEventFileViews,
  clubEventPartViews,
  clubEventPublicPathOf,
  findClubEvent,
} from '../../../services/club-events'
import { attendanceSettings } from '../../../services/directory'
import { CLUB_EVENT_READ_KINDS, CLUB_EVENT_READ_OPTIONS, clubEventListItemSchema } from '../../club-event-shared'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.view'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const partSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['group', 'open']).describe('A part with a group owns a session; an open part keeps its own times.'),
  title: z.string(),
  categoryLabel: z.string().nullable(),
  type: z.string(),
  visitingTeamIds: z.array(z.uuid()),
  visitingTeams: z.array(z.object({ id: z.uuid(), name: z.string(), clubName: z.string().nullable() })),
  activityId: z.uuid().nullable(),
  occurrenceId: z.uuid().nullable(),
  groupId: z.uuid().nullable(),
  groupName: z.string().nullable(),
  sectionName: z.string().nullable(),
  startAt: z.string().nullable(),
  endAt: z.string().nullable(),
  coachPersonId: z.uuid().nullable(),
  coachName: z.string().nullable(),
  status: z.string().nullable(),
  cancelReason: z.string().nullable(),
  gatheringAt: z.string().nullable(),
  confirmBy: z.string().nullable(),
  declaredCount: z.number().int(),
  updatedAt: z.string().describe('The part’s lock token.'),
})

const clubEventFileSchema = z.object({
  id: z.uuid(),
  kind: z.enum(CLUB_EVENT_DOCUMENT_KINDS),
  funderName: z.string().nullable().describe('The funder’s name, the logo’s alternative text; null for the poster.'),
  fileName: z.string(),
  mimeType: z.string(),
  fileSize: z.number().int(),
  position: z.number().int().describe('The logos’ upload order.'),
  url: z
    .string()
    .describe('The authenticated content route `/api/activities/club-events/{id}/files/{fileId}/content`.'),
  createdAt: z.string(),
  updatedAt: z.string().describe('The file’s lock token (DELETE).'),
})

const markSchema = z.object({ id: z.uuid(), displayName: z.string() })

const pictureSchema = z.object({
  id: z.uuid(),
  kind: z.enum(CLUB_EVENT_PICTURE_KINDS),
  description: z.string().describe('The alternative text.'),
  position: z.number().int(),
  state: z
    .enum(['draft', 'unconfirmed', 'waiting_for_consent', 'event_not_public', 'public'])
    .describe('BR-I01 at the moment of the read.'),
  marks: z.array(markSchema),
  missingConsent: z.array(markSchema).describe('The marked people without image consent now (managers only).'),
  missingConsentCount: z.number().int(),
  peopleConfirmed: z.boolean(),
  peopleConfirmedAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  fileName: z.string(),
  mimeType: z.string(),
  fileSize: z.number().int(),
  url: z.string().describe('The manager-checked content route (never an attachment id).'),
  createdAt: z.string(),
  updatedAt: z.string().describe('The picture’s lock token.'),
})

const responseSchema = clubEventListItemSchema.extend({
  publicPath: z
    .string()
    .nullable()
    .describe('The path of the tournament page while the event is published and the club page is public; else null.'),
  publicUrl: z
    .string()
    .nullable()
    .describe("`publicPath` as a full address on the club's own address (or `APP_URL`), for links and copying; #1403."),
  parts: z.array(partSchema),
  files: z
    .array(clubEventFileSchema)
    .describe('The poster first, then the funder logos in upload order (REQ-T08); staff image URLs.'),
  pictures: z
    .array(pictureSchema)
    .optional()
    .describe('The event’s pictures with their states (event photos spec REQ-I04); only for the event’s managers.'),
})

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const row = await findClubEvent(ctx.container, scope, id)
    if (!row) return Response.json({ error: 'Not found' }, { status: 404 })
    const grants = await scopeContract.resolve(ctx)
    await assertInScope(grants, CLUB_EVENT_READ_KINDS, clubEventTarget(row), CLUB_EVENT_READ_OPTIONS)
    const { timeZone } = await attendanceSettings(ctx.container, scope)
    const manages = clubEventRecordManagerRole(grants, row) !== null
    const [derived, parts, publicPath, files, pictures] = await Promise.all([
      clubEventDerived(ctx.container, scope, grants, [row], timeZone),
      clubEventPartViews(ctx.container, scope, row.id),
      clubEventPublicPathOf(ctx.container, scope, row),
      clubEventFileViews(ctx.container, scope, row.id),
      manages ? clubEventPictureViews(ctx.container, scope, row) : Promise.resolve(null),
    ])
    return Response.json({
      id: row.id,
      name: row.name,
      publicSlug: row.publicSlug,
      sectionId: row.sectionId ?? null,
      placeId: row.placeId,
      description: row.description ?? null,
      gatheringMinutesBefore: row.gatheringMinutesBefore ?? null,
      confirmByMinutesBefore: row.confirmByMinutesBefore ?? null,
      isPublic: row.isPublic,
      status: row.status,
      cancelReason: row.cancelReason ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      ...derived.get(row.id),
      publicPath,
      publicUrl: clubPathAddress(clubAddressBase(process.env), publicPath, new URL(request.url).origin),
      parts,
      files,
      ...(pictures ? { pictures } : {}),
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.club_events.detail')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Read a club event',
  methods: {
    GET: {
      summary: 'Read a club event with its parts',
      description:
        'Returns the club event when the caller is a coordinator or the club administrator of the club (Q-T18), with its dates, place, `mayManage`, its parts in time order and its poster and funder logos; for the event’s managers also its pictures with their states.',
      responses: [{ status: 200, description: 'The club event', schema: responseSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied` (a coach or a participant)', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
