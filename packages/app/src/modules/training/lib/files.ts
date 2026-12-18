// The files of a whole outline (training outline attachments spec DD-OA01, DD-OA03, BR-OA1; REQ-OA01; #1732): a PDF up
// to 10 MB or a photo of a paper outline (JPEG, PNG or WebP up to 5 MB), read from the bytes, at most 5 per outline and
// counted apart from the 12 exercise images. The list lives in `training_outlines.files` as
// `{ attachmentId, ownerOutlineId, kind, fileName, size, addedAt }`; the bytes live in the platform `attachments` module
// exactly like the exercise images (`lib/images.ts`). Framework-free.
import { checkFileBytes, type FileFormat, type FileProblem } from '@vereino/core'
import { z } from 'zod'
import { OUTLINE_IMAGE_MAX_BYTES } from './images'
import { OUTLINE_LIMITS, OUTLINE_PARTS, type OutlineImageRef, type OutlineParts } from './outline'

export const OUTLINE_FILE_KINDS = ['pdf', 'photo'] as const
export type OutlineFileKind = (typeof OUTLINE_FILE_KINDS)[number]

export const OUTLINE_FILE_LIMITS = {
  /** BR-OA1. */
  count: 5,
  /** The section materials' PDF limit (`club_core` `MATERIAL_MAX_BYTES`). */
  pdfBytes: 10 * 1024 * 1024,
  /** The exercise images' limit. */
  photoBytes: OUTLINE_IMAGE_MAX_BYTES,
  fileName: 200,
} as const

export const OUTLINE_FILE_FORMATS: readonly FileFormat[] = ['pdf', 'jpeg', 'png', 'webp']

/** The `accept` attribute of a file input that picks an outline file. */
export const OUTLINE_FILE_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp'

export type OutlineFileRef = OutlineImageRef & {
  kind: OutlineFileKind
  fileName: string
  size: number
  /** ISO time of the upload. */
  addedAt: string
}

export const outlineFileRefSchema = z
  .object({
    attachmentId: z.uuid(),
    ownerOutlineId: z.uuid(),
    kind: z.enum(OUTLINE_FILE_KINDS),
    fileName: z.string().min(1).max(OUTLINE_FILE_LIMITS.fileName),
    size: z.number().int().min(1),
    addedAt: z.string().min(1),
  })
  .strict()

export const outlineFilesSchema = z.array(outlineFileRefSchema).max(OUTLINE_FILE_LIMITS.count)

/** The files as stored, read defensively: a list that is not valid reads as none, never as an error. */
export function readFiles(value: unknown): OutlineFileRef[] {
  const parsed = outlineFilesSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}

/** How many files a stored value lists; a list read as JSON text (a raw query row) counts the same. */
export function fileCountOf(value: unknown): number {
  if (typeof value !== 'string') return readFiles(value).length
  try {
    return readFiles(JSON.parse(value)).length
  } catch {
    return 0
  }
}

/** The kind of a file of `format`: a PDF, or a photo for the image formats. */
export function fileKindOf(format: FileFormat): OutlineFileKind {
  return format === 'pdf' ? 'pdf' : 'photo'
}

export type OutlineFileCheck =
  | { ok: true; format: FileFormat; kind: OutlineFileKind; mimeType: string; size: number }
  | { ok: false; problem: FileProblem }

/** An uploaded outline file, by its bytes: a PDF up to 10 MB or a photo up to 5 MB (DD-OA03). */
export function checkOutlineFile(bytes: Uint8Array): OutlineFileCheck {
  const checked = checkFileBytes(bytes, OUTLINE_FILE_FORMATS, OUTLINE_FILE_LIMITS.pdfBytes)
  if (!checked.ok) return checked
  const kind = fileKindOf(checked.file.format)
  if (kind === 'photo' && checked.file.size > OUTLINE_FILE_LIMITS.photoBytes) return { ok: false, problem: 'too_large' }
  return { ok: true, format: checked.file.format, kind, mimeType: checked.file.mimeType, size: checked.file.size }
}

/** Whether one more file fits on the outline (BR-OA1). */
export function fileFits(files: readonly OutlineFileRef[]): boolean {
  return files.length < OUTLINE_FILE_LIMITS.count
}

