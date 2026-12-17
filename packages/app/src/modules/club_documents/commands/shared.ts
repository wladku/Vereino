// Shared pieces of the `club_documents` commands (participation declarations spec *API, Command, and Error Contracts*;
// #1697): the write transaction, the trusted scope, the caller's grants and person, the audit entry and the events
// after the commit. `authorizeScoped` parses the input, checks the trusted scope and the lock token; who may act on a
// record is decided by grants (club_admin, self, guardianship) and the age rule — never a role name.
import { UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { trustedScopeOf } from '@/modules/foundation'
import { clubDocumentsErrors } from '../api/errors'
import type { ClubDocument } from '../data/entities'
import { emitClubDocumentsEvent, type ClubDocumentsEventId } from '../events'
import type { DocumentsScope } from '../services/directory'

export const DOCUMENT_RESOURCE_KIND = 'club_documents.document'
export const CONFIRMATION_RESOURCE_KIND = 'club_documents.confirmation'

/** Runs `phase` in one write transaction (the replay transaction when the command bus provides one). */
export async function inWriteTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
  onUniqueViolation?: () => Promise<T>,
): Promise<T> {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  try {
    await withAtomicFlush(
      em,
      [
        async () => {
          box.value = await phase(em)
        },
      ],
      { transaction: true, label },
    )
  } catch (error: unknown) {
    // Two parallel publishes of one document meet the version number's unique index: the second answers 409.
    if (error instanceof UniqueConstraintViolationException) {
      if (onUniqueViolation) return onUniqueViolation()
      return clubDocumentsErrors.throw('club_documents_wrong_status')
    }
    throw error
  }
  if (!('value' in box)) throw new Error('[internal] the write transaction produced no result: ' + label)
  return box.value as T
}

/** The trusted scope of the command, or 404 (an unscoped caller never reaches document data). */
export async function documentsScope(ctx: CommandRuntimeContext): Promise<DocumentsScope> {
  const scope = trustedScopeOf(ctx)
  if (!scope) return clubDocumentsErrors.throw('club_documents_not_found')
  return scope
}

/**
 * The document as the audit log keeps it: ids, kind, title, scope, status, dates and the draft text (a club text, not
 * personal data; the undo of an edit writes it back). Never a version's text or a person.
 */
export function documentSnapshot(row: ClubDocument) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    scopeKind: row.scopeKind,
    sectionId: row.sectionId ?? null,
    groupId: row.groupId ?? null,
    validFrom: row.validFrom ?? null,
    validUntil: row.validUntil ?? null,
    status: row.status,
    currentVersionId: row.currentVersionId ?? null,
    draftBody: row.draftBody ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export type DocumentsCommandResult = {
  kind: 'document' | 'confirmation'
  id: string
  status: string
  updatedAt: string
  scope: DocumentsScope
  actingRole: ActingRole
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  events: Array<{ id: ClubDocumentsEventId; payload: Record<string, unknown> }>
  /** Publish: the new version. */
  version?: { id: string; number: number; askedCount: number }
  /** Confirm: one entry per subject, and the subjects skipped. */
  confirmations?: Array<{ subjectPersonId: string; confirmationId: string; created: boolean }>
  skipped?: Array<{ subjectPersonId: string; reason: string }>
}

/** After the commit: the events (ids only). */
export async function afterCommit(result: DocumentsCommandResult): Promise<void> {
  for (const event of result.events) {
    await emitClubDocumentsEvent(event.id, { ...event.payload, ...result.scope }, { persistent: true, ...result.scope })
  }
}

const RESOURCE_KINDS: Record<DocumentsCommandResult['kind'], string> = {
  document: DOCUMENT_RESOURCE_KIND,
  confirmation: CONFIRMATION_RESOURCE_KIND,
}

/**
 * The audit entry. `replayable: false`: the input of a document write carries the club's text, which may hold what an
 * administrator typed by mistake, so the command bus keeps no raw input (lesson
 * `command-input-with-secrets-is-not-replayable`); the undo works from the snapshots.
 */
export async function documentsLog(result: DocumentsCommandResult, labelKey: string, fallback: string) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(labelKey, fallback),
    resourceKind: RESOURCE_KINDS[result.kind],
    resourceId: result.id,
    tenantId: result.scope.tenantId,
    organizationId: result.scope.organizationId,
    snapshotBefore: result.before,
    snapshotAfter: result.after,
    context: { actingRole: result.actingRole },
    replayable: false,
  }
}
