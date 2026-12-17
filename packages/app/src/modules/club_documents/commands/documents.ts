// The document commands of `club_documents` (participation declarations spec *API* rows create, update, publish,
// archive, restore; REQ-PD01, REQ-PD02, DD-PD04, DD-PD13; #1697): only the club administrator writes (`club_admin`
// grant; route feature `club_documents.manage`). A draft is edited freely; after the first publish the kind and the
// scope are fixed. Publish freezes the draft text into the next version under the document's row lock (two parallel
// publishes give one version and one 409) and emits `club_documents.version.published`, whose subscriber reminds the
// confirmers once when the version asks again. Create, update, archive and restore are undoable from their snapshots;
// publish writes an append-only version and is not (a mistaken version is corrected by the next one).
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { GrantKind } from '@vereino/core'
import { authorizeScoped, scopeContract, trustedScopeOf, type TargetLock } from '@/modules/foundation'
import { clubDocumentsErrors } from '../api/errors'
import { ClubDocument, ClubDocumentVersion } from '../data/entities'
import {
  copyDocumentSchema,
  createDocumentSchema,
  publishDocumentSchema,
  updateDocumentSchema,
  versionedDocumentSchema,
} from '../data/validators'
import {
  BODY_MAX,
  bodySha256,
  datesProblem,
  editProblem,
  normalizeBody,
  publishProblem,
  scopeProblem,
  statusAfter,
  storedScope,
  versionAsksAgain,
  type DocumentScope,
  type DocumentStatus,
  type ScopeKind,
} from '../lib/documents'
import { clubClock, findGroups, findSections, type DocumentsScope } from '../services/directory'
import { subjectsInScope } from '../services/status'
import {
  DOCUMENT_RESOURCE_KIND,
  afterCommit,
  documentSnapshot,
  documentsLog,
  inWriteTransaction,
  type DocumentsCommandResult,
} from './shared'

const ADMIN_KINDS: readonly GrantKind[] = ['club_admin']

type DocumentSnapshot = ReturnType<typeof documentSnapshot>

function loader(ctx: CommandRuntimeContext) {
  return (em: EntityManager, id: string, lock?: TargetLock): Promise<ClubDocument | null> => {
    const scope = trustedScopeOf(ctx)
    if (!scope) return Promise.resolve(null)
    return em.findOne(ClubDocument, { id, ...scope, deletedAt: null }, lock ?? {})
  }
}

function scopeOf(row: ClubDocument): DocumentsScope {
  return { tenantId: row.tenantId, organizationId: row.organizationId }
}

function target(row: { id: string }, scope: DocumentsScope) {
  return { id: row.id, ...scope }
}

/** 404 `club_documents_scope_not_found` unless the section or group is a live one of this club. */
async function assertScopeIds(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: DocumentsScope,
  value: DocumentScope,
) {
  if (value.scopeKind === 'section') {
    const sections = await findSections(ctx.container, scope, [value.sectionId ?? ''], em)
    if (!sections.has(value.sectionId ?? '')) return clubDocumentsErrors.throw('club_documents_scope_not_found')
  }
  if (value.scopeKind === 'group') {
    const groups = await findGroups(ctx.container, scope, [value.groupId ?? ''], em)
    if (!groups.has(value.groupId ?? '')) return clubDocumentsErrors.throw('club_documents_scope_not_found')
  }
}

function invalid(field: string): Promise<never> {
  return clubDocumentsErrors.throw('club_documents_invalid', { field })
}

/** The scope after a change, checked for its shape (422) — the ids in the club are checked by `assertScopeIds`. */
async function nextScope(
  current: DocumentScope | null,
  input: { scopeKind?: ScopeKind; sectionId?: string | null; groupId?: string | null },
): Promise<DocumentScope> {
  const scopeKind = input.scopeKind ?? current?.scopeKind ?? 'club'
  const sectionId = input.sectionId !== undefined ? input.sectionId : (current?.sectionId ?? null)
  const groupId = input.groupId !== undefined ? input.groupId : (current?.groupId ?? null)
  const candidate = {
    scopeKind,
    sectionId: scopeKind === 'section' ? sectionId : null,
    groupId: scopeKind === 'group' ? groupId : null,
  }
  if (scopeProblem(candidate)) await invalid(scopeKind === 'group' ? 'groupId' : 'sectionId')
  return storedScope(candidate)
}

