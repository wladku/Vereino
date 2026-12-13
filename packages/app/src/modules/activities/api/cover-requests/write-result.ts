// The response of every cover request write (#1581): the request's new state and the session's coach after it.
import type { CoverRequestCommandResult } from '../../commands/cover-requests'

export function coverRequestWriteResult(result: CoverRequestCommandResult) {
  return {
    ok: true as const,
    id: result.entity.id,
    occurrenceId: result.entity.occurrenceId,
    status: result.entity.status,
    acceptedByPersonId: result.entity.acceptedByPersonId ?? null,
    coachPersonId: result.occurrence.coachPersonId ?? null,
    substitutionEntryId: result.entity.substitutionEntryId ?? null,
    updatedAt: result.entity.updatedAt.toISOString(),
    actingRole: result.actingRole,
  }
}
