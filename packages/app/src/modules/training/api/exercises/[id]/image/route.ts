// `/api/training/exercises/{id}/image` — the one image of an exercise (exercise library spec *API*, DD-EX10; #1690): GET
// serves it for whoever may read the exercise; POST (`multipart/form-data` with `file`: JPEG, PNG or WebP up to 5 MB,
// read from its bytes) → `training.exercises.images.set` sets or replaces it; DELETE → `training.exercises.images.remove`
// takes it off. Both writes need the edit right and the exercise's lock token in the platform optimistic-lock header.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { storedFileName } from '@vereino/core'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { readExerciseImage, withExerciseImage, type ExerciseCommandResult } from '../../../../commands/exercises'
import { attachmentServiceOf } from '../../../../commands/images'
import { throwFieldError } from '../../../../commands/shared'
import { checkOutlineImage } from '../../../../lib/images'
import { readExercise } from '../../../../services/exercise-view'
import { errorSchema } from '../../../shared'
import { exerciseWrittenSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
  POST: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
  DELETE: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

const paramsSchema = z.object({ id: z.uuid() })
type Params = { params: Promise<{ id: string }> }
const notFound = () => Response.json({ error: 'Not found' }, { status: 404 })

export async function GET(request: Request, context: Params): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const found = await readExercise(ctx.container, scope, await scopeContract.resolve(ctx), params.data.id)
    if (!found?.row.image) return notFound()
    const file = await readExerciseImage(ctx, scope, found.row.id, found.row.image.attachmentId)
    if (!file) return notFound()
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `inline; filename="image"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        'Content-Length': String(file.buffer.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.images.read')
  }
}

export async function POST(request: Request, context: Params): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const service = attachmentServiceOf(ctx)
    if (!service.readUploadForm) return Response.json({ error: 'Attachment service is unavailable' }, { status: 503 })
    const form = await service.readUploadForm(request)
    const file = form.get('file')
    if (!file || typeof file === 'string') return await throwFieldError('outline_image_missing', 'file')
    const buffer = Buffer.from(await file.arrayBuffer())
    const checked = checkOutlineImage(buffer)
    if (!checked.ok) {
      if (checked.problem === 'too_large') return await throwFieldError('outline_image_too_large', 'file')
      if (checked.problem === 'empty') return await throwFieldError('outline_image_missing', 'file')
      return await throwFieldError('outline_image_format_unsupported', 'file')
    }
    const image = {
      buffer,
      fileName: storedFileName(file.name, checked.file.format, 'image'),
      mimeType: checked.file.mimeType,
    }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ExerciseCommandResult>('training.exercises.images.set', {
        input: { id: params.data.id },
        ctx: withExerciseImage(ctx, image),
      })
    return Response.json({ id: result.entity.id, updatedAt: result.entity.updatedAt.toISOString() }, { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.images.set')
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
      .execute<unknown, ExerciseCommandResult>('training.exercises.images.remove', { input: params.data, ctx })
    return Response.json({ id: result.entity.id, updatedAt: result.entity.updatedAt.toISOString() })
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.images.remove')
  }
}

const writeErrors = [
  { status: 400, description: '`lock_token_required`', schema: errorSchema },
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 403, description: '`exercise_not_editable`', schema: errorSchema },
  { status: 404, description: 'Unknown exercise or image', schema: errorSchema },
  { status: 409, description: '`optimistic_lock_conflict`', schema: errorSchema },
]

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Training exercise image',
  methods: {
    GET: {
      summary: 'Read the image of an exercise',
      description: 'The image bytes (JPEG, PNG or WebP), for whoever may read the exercise.',
      responses: [{ status: 200, description: 'The image', schema: z.unknown() }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: 'Unknown exercise or no image', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Set the image of an exercise',
      description:
        'Multipart upload with `file` (JPEG, PNG or WebP up to 5 MB, read from the file itself); replaces an earlier image. Send the exercise’s lock token in the platform optimistic-lock header.',
      requestBody: {
        contentType: 'multipart/form-data',
        schema: z.object({ file: z.string().describe('The image: JPEG, PNG or WebP up to 5 MB') }),
      },
      responses: [{ status: 201, description: 'Set', schema: exerciseWrittenSchema }],
      errors: [
        ...writeErrors,
        {
          status: 422,
          description: '`outline_image_missing`, `outline_image_format_unsupported`, `outline_image_too_large`',
          schema: errorSchema,
        },
      ],
    },
    DELETE: {
      summary: 'Remove the image of an exercise',
      description: 'Takes the image off and deletes its file. Send the exercise’s lock token in the header.',
      responses: [{ status: 200, description: 'Removed', schema: exerciseWrittenSchema }],
      errors: writeErrors,
    },
  },
}
