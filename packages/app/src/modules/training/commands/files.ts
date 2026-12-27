// `training.outlines.files.add|remove` (training outline attachments spec *API, Command, and Error Contracts*, DD-OA02,
// DD-OA07, BR-OA1, BR-OA2; REQ-OA01, REQ-OA05; #1732): a PDF or a photo on the whole outline — checked by its bytes in
// the route, a photo already stripped of its metadata — at most 5 per outline, written by whoever may edit the outline,
// never on a locked one (BR-O3). The bytes go to the platform `attachments` module (private partition) owned by the
// outline, with the owner assignment only, and the list is changed in the upload transaction (`persistLink`) after the
// outline row is locked again. A removed file is released after the commit once no live outline of the club
// references it (a series outline and its session copies share files). Both change the outline's version, so a client
// sends its lock token. Not undoable (the bytes are not in the stored input); the log holds ids only, never the file
// name, and drops the input (`replayable: false`).
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { authorizeScoped, trustedScopeOf } from '@/modules/foundation'
import type { Outline } from '../data/entities'
import { fileAddSchema, fileRemoveSchema } from '../data/validators'
import {
  clampFileName,
  fileFits,
  findFile,
  readFiles,
  withFile,
  withoutFile,
  type OutlineFileKind,
  type OutlineFileRef,
} from '../lib/files'
import { OUTLINE_IMAGE_OWNER_ENTITY, OUTLINE_IMAGE_PARTITION } from '../lib/images'
import { findOccurrence } from '../services/directory'
import { releaseUnusedFiles } from '../services/images'
import { attachmentServiceOf } from './images'
import {
  resetReview,
  OUTLINE_KINDS,
  OUTLINE_RESOURCE_KIND,
  assertNotLocked,
  inWriteTransaction,
  outlineLoader,
  outlineSnapshot,
  outlineTarget,
  throwFieldError,
  trainingLog,
  type OutlineSnapshot,
  type TrainingCommandResult,
} from './shared'

/** Where the route hands the checked upload to the command (never part of the stored command input). */
const OUTLINE_FILE_UPLOAD = Symbol.for('vereino.training.outline-file-upload')

export type CheckedOutlineFile = { buffer: Buffer; fileName: string; mimeType: string; kind: OutlineFileKind }

type UploadContext = CommandRuntimeContext & { [OUTLINE_FILE_UPLOAD]?: CheckedOutlineFile }

/** The command context carrying a checked upload. */
export function withOutlineFile(ctx: CommandRuntimeContext, file: CheckedOutlineFile): CommandRuntimeContext {
  return Object.assign(ctx, { [OUTLINE_FILE_UPLOAD]: file })
}

/** The checked upload the route handed over; 400 without one. */
export function uploadOf(ctx: CommandRuntimeContext): CheckedOutlineFile {
  const file = (ctx as UploadContext)[OUTLINE_FILE_UPLOAD]
  if (!file || !Buffer.isBuffer(file.buffer)) throw new CrudHttpError(400, { error: 'File is required' })
  return file
}

/** `file`: the added or the removed file (the route answers with ids only). */
export type FileCommandResult = TrainingCommandResult<OutlineSnapshot> & { file: OutlineFileRef | null }

function outlineSpec<TSchema extends typeof fileAddSchema | typeof fileRemoveSchema>(
  ctx: CommandRuntimeContext,
  input: TSchema,
) {
  return {
    input,
    resourceKind: OUTLINE_RESOURCE_KIND,
    allowedKinds: OUTLINE_KINDS,
    loadTarget: (parsed: { id: string }, em: EntityManager, lock: Parameters<ReturnType<typeof outlineLoader>>[2]) =>
      outlineLoader(ctx)(em, parsed.id, lock),
    resolveTarget: (_parsed: unknown, row: Outline | null) => outlineTarget(row as Outline),
  }
}

const scopeOf = (row: { tenantId: string; organizationId: string }) => ({
  tenantId: row.tenantId,
  organizationId: row.organizationId,
})

