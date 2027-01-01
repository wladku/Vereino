// `GET /api/communication/threads/{id}/read-status` — who has opened a thread since its newest message for everyone
// (#2188; foundation III DD-M13): "opened by n of m" over the people the thread addressed, and one page of those who
// have not opened it, each once with the children of the audience they are the guardian of and nothing else about
// them. For the thread's author, the coordinator of its section and the administrator (the delivery-status rule);
// anyone else gets 403. Only an in-app open counts: e-mail reads are not tracked.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import { readStatusQuerySchema } from '../../../../data/validators'
import { threadReadStatus } from '../../../../services/threads'
import { errorSchema, notFoundResponse, queryOf, requestReader, threadFeatureRefusal } from '../../../shared'

// `communication.post` is checked in the handler (`threadFeatureRefusal`) for every thread but a module scope's (#1860),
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
    const refusal = await threadFeatureRefusal(reader.viewer, params.id, 'communication.post')
    if (refusal) return refusal
    const { id } = paramsSchema.parse(params)
    const query = readStatusQuerySchema.parse(queryOf(request))
    const status = await threadReadStatus(reader.viewer, id, { page: query.page, pageSize: query.pageSize })
    return status ? Response.json(status) : await notFoundResponse()
  } catch (error: unknown) {
    return errorResponse(error, 'communication.threads.read_status')
  }
}

const itemSchema = z.object({
  personId: z.uuid(),
  name: z.string().nullable(),
  wards: z.array(z.object({ name: z.string().nullable() })).describe('The children of the audience they guard'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Communication',
  summary: 'Who has opened a thread',
  methods: {
    GET: {
      summary: 'Opened by n of m, and who has not opened the thread since its newest message',
      query: readStatusQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The counts and a page of the people who have not opened it',
          schema: z.object({
            since: z.string().nullable().describe('The newest message for everyone the count is measured against'),
            addressedCount: z.number(),
            openedCount: z.number(),
            items: z.array(itemSchema),
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
            totalPages: z.number(),
          }),
        },
      ],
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
