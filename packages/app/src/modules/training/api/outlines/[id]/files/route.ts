// `POST /api/training/outlines/{id}/files` → `training.outlines.files.add` (training outline attachments spec *API,
// Command, and Error Contracts*, DD-OA03, DD-OA04; REQ-OA01; #1732): `multipart/form-data` with `file` — a PDF up to
// 10 MB or a photo (JPEG, PNG or WebP) up to 5 MB, read from its bytes, never from its name — at most 5 files per
// outline. A photo is stored without its metadata (location, camera); a photo the stripper cannot read is refused.
// Send the outline's lock token in the platform optimistic-lock header: the upload changes the outline's version.
// 422 `outline_file_missing`, `outline_file_format_unsupported`, `outline_file_too_large`,
// `outline_files_limit_reached`; 409 `outline_locked`, `optimistic_lock_conflict`.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { storedFileName, stripImageMetadata } from '@vereino/core'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import { withOutlineFile, type FileCommandResult } from '../../../../commands/files'
import { attachmentServiceOf } from '../../../../commands/images'
import { throwFieldError } from '../../../../commands/shared'
import { checkOutlineFile, outlineFileViews } from '../../../../lib/files'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

const paramsSchema = z.object({ id: z.uuid() })

const fileViewSchema = z.object({
  attachmentId: z.uuid(),
  kind: z.enum(['pdf', 'photo']),
  fileName: z.string(),
  size: z.number().int(),
  url: z.string().describe('The authenticated file route'),
})

const createdSchema = z.object({
  file: fileViewSchema,
  updatedAt: z.string().describe('The outline’s new version'),
})

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return Response.json({ error: 'Not found' }, { status: 404 })
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const service = attachmentServiceOf(ctx)
    if (!service.readUploadForm) return Response.json({ error: 'Attachment service is unavailable' }, { status: 503 })
    const form = await service.readUploadForm(request)
    const file = form.get('file')
    if (!file || typeof file === 'string') return await throwFieldError('outline_file_missing', 'file')
    const uploaded = Buffer.from(await file.arrayBuffer())
    const checked = checkOutlineFile(uploaded)
    if (!checked.ok) {
      if (checked.problem === 'too_large') return await throwFieldError('outline_file_too_large', 'file')
      if (checked.problem === 'empty') return await throwFieldError('outline_file_missing', 'file')
      return await throwFieldError('outline_file_format_unsupported', 'file')
    }
    let buffer = uploaded
    if (checked.format !== 'pdf') {
      // DD-OA04: a phone photo carries the place it was taken; the stored file never does.
      const stripped = stripImageMetadata(uploaded, checked.format)
      if (!stripped.ok) return await throwFieldError('outline_file_format_unsupported', 'file')
      buffer = Buffer.from(stripped.bytes)
    }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, FileCommandResult>('training.outlines.files.add', {
        input: { id: params.data.id },
        ctx: withOutlineFile(ctx, {
          buffer,
          fileName: storedFileName(file.name, checked.format, checked.kind === 'pdf' ? 'outline' : 'photo'),
          mimeType: checked.mimeType,
          kind: checked.kind,
        }),
      })
    const ref = result.file as NonNullable<FileCommandResult['file']>
    const [view] = outlineFileViews(result.entity.id, [ref])
    return Response.json({ file: view, updatedAt: result.entity.updatedAt.toISOString() }, { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'training.outlines.files.add')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Outline files',
  methods: {
    POST: {
      summary: 'Attach a PDF or a photo to an outline',
      description:
        'Multipart upload with `file`: a PDF up to 10 MB or a photo (JPEG, PNG or WebP) up to 5 MB, read from the file itself; at most 5 files per outline. A photo is stored without its metadata. Send the outline’s lock token in the platform optimistic-lock header.',
      requestBody: {
        contentType: 'multipart/form-data',
        schema: z.object({ file: z.string().describe('A PDF up to 10 MB or a JPEG, PNG or WebP photo up to 5 MB') }),
      },
      responses: [{ status: 201, description: 'Attached', schema: createdSchema }],
      errors: [
        { status: 400, description: 'Invalid input, `lock_token_required`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`', schema: errorSchema },
        { status: 404, description: 'Unknown outline', schema: errorSchema },
        { status: 409, description: '`optimistic_lock_conflict`, `outline_locked`', schema: errorSchema },
        {
          status: 422,
          description:
            '`outline_file_missing`, `outline_file_format_unsupported`, `outline_file_too_large`, `outline_files_limit_reached`',
          schema: errorSchema,
        },
      ],
    },
  },
}
