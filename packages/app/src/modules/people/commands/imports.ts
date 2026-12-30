// `people.imports.create|decide_row|decide_all|commit|cancel` (club spec REQ-036, DD-38, API table; #28): the club administrator
// uploads a CSV or XLSX of families with a column mapping, sees every row classified, decides the doubtful rows and
// commits. The file goes to the private `attachments` partition (owner `people:person_import`, its own assignment);
// the rows are staged in `people_import_rows` with their values as encrypted JSON. The commit re-plans the rows
// against the club as it is then (so a person created meanwhile is matched, not duplicated) and runs the existing
// `people.persons.create|update` and `people.guardianships.create` commands inside one transaction, so their
// validation, encryption and audit entries apply and either the whole import is written or nothing; their events
// and index updates are emitted after that transaction commits. The same file imported again finds every identified
// person and creates nothing.
//
// Group memberships (D-026, #65): when `groups` registers the optional `groups.membershipImporter` hook, the commit
// resolves each row's group name (exactly one live, active group of the club, trimmed and case-insensitive) and runs
// `groups.memberships.create` for the row's participant in the same transaction; a name that matches no group or more
// than one leaves the row waiting with that reason. A committed import with waiting rows can be committed again: the
// re-run processes only those rows and writes nothing else. Without waiting rows, or without the hook, a committed
// import answers 409 as before.
//
// Progress (foundation spec AC-F08, TEST-F08; #585): the first commit writes its rows inside a platform
// `ProgressService` job (`services/import-progress.ts`), advanced per row and completed after the transaction commits;
// a progress service that does not answer refuses the commit with 503 `import_progress_unavailable` and leaves the
// import `previewed`, and a rolled-back commit fails its job. The membership re-run writes no rows and has no job.
//
// `create` is not undoable (the bytes are not in the stored input; `cancel` is the compensating action), `commit`
// is not undoable as a whole (each person and guardianship it wrote has its own undoable entry); `decide_row`,
// `decide_all` (#1796: one decision for every waiting row) and `cancel` are undoable while the import is still open.
//
// `undo` (#2102; gap analysis round 4, P49) takes a committed import back as a whole, in one transaction: the group
// memberships it created go through `groups.memberships.delete` (the `groups.membershipImporter` hook, nested), the
// family links it created and the persons it created are soft-deleted, and the import becomes `undone`. Persons it
// only matched or updated are never deleted, and their updates stay. Refused with 409 `import_undo_blocked` and the
// reasons (by row and person id, never a name) while a created person has an account, a role, a departure request, a
// family link or consent outside the import, another import wrote them, a membership of the import was used, or another
// module reports history; one reason stops everything and nothing changes. Not undoable: the file is imported again.
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AttachmentService } from '@open-mercato/core/modules/attachments'
import {
  registerCommand,
  type CommandBus,
  type CommandHandler,
  type CommandRuntimeContext,
} from '@open-mercato/shared/lib/commands'
import { emitCrudSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole, ImportFormat, ImportSheet, ScopeTarget } from '@vereino/core'
import {
  authorizeScoped,
  foundationErrors,
  holdClubImportSlot,
  scopeDenialCode,
  trustedScopeOf,
  type TargetLock,
} from '@/modules/foundation'
import { peopleErrors } from '../api/errors'
import { Person, PersonImport, PersonImportRow, type ImportRowResult, type ImportSummary } from '../data/entities'
import {
  importActionSchema,
  importBulkDecisionSchema,
  importCreateSchema,
  importDecisionSchema,
  importRowRefSchema,
} from '../data/validators'
import { emitPeopleEvent } from '../events'
import { planBulkDecision, type ImportBulkAction } from '../lib/import-bulk-decisions'
import { checkMapping, type ImportMapping } from '../lib/import-mapping'
import { UNDO_REASONS_LIMIT, undoReasons, undoTargets } from '../lib/import-undo'
import {
  GROUPS_NOT_ENABLED,
  MEMBERSHIP_WAITING_STATUSES,
  classificationCounts,
  membershipStatusOf,
  membershipSummary,
  normalizeImportRow,
  planImport,
  type ExistingDirectory,
  type ImportDecision,
  type NormalizedImportRow,
  type PersonRef,
  type RowPlan,
} from '../lib/import-rules'
import { clubToday } from '../services/club-clock'
import { loadImportDirectory } from '../services/import-directory'
import { importPossibleMatches } from '../services/import-possible-matches'
import { lockUndoSubjects, undoFacts } from '../services/import-undo'
import { startImportCommitJob, type ImportCommitJob } from '../services/import-progress'
import {
  membershipImporter,
  type ImportMembershipItem,
  type ImportMembershipRemoval,
  type MembershipImporter,
} from '../services/membership-importer'
import type { GuardianshipCommandResult } from './guardianships'
import type { PersonCommandResult } from './persons'
import { actorPersonId, guardianshipEvents, inWriteTransaction, personEvents, personIndexer } from './shared'

export const IMPORT_RESOURCE_KIND = 'people.import'
export const IMPORT_ROW_RESOURCE_KIND = 'people.import_row'
/**
 * Attachment owner of an import file. The platform's upload adds the owner as the file's only assignment, so
 * `releaseScoped` (the purge) names that one assignment; an extra assignment would make the release refuse (409).
 */
export const IMPORT_FILE_OWNER_ENTITY = 'people:person_import'
/** The platform's private partition; the import routes require `people.manage` and `people.pesel.view`. */
export const IMPORT_PARTITION = 'privateAttachments'
const MANAGE_KINDS = ['club_admin'] as const