async function draftText(raw: string | null | undefined): Promise<string | null> {
  const text = normalizeBody(raw)
  if (text !== null && text.length > BODY_MAX) await invalid('draftBody')
  return text
}

function result(
  row: ClubDocument,
  scope: DocumentsScope,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  events: DocumentsCommandResult['events'],
): DocumentsCommandResult {
  return {
    kind: 'document',
    id: row.id,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
    scope,
    actingRole: 'club_admin',
    before,
    after,
    events,
  }
}

/** Re-authorizes an undo for the club administrator and returns the row-locked document. */
async function authorizeUndo(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<ClubDocument> {
  const em = ctx.transactionalEm
  if (!em || !id)
    throw new Error('[internal] replay needs the replay transaction and the id: ' + DOCUMENT_RESOURCE_KIND)
  const load = loader(ctx)
  const { entity } = await authorizeScoped(
    {
      input: z.object({ id: z.uuid() }),
      resourceKind: DOCUMENT_RESOURCE_KIND,
      allowedKinds: ADMIN_KINDS,
      loadTarget: (parsed, txEm, lock) => load(txEm, parsed.id, lock),
      resolveTarget: (_parsed, row, scope) => target(row as ClubDocument, scope),
    },
    { id },
    ctx,
    em,
    { mode: 'replay' },
  )
  return entity as ClubDocument
}

async function versionCount(em: EntityManager, scope: DocumentsScope, documentId: string): Promise<number> {
  return em.count(ClubDocumentVersion, { ...scope, documentId })
}

const createDocumentCommand: CommandHandler<Record<string, unknown>, DocumentsCommandResult> = {
  id: 'club_documents.documents.create',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const id = randomUUID()
    const done = await inWriteTransaction(ctx, 'club_documents.documents.create', async (em) => {
      const { parsed, tenantId, organizationId } = await authorizeScoped(
        {
          input: createDocumentSchema,
          resourceKind: DOCUMENT_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          resolveTarget: (_parsed, _entity, scope) => target({ id }, scope),
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId, organizationId }
      const value = await nextScope(null, parsed)
      await assertScopeIds(ctx, em, scope, value)
      const validFrom = parsed.validFrom ?? null
      const validUntil = parsed.validUntil ?? null
      if (datesProblem(validFrom, validUntil)) await invalid('validUntil')
      const row = em.create(ClubDocument, {
        id,
        ...scope,
        kind: parsed.kind,
        title: parsed.title,
        ...value,
        validFrom,
        validUntil,
        status: 'draft',
        draftBody: await draftText(parsed.draftBody),
      })
      em.persist(row)
      await em.flush()
      return result(row, scope, null, documentSnapshot(row), [
        { id: 'club_documents.document.created', payload: { id: row.id } },
      ])
    })
    await afterCommit(done)
    return done
  },
  buildLog: ({ result: done }) => documentsLog(done, 'club_documents.audit.documents.create', 'Add a club document'),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeUndo(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const row = await authorizeUndo(ctx, logEntry.resourceId)
    const em = ctx.transactionalEm as EntityManager
    // Only a draft nobody saw goes away: a published document keeps its versions and confirmations.
    if (row.status !== 'draft' || (await versionCount(em, scopeOf(row), row.id)) > 0) {
      return clubDocumentsErrors.throw('club_documents_wrong_status')
    }
    row.deletedAt = new Date()
    row.updatedAt = new Date()
    await em.flush()
  },
}

const updateDocumentCommand: CommandHandler<Record<string, unknown>, DocumentsCommandResult> = {
  id: 'club_documents.documents.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const load = loader(ctx)
    const done = await inWriteTransaction(ctx, 'club_documents.documents.update', async (em) => {
      const { parsed, entity, tenantId, organizationId } = await authorizeScoped(
        {
          input: updateDocumentSchema,
          resourceKind: DOCUMENT_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          loadTarget: (input, txEm, lock) => load(txEm, input.id, lock),
          resolveTarget: (_parsed, row, scope) => target(row as ClubDocument, scope),
          expectedUpdatedAt: (input) => input.updatedAt,
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId, organizationId }
      const row = entity as ClubDocument
      const before = documentSnapshot(row)
      const current: DocumentScope = {
        scopeKind: row.scopeKind,
        sectionId: row.sectionId ?? null,
        groupId: row.groupId ?? null,
      }
      const value = await nextScope(current, parsed)
      const scopeChanged =
        value.scopeKind !== current.scopeKind ||
        value.sectionId !== current.sectionId ||
        value.groupId !== current.groupId
      const kindChanged = parsed.kind !== undefined && parsed.kind !== row.kind
      const everPublished = (await versionCount(em, scope, row.id)) > 0
      if (editProblem({ status: row.status, everPublished }, { kindChanged, scopeChanged })) {
        return clubDocumentsErrors.throw('club_documents_wrong_status')
      }
      if (scopeChanged) await assertScopeIds(ctx, em, scope, value)
      const validFrom = parsed.validFrom !== undefined ? parsed.validFrom : (row.validFrom ?? null)
      const validUntil = parsed.validUntil !== undefined ? parsed.validUntil : (row.validUntil ?? null)
      if (datesProblem(validFrom, validUntil)) await invalid('validUntil')
      if (parsed.kind !== undefined) row.kind = parsed.kind
      if (parsed.title !== undefined) row.title = parsed.title
      row.scopeKind = value.scopeKind
      row.sectionId = value.sectionId
      row.groupId = value.groupId
      row.validFrom = validFrom
      row.validUntil = validUntil
      if (parsed.draftBody !== undefined) row.draftBody = await draftText(parsed.draftBody)
      row.updatedAt = new Date()
      await em.flush()
      return result(row, scope, before, documentSnapshot(row), [
        { id: 'club_documents.document.updated', payload: { id: row.id } },
      ])
    })
    await afterCommit(done)
    return done
  },
  buildLog: ({ result: done }) => documentsLog(done, 'club_documents.audit.documents.update', 'Edit a club document'),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeUndo(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const row = await authorizeUndo(ctx, logEntry.resourceId)
    const before = logEntry.snapshotBefore as DocumentSnapshot | null
    if (!before) return
    const em = ctx.transactionalEm as EntityManager
    const everPublished = (await versionCount(em, scopeOf(row), row.id)) > 0
    const scopeChanged =
      before.scopeKind !== row.scopeKind ||
      before.sectionId !== (row.sectionId ?? null) ||
      before.groupId !== (row.groupId ?? null)
    if (
      row.status !== before.status ||
      editProblem({ status: row.status, everPublished }, { kindChanged: before.kind !== row.kind, scopeChanged })
    ) {
      return clubDocumentsErrors.throw('club_documents_wrong_status')
    }
    row.kind = before.kind
    row.title = before.title
    row.scopeKind = before.scopeKind
    row.sectionId = before.sectionId
    row.groupId = before.groupId
    row.validFrom = before.validFrom
    row.validUntil = before.validUntil
    row.draftBody = before.draftBody
    row.updatedAt = new Date()
    await em.flush()
  },
}

/**
 * `club_documents.documents.copy` — "Copy for the next term" (J-PD07, DD-PD07, REQ-PD01; phase 2, #1698): a new draft
 * with the source's kind, scope and title (or a new title), the given term dates and the text of the source's current
 * version (a never-published source: its draft text). The source is left as it is; once its `valid_until` passes it
 * asks nobody. Undoable like a create: the undo removes the copy while it is still an unpublished draft.
 */
const copyDocumentCommand: CommandHandler<Record<string, unknown>, DocumentsCommandResult> = {
  id: 'club_documents.documents.copy',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const load = loader(ctx)
    const id = randomUUID()
    const done = await inWriteTransaction(ctx, 'club_documents.documents.copy', async (em) => {
      const { parsed, entity, tenantId, organizationId } = await authorizeScoped(
        {
          input: copyDocumentSchema,
          resourceKind: DOCUMENT_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          loadTarget: (input, txEm, lock) => load(txEm, input.id, lock),
          resolveTarget: (_parsed, row, scope) => target(row as ClubDocument, scope),
          lock: 'none',
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId, organizationId }
      const source = entity as ClubDocument
      const value: DocumentScope = {
        scopeKind: source.scopeKind,
        sectionId: source.sectionId ?? null,
        groupId: source.groupId ?? null,
      }
      // A section or group removed since cannot be copied into (404); the administrator picks another one.
      await assertScopeIds(ctx, em, scope, value)
      const validFrom = parsed.validFrom ?? null
      const validUntil = parsed.validUntil ?? null
      if (datesProblem(validFrom, validUntil)) await invalid('validUntil')
      const current = source.currentVersionId
        ? await em.findOne(ClubDocumentVersion, { id: source.currentVersionId, ...scope })
        : null
      const row = em.create(ClubDocument, {
        id,
        ...scope,
        kind: source.kind,
        title: parsed.title ?? current?.title ?? source.title,
        ...value,
        validFrom,
        validUntil,
        status: 'draft',
        draftBody: current ? current.body : (source.draftBody ?? null),
      })
      em.persist(row)
      await em.flush()
      return result(row, scope, null, { ...documentSnapshot(row), copiedFromId: source.id }, [
        { id: 'club_documents.document.created', payload: { id: row.id, copiedFromId: source.id } },
      ])
    })
    await afterCommit(done)
    return done
  },
  buildLog: ({ result: done }) =>
    documentsLog(done, 'club_documents.audit.documents.copy', 'Copy a club document for the next term'),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeUndo(ctx, logEntry.resourceId)
  },
  async undo(args) {
    await createDocumentCommand.undo?.(args)
  },
}