/** The stored file name, cut to the column's limit with its extension kept. */
export function clampFileName(name: string): string {
  if (name.length <= OUTLINE_FILE_LIMITS.fileName) return name
  const dot = name.lastIndexOf('.')
  const extension = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : ''
  return name.slice(0, OUTLINE_FILE_LIMITS.fileName - extension.length) + extension
}

/** The files with `file` appended. */
export function withFile(files: readonly OutlineFileRef[], file: OutlineFileRef): OutlineFileRef[] {
  return [...files, file]
}

/** The files without `attachmentId`. */
export function withoutFile(files: readonly OutlineFileRef[], attachmentId: string): OutlineFileRef[] {
  return files.filter((file) => file.attachmentId !== attachmentId)
}

/** The file `attachmentId` of the list, or null. */
export function findFile(files: readonly OutlineFileRef[], attachmentId: string): OutlineFileRef | null {
  return files.find((file) => file.attachmentId === attachmentId) ?? null
}

/** A file-only outline (derived, DD-OA06): no exercise in any part and at least one file. */
export function isFileOnly(parts: OutlineParts, files: readonly unknown[]): boolean {
  return files.length > 0 && OUTLINE_PARTS.every((part) => parts[part].length === 0)
}

/** The authenticated route of one file of an outline. */
export function outlineFileUrl(outlineId: string, attachmentId: string): string {
  return `/api/training/outlines/${encodeURIComponent(outlineId)}/files/${encodeURIComponent(attachmentId)}`
}

/** A file as the outline read returns it (no owner id, no upload time): what a client needs to list and open it. */
export type OutlineFileView = {
  attachmentId: string
  kind: OutlineFileKind
  fileName: string
  size: number
  url: string
}

export function outlineFileViews(outlineId: string, files: readonly OutlineFileRef[]): OutlineFileView[] {
  return files.map((file) => ({
    attachmentId: file.attachmentId,
    kind: file.kind,
    fileName: file.fileName,
    size: file.size,
    url: outlineFileUrl(outlineId, file.attachmentId),
  }))
}

/** A size for people: bytes below 1 KB, KB below 1 MB, else MB with one decimal (the unit is translated by the caller). */
export function fileSizeParts(size: number): { value: string; unit: 'B' | 'KB' | 'MB' } {
  if (size < 1024) return { value: String(size), unit: 'B' }
  if (size < 1024 * 1024) return { value: String(Math.round(size / 1024)), unit: 'KB' }
  return { value: (size / (1024 * 1024)).toFixed(1), unit: 'MB' }
}

/** The length of a file-only outline when the coach gives none and its session's length is unknown (DD-OA05). */
export const FILE_OUTLINE_DEFAULT_MINUTES = 60

/**
 * The topic of a file-only outline whose coach left it empty (DD-OA05; #1733): the file's name without its extension,
 * cut to the topic's limit, padded to the topic's minimum with `word` (the translated "Outline").
 */
export function topicFromFileName(fileName: string, word: string): string {
  const dot = fileName.lastIndexOf('.')
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName).replace(/\s+/g, ' ').trim()
  const cut = base.slice(0, OUTLINE_LIMITS.topic.max).trim()
  if (cut.length >= OUTLINE_LIMITS.topic.min) return cut
  return (cut ? `${cut} ${word}` : word).slice(0, OUTLINE_LIMITS.topic.max)
}

/**
 * The prefilled length of a file-only outline (DD-OA05): the session's length in minutes, held within the outline's
 * duration limits, else {@link FILE_OUTLINE_DEFAULT_MINUTES}.
 */
export function sessionLengthMinutes(session: { startAt: string; endAt: string } | null | undefined): number {
  if (!session) return FILE_OUTLINE_DEFAULT_MINUTES
  const minutes = Math.round((Date.parse(session.endAt) - Date.parse(session.startAt)) / 60_000)
  if (!Number.isFinite(minutes)) return FILE_OUTLINE_DEFAULT_MINUTES
  return Math.min(OUTLINE_LIMITS.duration.max, Math.max(OUTLINE_LIMITS.duration.min, minutes))
}
