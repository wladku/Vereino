// The retry of a picture's bytes release (#1052; event photos spec DD-I12, retention rule R25). A deleted picture's
// row goes in the command's transaction and its stored file is released after the commit; when that release fails (or
// the process stops between the two), the file is still stored under the picture as its owner while no picture row
// names it. The attachment row itself is the record of the pending release (attachment id, tenant and organization),
// so the daily `activities:release-picture-files` job finds such files and releases them again until it succeeds.

/** Files younger than this are left alone: an upload in flight stores its file before the picture row commits. */
export const PICTURE_RELEASE_GRACE_MS = 60 * 60 * 1000

/** A stored file owned by a picture (`recordId` is the picture id). */
export type PictureFileCandidate = { attachmentId: string; recordId: string; createdAt: Date }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The distinct owner ids that can name a picture row (a uuid); the others are never looked up nor released. */
export function pictureIdsOf(candidates: readonly PictureFileCandidate[]): string[] {
  return [...new Set(candidates.map((file) => file.recordId).filter((id) => UUID.test(id)))]
}

/**
 * The files to release again: those whose owner is a picture id (a uuid) with no row any more (`pictureIds` holds every
 * existing picture row, live or soft-deleted) and which were stored at least the grace period before `now`. Sorted by
 * attachment id, so a run is repeatable.
 */
export function unreleasedPictureFiles(
  candidates: readonly PictureFileCandidate[],
  pictureIds: ReadonlySet<string>,
  now: Date,
): { id: string; attachmentId: string }[] {
  const cutoff = now.getTime() - PICTURE_RELEASE_GRACE_MS
  return candidates
    .filter((file) => UUID.test(file.recordId) && !pictureIds.has(file.recordId) && file.createdAt.getTime() <= cutoff)
    .map((file) => ({ id: file.recordId, attachmentId: file.attachmentId }))
    .sort((a, b) => a.attachmentId.localeCompare(b.attachmentId))
}