/** The outline, authorized and not locked; 422 `outline_files_limit_reached` when it holds 5 files already. */
async function writableOutline(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  rawInput: unknown,
  lockTokenChecked: boolean,
) {
  const authorized = await authorizeScoped(
    lockTokenChecked ? { ...outlineSpec(ctx, fileAddSchema), lock: 'none' as const } : outlineSpec(ctx, fileAddSchema),
    rawInput,
    ctx,
    em,
  )
  const row = authorized.entity as Outline
  await assertNotLocked(
    row.occurrenceId ? await findOccurrence(ctx.container, scopeOf(row), row.occurrenceId, em) : null,
  )
  const files = readFiles(row.files)
  if (!fileFits(files)) return throwFieldError('outline_files_limit_reached', 'file')
  return { authorized, row, files }
}

const addFileCommand: CommandHandler<Record<string, unknown>, FileCommandResult> = {
  id: 'training.outlines.files.add',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const upload = uploadOf(ctx)
    // An early refusal (403, 404, 409, 422) before the bytes are stored; everything repeats under the lock below.
    await inWriteTransaction(ctx, 'training.outlines.files.add.check', async (em) => {
      await writableOutline(ctx, em, rawInput, false)
      return true
    })
    const scope = trustedScopeOf(ctx)
    if (!scope) throw new Error('[internal] outline file upload without a trusted scope')
    const { id } = fileAddSchema.parse(rawInput)
    const box: { result?: FileCommandResult } = {}
    await attachmentServiceOf(ctx).createScoped({
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      entityId: OUTLINE_IMAGE_OWNER_ENTITY,
      recordId: id,
      partitionCode: OUTLINE_IMAGE_PARTITION,
      fileName: upload.fileName,
      declaredMimeType: upload.mimeType,
      buffer: upload.buffer,
      persistLink: async (tx, attachmentId) => {
        // The lock token was compared by the check above; the upload changes the version, so it is not compared twice.
        const { authorized, row, files } = await writableOutline(ctx, tx, rawInput, true)
        const before = outlineSnapshot(row)
        const ref: OutlineFileRef = {
          attachmentId,
          ownerOutlineId: row.id,
          kind: upload.kind,
          fileName: clampFileName(upload.fileName),
          size: upload.buffer.length,
          addedAt: new Date().toISOString(),
        }
        row.files = withFile(files, ref)
        resetReview(row)
        row.updatedAt = new Date()
        await tx.flush()
        box.result = { entity: row, actingRole: authorized.actingRole, before, file: ref }
      },
    })
    const result = box.result
    if (!result) throw new Error('[internal] the outline file upload produced no result')
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await trainingLog({
      result,
      labelKey: 'training.audit.outlines.fileAdd',
      fallback: 'Add a file to a training outline',
      after: outlineSnapshot(result.entity),
      context: { attachmentId: result.file?.attachmentId ?? null },
    })),
    replayable: false,
  }),
}

const removeFileCommand: CommandHandler<Record<string, unknown>, FileCommandResult> = {
  id: 'training.outlines.files.remove',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const box: { removed: OutlineFileRef | null } = { removed: null }
    const result = await inWriteTransaction(ctx, 'training.outlines.files.remove', async (em) => {
      const authorized = await authorizeScoped(outlineSpec(ctx, fileRemoveSchema), rawInput, ctx, em)
      const row = authorized.entity as Outline
      await assertNotLocked(
        row.occurrenceId ? await findOccurrence(ctx.container, scopeOf(row), row.occurrenceId, em) : null,
      )
      const { attachmentId } = authorized.parsed as { attachmentId: string }
      const files = readFiles(row.files)
      const found = findFile(files, attachmentId)
      if (!found) throw new CrudHttpError(404, { error: 'Not found' })
      const before = outlineSnapshot(row)
      box.removed = found
      row.files = withoutFile(files, attachmentId)
      resetReview(row)
      row.updatedAt = new Date()
      return { entity: row, actingRole: authorized.actingRole, before, file: found }
    })
    if (box.removed) await releaseUnusedFiles(ctx.container, scopeOf(result.entity), [box.removed])
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await trainingLog({
      result,
      labelKey: 'training.audit.outlines.fileRemove',
      fallback: 'Remove a file from a training outline',
      after: outlineSnapshot(result.entity),
      context: { attachmentId: result.file?.attachmentId ?? null },
    })),
    replayable: false,
  }),
}

registerCommand(addFileCommand)
registerCommand(removeFileCommand)
