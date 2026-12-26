// `GET /api/club_core/files/{attachmentId}` — the bytes of a club_core file for a signed-in user of the club (#1930):
// the club logo, a section's logo or material, a place's photo or regulations. Since Open Mercato 0.11.0 the platform
// attachment routes refuse Vereino's files, so the staff pages link here (`staffFileUrl`, `staffLogoUrl`). `size`
// (16–512) asks for a square rendition of an image. An id no live club_core record of the organization names answers
// 404 like an unknown id; the materials and place files keep the grants of their lists (403 `scope_denied`). Served
// `private, no-store` with `nosniff`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import { readStaffFile } from '../../../services/staff-files'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true },
}

const paramsSchema = z.object({ attachmentId: z.uuid() })
const querySchema = z.object({ size: z.coerce.number().int().min(16).max(512).optional() })

const notFound = () => Response.json({ error: 'Not found' }, { status: 404 })

export async function GET(request: Request, context: { params: Promise<{ attachmentId: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!query.success) return Response.json({ error: 'Invalid size' }, { status: 400 })
    const ctx = await commandContextForRequest(request)
    if (!ctx?.auth) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const file = await readStaffFile(ctx, params.data.attachmentId, query.data.size ?? null)
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.contentType,
        'Content-Disposition': file.contentDisposition,
        'Content-Length': String(file.buffer.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error: unknown) {
    return errorResponse(error, 'club_core.files.read')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Club core',
  summary: 'Club file',
  methods: {
    GET: {
      summary: 'Read a club file',
      description:
        'The bytes of the club logo, a section logo or material, or a place photo or regulations, for a signed-in user of the club; `size` (16–512) returns a square rendition of an image.',
      query: z.object({ size: z.number().int().min(16).max(512).optional() }),
      responses: [{ status: 200, description: 'The file', schema: z.unknown() }],
      errors: [
        { status: 400, description: 'Invalid size', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`', schema: errorSchema },
        { status: 404, description: 'No file of the club', schema: errorSchema },
      ],
    },
  },
}
