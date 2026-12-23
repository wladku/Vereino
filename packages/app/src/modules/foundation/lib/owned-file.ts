// The read of a file a Vereino module owns (Open Mercato 0.11.0, #1930). Since 0.11.0 the platform's
// `attachmentService.readScoped` also authorizes the caller on the file's owner record, through an access resolver or a
// platform ACL entry; Vereino's owner entities have neither, so every read by a club user (and every public read)
// failed. A Vereino module authorizes the caller on its own record first (its grants, its published flag) and then reads
// the bytes with `readScopedForOwner`: the module's own record names the attachment, its owner, assignment and private
// partition, and the read is pinned to the record's tenant and organization. Never pass an id or owner taken from the
// request.

/** The tenant and organization of the module record that owns the file (from the record, never the request). */
export type OwnedFileScope = { tenantId: string; organizationId: string }

/** The file as the owning module's record names it; the partition is always named (a Vereino private partition). */
export type OwnedFileRef = {
  attachmentId: string
  expectedOwner: { entityId: string; recordId: string }
  expectedAssignment?: { type: string; id: string }
  expectedPartitionCode: string
  forceDownload?: boolean
  /** A resized rendition of a raster image instead of the stored bytes (the platform image pipeline). */
  rendition?: { width?: number; height?: number; cropType?: 'cover' | 'contain' }
}

/** The part of the platform `attachmentService` this read uses (`readScopedForOwner` is optional in its type). */
export type OwnedFileReader<TResult> = {
  readScopedForOwner?: (input: OwnedFileRef & OwnedFileScope) => Promise<TResult>
}

/** Thrown when the installed attachment service cannot read owned files; callers treat it as "file not available". */
export class OwnedFileReadUnavailableError extends Error {
  constructor() {
    super('[internal] attachmentService.readScopedForOwner is not available')
    this.name = 'OwnedFileReadUnavailableError'
  }
}

/** Reads the bytes of a file the calling module owns, after the module authorized the caller on its own record. */
export async function readOwnedFile<TResult>(
  service: OwnedFileReader<TResult>,
  scope: OwnedFileScope,
  ref: OwnedFileRef,
): Promise<TResult> {
  if (typeof service.readScopedForOwner !== 'function') throw new OwnedFileReadUnavailableError()
  return service.readScopedForOwner({ ...ref, tenantId: scope.tenantId, organizationId: scope.organizationId })
}