const PUBLISH_CODES = {
  wrong_status: 'club_documents_wrong_status',
  empty_body: 'club_documents_empty_body',
  body_too_long: 'club_documents_invalid',
  reason_required: 'club_documents_reason_required',
} as const

const publishDocumentCommand: CommandHandler<Record<string, unknown>, DocumentsCommandResult> = {
  id: 'club_documents.documents.publish',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const load = loader(ctx)
    const done = await inWriteTransaction(ctx, 'club_documents.documents.publish', async (em) => {
      const { parsed, entity, tenantId, organizationId } = await authorizeScoped(
        {
          input: publishDocumentSchema,
          resourceKind: DOCUMENT_RESOURCE_KIND,
          allowedKinds: ADMIN_KINDS,
          // `FOR UPDATE`: two parallel publishes produce one version and one 409 (stale `updatedAt`).
          loadTarget: (input, txEm) => load(txEm, input.id, { lockMode: LockMode.PESSIMISTIC_WRITE }),
          resolveTarget: (_parsed, row, scope) => target(row as ClubDocument, scope),
          expectedUpdatedAt: (input) => input.updatedAt,
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId, organizationId }
      const row = entity as ClubDocument
      const before = documentSnapshot(row)
      const nextNumber = (await versionCount(em, scope, row.id)) + 1
      const changeReason = parsed.changeReason?.trim() || null
      const problem = publishProblem({
        status: row.status,
        draftBody: row.draftBody ?? null,
        nextNumber,
        asksAgain: parsed.asksAgain,
        changeReason,
      })
      if (problem) {
        return clubDocumentsErrors.throw(
          PUBLISH_CODES[problem],
          problem === 'body_too_long' ? { field: 'draftBody' } : {},
        )
      }
      const now = new Date()
      const body = row.draftBody as string
      const asksAgain = versionAsksAgain(nextNumber, parsed.asksAgain)
      const grants = await scopeContract.resolve(ctx, { em })
      // The id is set here, not by the column default at flush: `currentVersionId` and the result need it now.
      const version = em.create(ClubDocumentVersion, {
        id: randomUUID(),
        ...scope,
        documentId: row.id,
        number: nextNumber,
        title: row.title,
        body,
        bodySha256: bodySha256(body),
        asksAgain,
        changeReason: asksAgain ? null : changeReason,
        publishedAt: now,
        publishedByPersonId: grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null,
      })
      em.persist(version)
      row.status = 'published' satisfies DocumentStatus
      row.currentVersionId = version.id
      row.draftBody = null
      row.updatedAt = now
      await em.flush()
      const { today } = await clubClock(ctx.container, scope, now, em)
      const askedCount = asksAgain ? (await subjectsInScope(ctx.container, scope, row, today, em)).size : 0
      return {
        ...result(row, scope, before, documentSnapshot(row), [
          {
            id: 'club_documents.version.published',
            payload: { documentId: row.id, versionId: version.id, asksAgain },
          },
        ]),
        version: { id: version.id, number: version.number, askedCount },
      }
    })
    await afterCommit(done)
    return done
  },
  buildLog: ({ result: done }) =>
    documentsLog(done, 'club_documents.audit.documents.publish', 'Publish a club document version'),
}