const FORMAT_MIME_TYPES: Record<ImportFormat, string> = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

/** Where the route hands the read file to the command (never part of the stored command input). */
const IMPORT_UPLOAD_CONTEXT = Symbol.for('vereino.people.import_upload')

export type ImportUpload = { buffer: Buffer; format: ImportFormat; sheet: ImportSheet }

type UploadContext = CommandRuntimeContext & { [IMPORT_UPLOAD_CONTEXT]?: ImportUpload }

export function withImportUpload(ctx: CommandRuntimeContext, upload: ImportUpload): CommandRuntimeContext {
  return Object.assign(ctx, { [IMPORT_UPLOAD_CONTEXT]: upload })
}

function uploadOf(ctx: CommandRuntimeContext): ImportUpload {
  const upload = (ctx as UploadContext)[IMPORT_UPLOAD_CONTEXT]
  if (!upload) throw new CrudHttpError(400, { error: 'File is required' })
  return upload
}

export function attachmentServiceOf(ctx: { container: CommandRuntimeContext['container'] }): AttachmentService {
  if (!ctx.container.hasRegistration('attachmentService')) {
    throw new CrudHttpError(503, { error: 'Attachment service is unavailable' })
  }
  return ctx.container.resolve<AttachmentService>('attachmentService')
}

type ClubScope = { tenantId: string; organizationId: string }

function importTarget(row: { id: string; tenantId: string; organizationId: string }): ScopeTarget {
  return { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId }
}

/** The stored values of a staged row (decrypted by the caller). */
export function storedRow(row: Pick<PersonImportRow, 'raw' | 'rowNo'>): NormalizedImportRow {
  if (!row.raw) return { rowNo: row.rowNo, persons: {}, group: null, error: null }
  return JSON.parse(row.raw) as NormalizedImportRow
}

function storedMapping(record: PersonImport): ImportMapping {
  return record.mapping.fields
}

async function loadImportLocked(
  em: EntityManager,
  ctx: CommandRuntimeContext,
  id: string,
  lock: TargetLock | undefined,
): Promise<PersonImport | null> {
  const scope = trustedScopeOf(ctx)
  if (!scope) return null
  return em.findOne(PersonImport, { id, ...scope, deletedAt: null }, lock)
}

/** 409 for an import that is no longer open. */
async function assertOpen(record: PersonImport): Promise<void> {
  if (record.status === 'committed') await peopleErrors.throw('import_already_committed')
  if (record.status === 'cancelled') await peopleErrors.throw('import_cancelled')
  if (record.status === 'undone') await peopleErrors.throw('import_undone')
}

export type ImportCommandResult = { record: PersonImport; actingRole: ActingRole }

function importSnapshot(record: PersonImport) {
  return {
    id: record.id,
    tenantId: record.tenantId,
    organizationId: record.organizationId,
    status: record.status,
    fileFormat: record.fileFormat,
    rowCount: record.rowCount,
    summary: record.summary,
    committedAt: record.committedAt?.toISOString() ?? null,
    cancelledAt: record.cancelledAt?.toISOString() ?? null,
  }
}

async function importLog(result: ImportCommandResult, labelKey: string, fallback: string, extra = {}) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(labelKey, fallback),
    resourceKind: IMPORT_RESOURCE_KIND,
    resourceId: result.record.id,
    tenantId: result.record.tenantId,
    organizationId: result.record.organizationId,
    snapshotAfter: importSnapshot(result.record),
    context: { actingRole: result.actingRole, ...extra },
  }
}

// --- create ------------------------------------------------------------------------------------------------------

const createImportCommand: CommandHandler<Record<string, unknown>, ImportCommandResult> = {
  id: 'people.imports.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const upload = uploadOf(ctx)
    const id = randomUUID()
    const authorized = await inWriteTransaction(ctx, 'people.imports.create.check', (em) =>
      authorizeScoped(
        {
          input: importCreateSchema,
          resourceKind: IMPORT_RESOURCE_KIND,
          allowedKinds: MANAGE_KINDS,
          resolveTarget: (_parsed, _entity, scope) => ({ id, ...scope }),
        },
        rawInput,
        ctx,
        em,
      ),
    )
    const createdBy = actorPersonId(authorized.scope)
    if (!createdBy) return foundationErrors.throw(scopeDenialCode(authorized.scope))
    const mapping = authorized.parsed.mapping as ImportMapping
    const { header, rows: sheetRows, date1904 } = upload.sheet
    const check = checkMapping(mapping, header.length)
    if (!check.ok) return peopleErrors.throw('import_mapping_invalid', { problem: check.problem, field: check.field })
    if (sheetRows.length === 0) return peopleErrors.throw('import_mapping_invalid', { problem: 'empty' })

    const scope: ClubScope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
    const today = await clubToday(ctx.container, scope)
    const options = { header, mapping, date1904, today }
    const rows = sheetRows.map((row) => normalizeImportRow(row, options))
    const readEm = ctx.container.resolve<EntityManager>('em').fork()
    const directory = await loadImportDirectory(readEm, scope, rows, [], today)
    const plans = planImport(rows, directory, new Map(), options)
    const byRowNo = new Map(rows.map((row) => [row.rowNo, row]))

    const box: { record?: PersonImport } = {}
    await attachmentServiceOf(ctx).createScoped({
      ...scope,
      entityId: IMPORT_FILE_OWNER_ENTITY,
      recordId: id,
      partitionCode: IMPORT_PARTITION,
      fileName: `people-import.${upload.format}`,
      declaredMimeType: FORMAT_MIME_TYPES[upload.format],
      buffer: upload.buffer,
      persistLink: async (tx, attachmentId) => {
        const record = tx.create(PersonImport, {
          id,
          ...scope,
          fileAttachmentId: attachmentId,
          fileFormat: upload.format,
          mapping: { header, fields: mapping, date1904 },
          status: 'previewed',
          rowCount: rows.length,
          createdByPersonId: createdBy,
          summary: classificationCounts(plans),
        })
        tx.persist(record)
        for (const plan of plans) {
          tx.persist(
            tx.create(PersonImportRow, {
              ...scope,
              importId: id,
              rowNo: plan.rowNo,
              raw: JSON.stringify(byRowNo.get(plan.rowNo)),
              classification: plan.classification,
              matchedPersonId: plan.matchedPersonId,
              errorCode: plan.errorCode,
              errorColumn: plan.errorColumn,
              reviewReason: plan.reviewReason,
            }),
          )
        }
        await tx.flush()
        box.record = record
      },
    })
    if (!box.record) throw new Error('[internal] the import upload produced no record')
    return { record: box.record, actingRole: authorized.actingRole }
  },
  buildLog: ({ result }) => importLog(result, 'people.audit.imports.create', 'Upload a people import'),
}

