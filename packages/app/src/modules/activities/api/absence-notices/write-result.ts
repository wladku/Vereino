// The answer of a notice write (absence notices spec *API* rows `POST`/`PUT`; #1420): the notice's id, status and
// version, and the sessions it holds after the write. Never the category or the note.
import type { AbsenceNoticeCommandResult } from '../../commands/absence-notices'

export function absenceNoticeWriteResult(result: AbsenceNoticeCommandResult) {
  return {
    id: result.entity.id,
    status: result.entity.status,
    updatedAt: result.entity.updatedAt.toISOString(),
    coveredSessions: result.coveredSessions,
    skippedStarted: result.skippedStarted.length,
  }
}