function statusCommand(action: 'archive' | 'restore'): CommandHandler<Record<string, unknown>, DocumentsCommandResult> {
  const id = `club_documents.documents.${action}`
  const event = action === 'archive' ? 'club_documents.document.archived' : 'club_documents.document.restored'
  return {
    id,
    isUndoable: true,
    atomicReplay: true,
    async execute(rawInput, ctx) {
      const load = loader(ctx)
      const done = await inWriteTransaction(ctx, id, async (em) => {
        const { entity, tenantId, organizationId } = await authorizeScoped(
          {
            input: versionedDocumentSchema,
            resourceKind: DOCUMENT_RESOURCE_KIND,
            allowedKinds: ADMIN_KINDS,
            loadTarget: (input, txEm, lock) => load(txEm, input.id, lock),
            resolveTarget: (_parsed, row, scope) => target(row as ClubDocument, scope),
            expectedUpdatedAt: (input) => input.updatedAt,
          },
          rawInput,
          ctx,
          em,
        )
        const scope = { tenantId, organizationId }
        const row = entity as ClubDocument
        const next = statusAfter(action, row.status)
        if (!next) return clubDocumentsErrors.throw('club_documents_wrong_status')
        const before = documentSnapshot(row)
        row.status = next
        row.updatedAt = new Date()
        await em.flush()
        return result(row, scope, before, documentSnapshot(row), [{ id: event, payload: { id: row.id } }])
      })
      await afterCommit(done)
      return done
    },
    buildLog: ({ result: done }) =>
      documentsLog(
        done,
        `club_documents.audit.documents.${action}`,
        action === 'archive' ? 'Archive a club document' : 'Restore a club document',
      ),
    async authorizeReplay({ ctx, logEntry }) {
      await authorizeUndo(ctx, logEntry.resourceId)
    },
    async undo({ ctx, logEntry }) {
      const row = await authorizeUndo(ctx, logEntry.resourceId)
      const back = statusAfter(action === 'archive' ? 'restore' : 'archive', row.status)
      if (!back) return clubDocumentsErrors.throw('club_documents_wrong_status')
      row.status = back
      row.updatedAt = new Date()
      await ctx.transactionalEm?.flush()
    },
  }
}

registerCommand(createDocumentCommand)
registerCommand(copyDocumentCommand)
registerCommand(updateDocumentCommand)
registerCommand(publishDocumentCommand)
registerCommand(statusCommand('archive'))
registerCommand(statusCommand('restore'))