// --- decide_row --------------------------------------------------------------------------------------------------

export type ImportRowDecisionSnapshot = {
  id: string
  importId: string
  tenantId: string
  organizationId: string
  decision: PersonImportRow['decision'] | null
  decisionPersonId: string | null
}

export type ImportRowCommandResult = {
  row: PersonImportRow
  actingRole: ActingRole
  before: ImportRowDecisionSnapshot
}

function decisionSnapshot(row: PersonImportRow): ImportRowDecisionSnapshot {
  return {
    id: row.id,
    importId: row.importId,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    decision: row.decision ?? null,
    decisionPersonId: row.decisionPersonId ?? null,
  }
}

/** Locks the import first, then the row (the order `commit` takes too), and returns the open row. */
async function loadRowLocked(
  em: EntityManager,
  ctx: CommandRuntimeContext,
  importId: string,
  rowId: string,
  lock: TargetLock,
): Promise<PersonImportRow | null> {
  const record = await loadImportLocked(em, ctx, importId, lock)
  if (!record) return null
  await assertOpen(record)
  return em.findOne(
    PersonImportRow,
    { id: rowId, importId, tenantId: record.tenantId, organizationId: record.organizationId },
    lock,
  )
}

/** Which decisions a row allows: a `review` row any; an identified row only `skip`; an `error` row none. */
async function assertDecisionAllowed(row: PersonImportRow, action: ImportDecision['action']): Promise<void> {
  const allowed = row.classification === 'review' || (row.classification !== 'error' && action === 'skip')
  if (!allowed) await peopleErrors.throw('import_decision_invalid')
}

const decideRowCommand: CommandHandler<Record<string, unknown>, ImportRowCommandResult> = {
  id: 'people.imports.decide_row',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'people.imports.decide_row', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: importDecisionSchema,
          resourceKind: IMPORT_ROW_RESOURCE_KIND,
          allowedKinds: MANAGE_KINDS,
          loadTarget: (parsed, txEm, lock) => loadRowLocked(txEm, ctx, parsed.importId, parsed.rowId, lock),
          resolveTarget: (_parsed, row) => importTarget(row as PersonImportRow),
        },
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as PersonImportRow
      const { action, personId } = authorized.parsed
      await assertDecisionAllowed(row, action)
      if (action === 'match') {
        const person = await em.findOne(
          Person,
          { id: personId, tenantId: row.tenantId, organizationId: row.organizationId, deletedAt: null },
          { fields: ['id'] },
        )
        if (!person) await peopleErrors.throw('import_person_not_found')
      }
      const before = decisionSnapshot(row)
      row.decision = action
      row.decisionPersonId = action === 'match' ? (personId ?? null) : null
      row.updatedAt = new Date()
      return { row, actingRole: authorized.actingRole, before }
    })
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.imports.decide_row', 'Decide an import row'),
      resourceKind: IMPORT_ROW_RESOURCE_KIND,
      resourceId: result.row.id,
      tenantId: result.row.tenantId,
      organizationId: result.row.organizationId,
      parentResourceKind: IMPORT_RESOURCE_KIND,
      parentResourceId: result.row.importId,
      snapshotBefore: result.before,
      snapshotAfter: decisionSnapshot(result.row),
      context: { actingRole: result.actingRole, rowNo: result.row.rowNo },
    }
  },
  async authorizeReplay({ ctx, logEntry }) {
    await replayRow(ctx, logEntry.snapshotBefore as ImportRowDecisionSnapshot | null | undefined)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as ImportRowDecisionSnapshot | null | undefined
    const row = await replayRow(ctx, before)
    row.decision = before?.decision ?? null
    row.decisionPersonId = before?.decisionPersonId ?? null
    row.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
  },
}

/** Undo of a decision: the import must still be open (409 otherwise) and the caller still its administrator. */
async function replayRow(
  ctx: CommandRuntimeContext,
  before: ImportRowDecisionSnapshot | null | undefined,
): Promise<PersonImportRow> {
  const em = ctx.transactionalEm
  if (!em || !before?.id) throw new Error('[internal] import row replay needs the replay transaction and the snapshot')
  const { entity } = await authorizeScoped(
    {
      input: importRowRefSchema,
      resourceKind: IMPORT_ROW_RESOURCE_KIND,
      allowedKinds: MANAGE_KINDS,
      loadTarget: (parsed, txEm, lock) => loadRowLocked(txEm, ctx, parsed.importId, parsed.rowId, lock),
      resolveTarget: (_parsed, row) => importTarget(row as PersonImportRow),
    },
    { importId: before.importId, rowId: before.id },
    ctx,
    em,
    { mode: 'replay' },
  )
  return entity as PersonImportRow
}

