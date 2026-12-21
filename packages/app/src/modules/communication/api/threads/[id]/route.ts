// `GET /api/communication/threads/{id}` — a thread with its messages as the reader may see them (foundation III
// DD-M10, DD-M12; R15): the latest revision of each message with "edited" / "deleted"; a member sees the messages for
// everyone and their household's replies only. 404 for an unknown thread, 403 `scope_denied` for one not theirs
// (`scope_unlinked` when the account is not linked to a person of this club, #155).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { threadDetail } from '../../../services/threads'
import { errorSchema, notFoundResponse, requestReader, threadFeatureRefusal, threadDetailSchema } from '../../shared'

// `communication.view` is checked in the handler (`threadFeatureRefusal`) for every thread but a module scope's (#1860),
// whose provider decides; same 403 as the platform guard.
export const metadata = {
  GET: { requireAuth: true },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const reader = await requestReader(request)
    if (reader instanceof Response) return reader
    const params = await context.params
    const refusal = await threadFeatureRefusal(reader.viewer, params.id, 'communication.view')
    if (refusal) return refusal
    const { id } = paramsSchema.parse(params)
    const detail = await threadDetail(reader.viewer, id)
    if (!detail) return await notFoundResponse()
    return Response.json(detail)
  } catch (error: unknown) {
    return errorResponse(error, 'communication.threads.detail')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Communication',
  summary: 'A thread',
  methods: {
    GET: {
      summary: 'Read a thread with its messages',
      responses: [{ status: 200, description: 'The thread', schema: threadDetailSchema }],
      errors: [
        {
          status: 403,
          description: '`scope_denied`; `scope_unlinked` — the account is not linked to a person of this club',
          schema: errorSchema,
        },
        { status: 404, description: 'Not found', schema: errorSchema },
      ],
    },
  },
}
