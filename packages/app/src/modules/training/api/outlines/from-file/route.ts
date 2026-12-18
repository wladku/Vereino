// `POST /api/training/outlines/from-file` → `training.outlines.create_from_file` (training outline attachments spec
// *API, Command, and Error Contracts*, DD-OA05, DD-OA08; REQ-OA04, J-OA01; #1733): links a paper outline in one step —
// `multipart/form-data` with `file` (a PDF up to 10 MB or a photo up to 5 MB, read from its bytes; a photo is stored
// without its metadata) and the target: `occurrenceId` (a session), `activityId` (a recurring activity's series
// outline, copied into its planned sessions with the file) or neither (the caller's own outline). `topic`,
// `ageCategory`, `durationMinutes` and `language` are optional: an empty topic becomes the file's name without its
// extension, the age category may stay empty, the length is the session's (or the activity's next session's), else
// 60 minutes, the language follows the request's. The outline and its file are written in one transaction; a refused
// create stores no file. Errors: as the create (403 `scope_denied`, 409 `outline_exists`, 409 `outline_locked`, 422
// `outline_reference_invalid`, 422 `outline_activity_not_recurring`) and as the file upload (422 `outline_file_missing`,
// `outline_file_format_unsupported`, `outline_file_too_large`).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { withOutlineFile } from '../../../commands/files'
import { attachmentServiceOf } from '../../../commands/images'
import type { FileOutlineCommandResult } from '../../../commands/outlines'
import { outlineFromFileSchema } from '../../../data/validators'
import { outlineFileViews, sessionLengthMinutes, topicFromFileName } from '../../../lib/files'
import { emptyParts } from '../../../lib/outline'
import { findOccurrence, upcomingSessions, type TrainingScope } from '../../../services/directory'
import { checkedOutlineFile } from '../../outline-file-upload'
import { errorSchema } from '../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

const FIELDS = ['occurrenceId', 'activityId', 'topic', 'ageCategory', 'durationMinutes', 'language'] as const

const fileViewSchema = z.object({
  attachmentId: z.uuid(),
  kind: z.enum(['pdf', 'photo']),
  fileName: z.string(),
  size: z.number().int(),
  url: z.string().describe('The authenticated file route'),
})

const createdSchema = z.object({
  id: z.uuid(),
  updatedAt: z.string(),
  copyIds: z.array(z.uuid()).describe('The session copies made of a series outline, each sharing the file'),
  file: fileViewSchema,
})

/** The form's text fields; an empty one counts as not given. */
function fieldsOf(form: FormData): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const name of FIELDS) {
    const value = form.get(name)
    if (typeof value === 'string' && value.trim()) fields[name] = value
  }
  return fields
}

/** The length of the session the outline is for (DD-OA05): the session's, the activity's next session's, else 60. */
async function defaultLength(
  container: Parameters<typeof findOccurrence>[0],
  scope: TrainingScope | null,
  target: { occurrenceId?: string; activityId?: string },
): Promise<number> {
  if (!scope) return sessionLengthMinutes(null)
  if (target.occurrenceId) return sessionLengthMinutes(await findOccurrence(container, scope, target.occurrenceId))
  if (target.activityId) {
    const [next] = await upcomingSessions(container, scope, target.activityId, new Date())
    return sessionLengthMinutes(next)
  }
  return sessionLengthMinutes(null)
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const service = attachmentServiceOf(ctx)
    if (!service.readUploadForm) return Response.json({ error: 'Attachment service is unavailable' }, { status: 503 })
    const form = await service.readUploadForm(request)
    const fields = outlineFromFileSchema.parse(fieldsOf(form))
    const upload = await checkedOutlineFile(form.get('file'))
    const { translate, locale } = await resolveTranslations()
    const scope = trustedScopeOf(ctx)
    const input = {
      language: fields.language ?? (locale === 'en' ? 'en' : 'pl'),
      topic: fields.topic || topicFromFileName(upload.fileName, translate('training.files.topicFallback', 'Outline')),
      ageCategory: fields.ageCategory ?? '',
      durationMinutes:
        fields.durationMinutes ??
        (await defaultLength(
          ctx.container,
          scope ? { tenantId: scope.tenantId, organizationId: scope.organizationId } : null,
          fields,
        )),
      parts: emptyParts(),
      ...(fields.occurrenceId ? { occurrenceId: fields.occurrenceId } : {}),
      ...(fields.activityId ? { activityId: fields.activityId } : {}),
    }
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, FileOutlineCommandResult>('training.outlines.create_from_file', {
        input,
        ctx: withOutlineFile(ctx, upload),
      })
    const [view] = outlineFileViews(result.entity.id, [result.file])
    return Response.json(
      {
        id: result.entity.id,
        updatedAt: result.entity.updatedAt.toISOString(),
        copyIds: result.copyIds,
        file: view,
      },
      { status: 201 },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'training.outlines.create_from_file')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Outline from a file',
  methods: {
    POST: {
      summary: 'Create an outline holding one PDF or photo of a paper outline',
      description:
        'Multipart upload with `file` (a PDF up to 10 MB or a JPEG, PNG or WebP photo up to 5 MB, read from the file itself; a photo is stored without its metadata) and optional `occurrenceId` (a session) or `activityId` (a recurring activity’s series outline, copied into its planned sessions with the file), `topic`, `ageCategory`, `durationMinutes`, `language`. An empty topic becomes the file name without its extension; the age category may stay empty; the length defaults to the session’s length, else 60 minutes.',
      requestBody: {
        contentType: 'multipart/form-data',
        schema: z.object({
          file: z.string().describe('A PDF up to 10 MB or a JPEG, PNG or WebP photo up to 5 MB'),
          occurrenceId: z.uuid().optional(),
          activityId: z.uuid().optional(),
          topic: z.string().optional(),
          ageCategory: z.string().optional(),
          durationMinutes: z.string().optional().describe('Minutes, 10–240'),
          language: z.enum(['pl', 'en']).optional(),
        }),
      },
      responses: [{ status: 201, description: 'Created', schema: createdSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`, `scope_unlinked`', schema: errorSchema },
        { status: 409, description: '`outline_exists`, `outline_locked`', schema: errorSchema },
        {
          status: 422,
          description:
            '`outline_reference_invalid`, `outline_activity_not_recurring`, `outline_file_missing`, `outline_file_format_unsupported`, `outline_file_too_large`',
          schema: errorSchema,
        },
      ],
    },
  },
}