// --- decide_all --------------------------------------------------------------------------------------------------

/** What a bulk decision changed (the undo resets exactly these rows; every one waited for a decision before). */
export type ImportBulkDecisionSnapshot = { importId: string; action: ImportBulkAction; rowIds: string[] }

export type ImportBulkDecisionResult = ImportCommandResult & {
  action: ImportBulkAction
  decidedRowIds: string[]
  /** The waiting rows `create` left for a manual decision (a possible match), by row number. */
  possibleMatchRowNos: number[]
  /** The import's `error` rows: they take no decision and the commit skips them. */
  errorRowCount: number
}

/**
 * `people.imports.decide_all` (#1796): decides every `review` row of an open import that still waits for a decision,
 * with the same decision, in one transaction. It locks the import (its lock token in the header, as the commit does)
 * and then the waiting rows, sets their decision and version as `decide_row` does, and moves the import's version on,
 * so a second bulk call from a stale page answers 409. `create` leaves a row with a possible match (same names and
 * birth date as a live person of the club) waiting. Undoable while the import is open: the undo clears the decisions
 * it set.
 */
const decideAllRowsCommand: CommandHandler<Record<string, unknown>, ImportBulkDecisionResult> = {
  id: 'people.imports.decide_all',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'people.imports.decide_all', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: importBulkDecisionSchema,
          resourceKind: IMPORT_RESOURCE_KIND,
          allowedKinds: MANAGE_KINDS,
          loadTarget: (parsed, txEm, lock) => loadImportLocked(txEm, ctx, parsed.id, lock),
          resolveTarget: (_parsed, record) => importTarget(record as PersonImport),
        },
        rawInput,
        ctx,
        em,
      )
      const record = authorized.entity as PersonImport
      const { action } = authorized.parsed
      await assertOpen(record)
      const scope = { tenantId: record.tenantId, organizationId: record.organizationId }
      const waiting = await findWithDecryption(
        em,
        PersonImportRow,
        { importId: record.id, ...scope, classification: 'review', decision: null },
        { orderBy: { rowNo: 'asc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
        scope,
      )
      const possible =
        action === 'create' ? await importPossibleMatches(em, scope, waiting.map(storedRow)) : new Set<number>()
      const plan = planBulkDecision(
        waiting.map((row) => ({ id: row.id, rowNo: row.rowNo, possibleMatch: possible.has(row.rowNo) })),
        action,
      )
      const decide = new Set(plan.decide)
      const now = new Date()
      for (const row of waiting) {
        if (!decide.has(row.id)) continue
        row.decision = action
        row.decisionPersonId = null
        row.updatedAt = now
      }
      record.updatedAt = now
      const errorRowCount = await em.count(PersonImportRow, { importId: record.id, ...scope, classification: 'error' })
      return {
        record,
        actingRole: authorized.actingRole,
        action,
        decidedRowIds: plan.decide,
        possibleMatchRowNos: plan.left,
        errorRowCount,
      }
    })
  },
  async buildLog({ result }) {
    const base = await importLog(result, 'people.audit.imports.decide_all', 'Decide all waiting import rows', {
      action: result.action,
      decided: result.decidedRowIds.length,
      possibleMatchRowNos: result.possibleMatchRowNos,
    })
    const snapshot: ImportBulkDecisionSnapshot = {
      importId: result.record.id,
      action: result.action,
      rowIds: result.decidedRowIds,
    }
    return { ...base, snapshotBefore: snapshot }
  },
  async authorizeReplay({ ctx, logEntry }) {
    await replayOpenImport(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const record = await replayOpenImport(ctx, logEntry.resourceId)
    const before = logEntry.snapshotBefore as ImportBulkDecisionSnapshot | null | undefined
    const em = ctx.transactionalEm as EntityManager
    const rowIds = before?.rowIds ?? []
    if (rowIds.length > 0) {
      // Only the rows still holding the bulk decision: a row decided again by hand since keeps that decision.
      const rows = await em.find(
        PersonImportRow,
        {
          id: { $in: rowIds },
          importId: record.id,
          tenantId: record.tenantId,
          organizationId: record.organizationId,
          decision: before?.action,
        },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      )
      const now = new Date()
      for (const row of rows) {
        row.decision = null
        row.decisionPersonId = null
        row.updatedAt = now
      }
      record.updatedAt = now
    }
    await em.flush()
  },
}

