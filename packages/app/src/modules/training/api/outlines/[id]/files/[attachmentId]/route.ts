// `/api/training/outlines/{id}/files/{attachmentId}` (training outline attachments spec *API, Command, and Error
// Contracts*, DD-OA07, DD-OA09; REQ-OA02, REQ-OA05; #1732): GET serves a file the outline lists, for whoever may read
// the outline — inline, so the phone opens it in the browser's viewer; in a sandbox (`Content-Security-Policy:
// default-src 'none'; sandbox`) so no script or form inside a PDF runs with the app's origin; never cached by a shared
// cache. DELETE →
// `training.outlines.files.remove` takes it off the outline (with the outline's lock token in the platform
// optimistic-lock header) and deletes the file once no outline of the club references it. 404 for an unknown outline
// or a file the outline does not list.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { FileCommandResult } from '../../../../../commands/files'
import { findFile, readFiles } from '../../../../../lib/files'
import { readOutlineImage } from '../../../../../services/images'
import { readOutline } from '../../../../../services/outline-view'
import { errorSchema, updateResponseSchema } from '../../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
  DELETE: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

const paramsSchema = z.object({ id: z.uuid(), attachmentId: z.uuid() })

type Params = { params: Promise<{ id: string; attachmentId: string }> }

const notFound = () => Response.json({ error: 'Not found' }, { status: 404 })

export async function GET(request: Request, context: Params): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const found = await readOutline(ctx.container, scope, await scopeContract.resolve(ctx), params.data.id)
    const ref = found ? findFile(readFiles(found.row.files), params.data.attachmentId) : null
    if (!ref) return notFound()
    const file = await readOutlineImage(ctx.container, ctx.auth, ref)
    if (!file) return notFound()
    // The same sandbox is set for this path in `next.config.ts`, which overrides a route's own header (DD-OA09).
    const headers: Record<string, string> = {
      'Content-Type': file.mimeType,
      'Content-Disposition': `inline; filename="${ref.kind === 'pdf' ? 'outline.pdf' : 'photo'}"; filename*=UTF-8''${encodeURIComponent(ref.fileName)}`,
      'Content-Length': String(file.buffer.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    }
    return new Response(new Uint8Array(file.buffer), { headers })
  } catch (error: unknown) {
    return errorResponse(error, 'training.outlines.files.read')
  }
}

export async function DELETE(request: Request, context: Params): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, FileCommandResult>('training.outlines.files.remove', { input: params.data, ctx })
    return Response.json({ ok: true, id: result.entity.id, updatedAt: result.entity.updatedAt.toISOString() })
  } catch (error: unknown) {
    return errorResponse(error, 'training.outlines.files.remove')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Outline file',
  methods: {
    GET: {
      summary: 'Open one file of an outline',
      description:
        'The file’s bytes, inline (a PDF sandboxed), for whoever may read the outline. 404 for a file the outline does not list.',
      responses: [{ status: 200, description: 'The file', schema: z.unknown() }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`', schema: errorSchema },
        { status: 404, description: 'Unknown outline or file', schema: errorSchema },
      ],
    },
    DELETE: {
      summary: 'Remove a file from an outline',
      description:
        'Takes the file off the outline; the stored file is deleted once no outline of the club references it. Send the outline’s lock token in the platform optimistic-lock header.',
      responses: [{ status: 200, description: 'Removed', schema: updateResponseSchema }],
      errors: [
        { status: 400, description: '`lock_token_required`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`', schema: errorSchema },
        { status: 404, description: 'Unknown outline or file', schema: errorSchema },
        { status: 409, description: '`optimistic_lock_conflict`, `outline_locked`', schema: errorSchema },
      ],
    },
  },
}
