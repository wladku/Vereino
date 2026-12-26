// `GET /api/activities/club-events/{id}/files/{fileId}/content` — the bytes of a file of the event: a picture for the
// event's managers (event photos spec REQ-I04, DD-I12; #872), the only staff route to a picture, published or not; the
// poster or a funder logo for anyone who may read the event (DD-T10; since Open Mercato 0.11.0 the platform image route
// refuses Vereino's files, #1930). A caller the rule refuses gets the same 404 as for an unknown id, so nothing tells
// them a file exists. Served `private, no-store` with `nosniff`; the platform image route never sees a file's id.
import { z } from 'zod'
import type { AttachmentService } from '@open-mercato/core/modules/attachments'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  commandContextForRequest,
  errorResponse,
  assertInScope,
  readOwnedFile,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import {
  CLUB_EVENT_FILE_ASSIGNMENT,
  CLUB_EVENT_FILE_OWNER_ENTITY,
  CLUB_EVENT_FILE_PARTITION,
  CLUB_EVENT_PICTURE_OWNER_ENTITY,
  isPictureKind,
} from '../../../../../../lib/club-event-files'
import { clubEventRecordManagerRole, clubEventTarget } from '../../../../../../services/club-event-scope'
import { findClubEvent, findLiveClubEventFile } from '../../../../../../services/club-events'
import { CLUB_EVENT_READ_KINDS, CLUB_EVENT_READ_OPTIONS } from '../../../../../club-event-shared'
import { errorSchema } from '../../../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.view'] },
}

const paramsSchema = z.object({ id: z.uuid(), fileId: z.uuid() })

const notFound = () => Response.json({ error: 'Not found' }, { status: 404 })

/** Whether the caller may read the event (the rule of `GET /api/activities/club-events/{id}`). */
async function mayReadEvent(
  grants: Awaited<ReturnType<typeof scopeContract.resolve>>,
  event: NonNullable<Awaited<ReturnType<typeof findClubEvent>>>,
): Promise<boolean> {
  try {
    await assertInScope(grants, CLUB_EVENT_READ_KINDS, clubEventTarget(event), CLUB_EVENT_READ_OPTIONS)
    return true
  } catch {
    return false
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; fileId: string }> },
): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope || !ctx.auth) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const event = await findClubEvent(ctx.container, scope, params.data.id)
    if (!event) return notFound()
    const row = await findLiveClubEventFile(ctx.container, scope, event.id, params.data.fileId)
    if (!row || !ctx.container.hasRegistration('attachmentService')) return notFound()
    const grants = await scopeContract.resolve(ctx)
    const picture = isPictureKind(row.kind)
    if (picture && !clubEventRecordManagerRole(grants, event)) return notFound()
    if (!picture && !(await mayReadEvent(grants, event))) return notFound()
    // The rule above authorized the caller on the event; the read is the file's own owner (#1930).
    const file = await readOwnedFile(ctx.container.resolve<AttachmentService>('attachmentService'), scope, {
      attachmentId: row.attachmentId,
      ...(picture
        ? {
            expectedOwner: { entityId: CLUB_EVENT_PICTURE_OWNER_ENTITY, recordId: row.id },
            expectedAssignment: { type: CLUB_EVENT_PICTURE_OWNER_ENTITY, id: row.id },
          }
        : {
            expectedOwner: { entityId: CLUB_EVENT_FILE_OWNER_ENTITY, recordId: event.id },
            expectedAssignment: { type: CLUB_EVENT_FILE_ASSIGNMENT, id: row.id },
          }),
      expectedPartitionCode: CLUB_EVENT_FILE_PARTITION,
    })
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': row.mimeType,
        'Content-Length': String(file.buffer.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.club_event_files.content')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Club event picture content',
  methods: {
    GET: {
      summary: 'Read the bytes of a picture of a club event',
      description:
        'For the event’s managers only (the club administrator; a coordinator of the event’s section). Anyone else, and an unknown id, gets 404. `Cache-Control: private, no-store`.',
      responses: [{ status: 200, description: 'The image', schema: z.unknown() }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