/** Undo of a bulk decision: the import must still be open (409 otherwise) and the caller still its administrator. */
async function replayOpenImport(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<PersonImport> {
  const record = await replayImport(ctx, id)
  await assertOpen(record)
  return record
}

// --- commit ------------------------------------------------------------------------------------------------------

export type ImportCommitResult = ImportCommandResult & {
  createdPersonIds: string[]
  updatedPersonIds: string[]
  matchedPersonIds: string[]
  guardianshipIds: string[]
  /** The participant memberships the `groups` hook created (#65). */
  membershipIds: string[]
  /** True when the call re-ran the waiting memberships of an import committed earlier. */
  membershipRerun: boolean
}

type WrittenEntities = {
  persons: Map<string, Person>
  created: Set<string>
  guardianships: GuardianshipCommandResult['guardianship'][]
  membershipIds: string[]
  /** The side effects the `groups` hook deferred, emitted after the commit. */
  afterCommit: (() => Promise<void>)[]
}

const newWritten = (): WrittenEntities => ({
  persons: new Map(),
  created: new Set(),
  guardianships: [],
  membershipIds: [],
  afterCommit: [],
})

/**
 * The nested command context: the commit's transaction, no request (its lock header is the import's), no events yet.
 * A nested `people.persons.update` carries the person's version the plan read as `expectedUpdatedAt` instead.
 */
function nestedContext(ctx: CommandRuntimeContext, em: EntityManager): CommandRuntimeContext {
  return {
    ...ctx,
    request: undefined,
    transactionalEm: em,
    bulkImport: { skipEvents: true, skipReindex: true },
  }
}

function personInput(values: Record<string, string | null | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

/** Writes one row's plan through the `people` commands; returns what it wrote. */
async function writeRow(
  plan: RowPlan,
  bus: CommandBus,
  nested: CommandRuntimeContext,
  keys: Map<string, string>,
  written: WrittenEntities,
  today: string,
  directory: ExistingDirectory,
): Promise<ImportRowResult> {
  const result: ImportRowResult = {
    participantPersonId: null,
    personIds: [],
    createdPersonIds: [],
    updatedPersonIds: [],
    guardianshipIds: [],
  }
  for (const planned of plan.persons) {
    let personId: string | undefined
    if (planned.ref.kind === 'existing') {
      personId = planned.ref.personId
      if (planned.update) {
        // A person changed since the plan read it answers 409 and rolls the whole commit back (S5.2).
        const expectedUpdatedAt = directory.persons.get(personId)?.updatedAt
        const { result: updated } = await bus.execute<unknown, PersonCommandResult>('people.persons.update', {
          input: { id: personId, ...personInput(planned.update), expectedUpdatedAt },
          ctx: nested,
        })
        written.persons.set(updated.person.id, updated.person)
        result.updatedPersonIds.push(personId)
      }
    } else if (planned.create) {
      const { result: created } = await bus.execute<unknown, PersonCommandResult>('people.persons.create', {
        input: personInput(planned.create),
        ctx: nested,
      })
      personId = created.person.id
      keys.set(planned.ref.key, personId)
      written.persons.set(personId, created.person)
      written.created.add(personId)
      result.createdPersonIds.push(personId)
    } else {
      personId = keys.get(planned.ref.key)
    }
    if (!personId) throw new Error('[internal] an import row refers to a person no earlier row created')
    result.personIds.push(personId)
    if (planned.slot === 'participant') result.participantPersonId = personId
  }
  const resolve = (ref: PersonRef): string => (ref.kind === 'existing' ? ref.personId : (keys.get(ref.key) as string))
  for (const link of plan.links) {
    const { result: created } = await bus.execute<unknown, GuardianshipCommandResult>('people.guardianships.create', {
      input: {
        guardianPersonId: resolve(link.guardian),
        wardPersonId: resolve(link.ward),
        relation: 'parent',
        isPrimaryPayer: link.isPrimaryPayer,
        validFrom: today,
      },
      ctx: nested,
    })
    written.guardianships.push(created.guardianship)
    result.guardianshipIds.push(created.guardianship.id)
  }
  return result
}

/** Plans the import's rows against the club as it is now (inside the commit's transaction). */
export async function planStoredImport(
  em: EntityManager,
  record: PersonImport,
  rows: readonly PersonImportRow[],
  today: string,
): Promise<{ plans: RowPlan[]; directory: ExistingDirectory }> {
  const scope = { tenantId: record.tenantId, organizationId: record.organizationId }
  const normalized = rows.map(storedRow)
  const decisions = new Map<number, ImportDecision>()
  for (const row of rows) {
    if (row.decision === 'match' && row.decisionPersonId) {
      decisions.set(row.rowNo, { action: 'match', personId: row.decisionPersonId })
    } else if (row.decision === 'create' || row.decision === 'skip') {
      decisions.set(row.rowNo, { action: row.decision })
    }
  }
  const matchIds = rows.flatMap((row) => (row.decisionPersonId ? [row.decisionPersonId] : []))
  const directory = await loadImportDirectory(em, scope, normalized, matchIds, today)
  const options = { header: record.mapping.header, mapping: storedMapping(record) }
  return { plans: planImport(normalized, directory, decisions, options), directory }
}

/** A committed row whose group label still needs its participant's membership. */
type MembershipCandidate = { row: PersonImportRow; participantPersonId: string | null; groupName: string }

/**
 * Settles the membership part of each candidate row (D-026, #65). Without the `groups` hook the row waits with
 * `groups_not_enabled` (#28). With it, the group name is resolved (a name matching no active group of the club, or
 * more than one, leaves the row waiting with that reason; no group is ever created) and the participant's membership,
 * open-ended from `today` (the commit's day in the club zone), is ensured through the hook inside the commit's
 * transaction; a membership the participant already has counts as done. The hook's events wait in `written`.
 */
async function settleMemberships(
  em: EntityManager,
  nested: CommandRuntimeContext,
  importer: MembershipImporter | null,
  scope: ClubScope,
  today: string,
  candidates: readonly MembershipCandidate[],
  written: WrittenEntities,
): Promise<void> {
  if (!importer) {
    for (const candidate of candidates) candidate.row.membershipStatus = GROUPS_NOT_ENABLED
    return
  }
  if (candidates.length === 0) return
  const resolutions = await importer.resolveGroups(em, scope, [
    ...new Set(candidates.map((candidate) => candidate.groupName)),
  ])
  const items: ImportMembershipItem[] = []
  const itemRows: PersonImportRow[] = []
  for (const candidate of candidates) {
    const resolution = resolutions.get(candidate.groupName) ?? { status: 'group_not_found' }
    if (resolution.status !== 'resolved') {
      candidate.row.membershipStatus = membershipStatusOf(resolution.status)
    } else if (!candidate.participantPersonId) {
      candidate.row.membershipStatus = membershipStatusOf('person_missing')
    } else {
      items.push({
        key: candidate.row.id,
        personId: candidate.participantPersonId,
        groupId: resolution.groupId,
        validFrom: today,
      })
      itemRows.push(candidate.row)
    }
  }
  if (items.length === 0) return
  const run = await importer.ensureParticipantMemberships(nested, scope, items)
  for (const row of itemRows) {
    const outcome = run.outcomes.get(row.id) ?? { status: 'group_not_found' }
    row.membershipStatus = membershipStatusOf(outcome.status)
    if (outcome.status === 'created' || outcome.status === 'existed') {
      if (row.result) row.result = { ...row.result, membershipId: outcome.membershipId }
      if (outcome.status === 'created') written.membershipIds.push(outcome.membershipId)
    }
  }
  written.afterCommit.push(() => run.emitSideEffects())
}

/**
 * The re-run of a committed import (#65): only its rows still waiting for a membership are settled again, through the
 * hook; nothing else is written. Without such rows the import answers 409 `import_already_committed`, as before.
 */
async function rerunMemberships(
  em: EntityManager,
  ctx: CommandRuntimeContext,
  record: PersonImport,
  actingRole: ActingRole,
  importer: MembershipImporter,
  written: WrittenEntities,
): Promise<ImportCommitResult> {
  const scope = { tenantId: record.tenantId, organizationId: record.organizationId }
  const rows = await findWithDecryption(
    em,
    PersonImportRow,
    {
      importId: record.id,
      ...scope,
      committedAt: { $ne: null },
      membershipStatus: { $in: [...MEMBERSHIP_WAITING_STATUSES] },
    },
    { orderBy: { rowNo: 'asc' } },
    scope,
  )
  if (rows.length === 0) return peopleErrors.throw('import_already_committed')
  const today = await clubToday(ctx.container, scope, undefined, em)
  const candidates = rows.map((row) => ({
    row,
    participantPersonId: row.result?.participantPersonId ?? null,
    groupName: row.groupName ?? '',
  }))
  await settleMemberships(em, nestedContext(ctx, em), importer, scope, today, candidates, written)
  const now = new Date()
  for (const row of rows) row.updatedAt = now
  record.summary = {
    ...record.summary,
    ...membershipSummary(
      record.summary,
      rows.map((row) => row.membershipStatus),
    ),
  }
  record.updatedAt = now
  await em.flush()
  return {
    record,
    actingRole,
    createdPersonIds: [],
    updatedPersonIds: [],
    matchedPersonIds: [],
    guardianshipIds: [],
    membershipIds: written.membershipIds,
    membershipRerun: true,
  }
}

const commitImportCommand: CommandHandler<Record<string, unknown>, ImportCommitResult> = {
  id: 'people.imports.commit',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const written = newWritten()
    // The first commit's progress job (#585); a membership re-run writes no rows and runs without one.
    let job: ImportCommitJob | null = null
    const result = await inWriteTransaction(ctx, 'people.imports.commit', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: importActionSchema,
          resourceKind: IMPORT_RESOURCE_KIND,
          allowedKinds: MANAGE_KINDS,
          loadTarget: (parsed, txEm, lock) => loadImportLocked(txEm, ctx, parsed.id, lock),
          resolveTarget: (_parsed, record) => importTarget(record as PersonImport),
        },
        rawInput,
        ctx,
        em,
      )
      const record = authorized.entity as PersonImport
      const importer = membershipImporter(ctx.container)
      if (record.status === 'committed' && importer) {
        return rerunMemberships(em, ctx, record, authorized.actingRole, importer, written)
      }
      await assertOpen(record)
      // One running import per club (many-clubs spec DD-M10, #633): 409 `import_running` instead of waiting.
      await holdClubImportSlot(em, record.organizationId)
      const committedBy = actorPersonId(authorized.scope)
      if (!committedBy) return foundationErrors.throw(scopeDenialCode(authorized.scope))
      const scope = { tenantId: record.tenantId, organizationId: record.organizationId }
      const rows = await findWithDecryption(
        em,
        PersonImportRow,
        { importId: record.id, ...scope },
        { orderBy: { rowNo: 'asc' } },
        scope,
      )
      const today = await clubToday(ctx.container, scope, undefined, em)
      const { plans, directory } = await planStoredImport(em, record, rows, today)
      const pending = plans.filter((plan) => plan.needsDecision).map((plan) => plan.rowNo)
      if (pending.length > 0) return peopleErrors.throw('import_review_pending', { rowNos: pending.slice(0, 50) })
      job = await startImportCommitJob(ctx.container, scope, {
        importId: record.id,
        totalCount: plans.length,
        userId: ctx.auth?.sub ?? null,
      })
      const progress = job

      const bus = ctx.container.resolve<CommandBus>('commandBus')
      const nested = nestedContext(ctx, em)
      const keys = new Map<string, string>()
      const byRowNo = new Map(rows.map((row) => [row.rowNo, row]))
      const matched = new Set<string>()
      const committedAt = new Date()
      let skipped = 0
      const candidates: MembershipCandidate[] = []
      for (const plan of plans) {
        const row = byRowNo.get(plan.rowNo) as PersonImportRow
        row.classification = plan.classification
        row.matchedPersonId = plan.matchedPersonId
        if (plan.idle) {
          skipped += 1
          await progress.advance()
          continue
        }
        const rowResult = await writeRow(plan, bus, nested, keys, written, today, directory)
        for (const id of rowResult.personIds) if (!written.created.has(id)) matched.add(id)
        row.result = rowResult
        row.committedAt = committedAt
        row.groupName = plan.group
        row.membershipStatus = null
        if (plan.group) {
          candidates.push({ row, participantPersonId: rowResult.participantPersonId, groupName: plan.group })
        }
        await progress.advance()
      }
      await settleMemberships(em, nested, importer, scope, today, candidates, written)
      const summary: ImportSummary = {
        ...classificationCounts(plans),
        created: written.created.size,
        updated: [...written.persons.keys()].filter((id) => !written.created.has(id)).length,
        linked: written.guardianships.length,
        skipped,
        ...membershipSummary(
          {},
          candidates.map((candidate) => candidate.row.membershipStatus),
        ),
      }
      record.status = 'committed'
      record.committedAt = committedAt
      record.committedByPersonId = committedBy
      record.summary = summary
      record.updatedAt = committedAt
      await em.flush()
      return {
        record,
        actingRole: authorized.actingRole,
        createdPersonIds: [...written.created],
        updatedPersonIds: [...written.persons.keys()].filter((id) => !written.created.has(id)),
        matchedPersonIds: [...matched],
        guardianshipIds: written.guardianships.map((row) => row.id),
        membershipIds: written.membershipIds,
        membershipRerun: false,
      }
    }).catch(async (error: unknown) => {
      // The transaction rolled back: the import is still `previewed`; the job records why it ended.
      await job?.fail(error)
      throw error
    })
    await (job as ImportCommitJob | null)?.complete({ ...result.record.summary })
    // After the commit: the events and index updates the nested commands deferred, then the import's own event.
    const dataEngine = ctx.container.resolve<DataEngine>('dataEngine')
    for (const person of written.persons.values()) {
      await emitCrudSideEffects({
        dataEngine,
        action: written.created.has(person.id) ? 'created' : 'updated',
        entity: person,
        identifiers: { id: person.id, tenantId: person.tenantId, organizationId: person.organizationId },
        events: personEvents,
        indexer: personIndexer,
      })
    }
    for (const row of written.guardianships) {
      await emitCrudSideEffects({
        dataEngine,
        action: 'created',
        entity: row,
        identifiers: { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId },
        events: guardianshipEvents,
      })
    }
    for (const emit of written.afterCommit) await emit()
    // A re-run of the memberships is not a second commit of the import.
    if (!result.membershipRerun) {
      const scope = { tenantId: result.record.tenantId, organizationId: result.record.organizationId }
      await emitPeopleEvent(
        'people.import.committed',
        { id: result.record.id, ...scope },
        { persistent: true, ...scope },
      )
    }
    return result
  },
  buildLog: ({ result }) =>
    result.membershipRerun
      ? importLog(
          result,
          'people.audit.imports.create_memberships',
          'Create the group memberships of a people import',
          {
            membershipIds: result.membershipIds,
          },
        )
      : importLog(result, 'people.audit.imports.commit', 'Commit a people import', {
          createdPersonIds: result.createdPersonIds,
          updatedPersonIds: result.updatedPersonIds,
          matchedPersonIds: result.matchedPersonIds,
          guardianshipIds: result.guardianshipIds,
          membershipIds: result.membershipIds,
        }),
}

// --- cancel ------------------------------------------------------------------------------------------------------

const cancelImportCommand: CommandHandler<Record<string, unknown>, ImportCommandResult> = {
  id: 'people.imports.cancel',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'people.imports.cancel', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: importActionSchema,
          resourceKind: IMPORT_RESOURCE_KIND,
          allowedKinds: MANAGE_KINDS,
          loadTarget: (parsed, txEm, lock) => loadImportLocked(txEm, ctx, parsed.id, lock),
          resolveTarget: (_parsed, record) => importTarget(record as PersonImport),
        },
        rawInput,
        ctx,
        em,
      )
      const record = authorized.entity as PersonImport
      await assertOpen(record)
      record.status = 'cancelled'
      record.cancelledAt = new Date()
      record.updatedAt = record.cancelledAt
      return { record, actingRole: authorized.actingRole }
    })
  },
  buildLog: ({ result }) => importLog(result, 'people.audit.imports.cancel', 'Cancel a people import'),
  async authorizeReplay({ ctx, logEntry }) {
    await replayImport(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const record = await replayImport(ctx, logEntry.resourceId)
    // A purged import has lost its file and rows: it cannot be reopened.
    if (record.status !== 'cancelled' || record.purgedAt) await peopleErrors.throw('import_cancelled')
    record.status = 'previewed'
    record.cancelledAt = null
    record.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
  },
}

// --- undo (#2102) ------------------------------------------------------------------------------------------------

export type ImportUndoResult = ImportCommandResult & {
  removedPersonIds: string[]
  removedGuardianshipIds: string[]
  removedMembershipIds: string[]
  /** The persons the import matched or updated: they stay, with their updates. */
  keptPersonIds: string[]
}

/** 409 for an import that is not committed: still open, cancelled or undone already. */
async function assertUndoable(record: PersonImport): Promise<void> {
  if (record.status === 'previewed') await peopleErrors.throw('import_not_committed')
  if (record.status === 'cancelled') await peopleErrors.throw('import_cancelled')
  if (record.status === 'undone') await peopleErrors.throw('import_undone')
}

const undoImportCommand: CommandHandler<Record<string, unknown>, ImportUndoResult> = {
  id: 'people.imports.undo',
  isUndoable: false,
  async execute(rawInput, ctx) {
    let removal: ImportMembershipRemoval | null = null
    const result = await inWriteTransaction(ctx, 'people.imports.undo', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: importActionSchema,
          resourceKind: IMPORT_RESOURCE_KIND,
          allowedKinds: MANAGE_KINDS,
          loadTarget: (parsed, txEm, lock) => loadImportLocked(txEm, ctx, parsed.id, lock),
          resolveTarget: (_parsed, record) => importTarget(record as PersonImport),
        },
        rawInput,
        ctx,
        em,
      )
      const record = authorized.entity as PersonImport
      await assertUndoable(record)
      // The import's club runs one import at a time (DD-M10): an undo waits for no commit and none waits for it.
      await holdClubImportSlot(em, record.organizationId)
      const scope = { tenantId: record.tenantId, organizationId: record.organizationId }
      // A purged import lost its rows, and with them the record of what it created.
      if (record.purgedAt)
        return peopleErrors.throw('import_undo_blocked', { reasons: undoReasons([], new Map(), true) })
      const rows = await em.find(
        PersonImportRow,
        { importId: record.id, ...scope, committedAt: { $ne: null } },
        { fields: ['id', 'rowNo', 'committedAt', 'membershipStatus', 'result'], orderBy: { rowNo: 'asc' } },
      )
      const targets = undoTargets(rows)
      const subjects = await lockUndoSubjects(em, scope, targets.createdPersonIds, targets.guardianshipIds)
      const importer = membershipImporter(ctx.container)
      const facts = await undoFacts(ctx, em, scope, {
        importId: record.id,
        subjects,
        membershipIds: targets.membershipIds,
        rowNoByGuardianship: targets.rowNoByGuardianship,
        rowNoByMembership: targets.rowNoByMembership,
        importer,
      })
      const reasons = undoReasons(facts.created, targets.rowNoByPerson, false, facts.matched)
      if (reasons.length > 0) {
        return peopleErrors.throw('import_undo_blocked', {
          reasons: reasons.slice(0, UNDO_REASONS_LIMIT),
          total: reasons.length,
        })
      }
      const nested = nestedContext(ctx, em)
      // The memberships first (through `groups`), then the family links, then the persons they name.
      if (targets.membershipIds.length > 0) {
        if (!importer?.removeImportedMemberships) {
          throw new Error('[internal] an import with memberships needs the groups hook to undo them')
        }
        removal = await importer.removeImportedMemberships(nested, scope, targets.membershipIds)
      }
      const now = new Date()
      for (const link of subjects.guardianships) {
        link.deletedAt = now
        link.updatedAt = now
      }
      for (const person of subjects.persons) {
        person.deletedAt = now
        person.updatedAt = now
      }
      record.status = 'undone'
      record.cancelledAt = now
      record.updatedAt = now
      await em.flush()
      const createdIds = new Set(targets.createdPersonIds)
      const kept = new Set(rows.flatMap((row) => row.result?.personIds ?? []))
      const answer: ImportUndoResult = {
        record,
        actingRole: authorized.actingRole,
        removedPersonIds: subjects.persons.map((person) => person.id),
        removedGuardianshipIds: subjects.guardianships.map((link) => link.id),
        removedMembershipIds: removal?.removedIds ?? [],
        keptPersonIds: [...kept].filter((id) => !createdIds.has(id)),
      }
      return { answer, persons: subjects.persons, guardianships: subjects.guardianships }
    })
    // After the commit: the memberships' events, then the links' and the persons' (the index drops the persons).
    await (removal as ImportMembershipRemoval | null)?.emitSideEffects()
    const dataEngine = ctx.container.resolve<DataEngine>('dataEngine')
    for (const row of result.guardianships) {
      await emitCrudSideEffects({
        dataEngine,
        action: 'deleted',
        entity: row,
        identifiers: { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId },
        events: guardianshipEvents,
      })
    }
    for (const person of result.persons) {
      await emitCrudSideEffects({
        dataEngine,
        action: 'deleted',
        entity: person,
        identifiers: { id: person.id, tenantId: person.tenantId, organizationId: person.organizationId },
        events: personEvents,
        indexer: personIndexer,
      })
    }
    return result.answer
  },
  buildLog: ({ result }) =>
    importLog(result, 'people.audit.imports.undo', 'Undo a people import', {
      removedPersonIds: result.removedPersonIds,
      removedGuardianshipIds: result.removedGuardianshipIds,
      removedMembershipIds: result.removedMembershipIds,
      keptPersonIds: result.keptPersonIds,
    }),
}

async function replayImport(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<PersonImport> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] import replay needs the replay transaction and the import id')
  const { entity } = await authorizeScoped(
    {
      input: importActionSchema,
      resourceKind: IMPORT_RESOURCE_KIND,
      allowedKinds: MANAGE_KINDS,
      loadTarget: (parsed, txEm) => loadImportLocked(txEm, ctx, parsed.id, { lockMode: LockMode.PESSIMISTIC_WRITE }),
      resolveTarget: (_parsed, record) => importTarget(record as PersonImport),
    },
    { id },
    ctx,
    em,
    { mode: 'replay' },
  )
  return entity as PersonImport
}

registerCommand(createImportCommand)
registerCommand(decideRowCommand)
registerCommand(decideAllRowsCommand)
registerCommand(commitImportCommand)
registerCommand(cancelImportCommand)
registerCommand(undoImportCommand)
