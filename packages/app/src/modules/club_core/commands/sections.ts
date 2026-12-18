// `club_core.sections.create|update|delete` (club spec glossary *Section*, TEST-001, TEST-032). The club
// administrator manages sections; coordinators are `people` role assignments and are not written here. UX parity spec
// REQ-U02: deactivating or deleting a section — or an undo that would — is refused with 409
// `section_has_active_groups` while `groups.sectionUsage` finds active groups; the section row is locked first by the
// target load, and `groups` reads it `FOR SHARE` when it creates or activates a group (DD-U08). A new or changed name
// is 2–80 characters (422 `section_name_length`, DD-U07) and unique case-insensitively among the club's live sections
// (409 `section_name_taken` from the partial unique index, DD-U05), on undo too. Any-discipline spec (#1501): a section
// has a discipline (`football` by default; another id answers 422 `section_discipline_unknown`); creating a section or
// changing its discipline seeds the club's age categories and levels of that discipline once (`groups.disciplineSeeder`,
// in the same transaction; a save that keeps the discipline re-runs the idempotent seed, so a section created before the
// levels existed gets them, #1502), and a change is refused with 409 `section_discipline_in_use` while a live group of
// the section carries an age category or a level (`groups.disciplineUsage`, Q-AD05), on undo too. Section vocabulary
// spec REQ-SV11 (#1740): a section may override its discipline's words for people with one of `VOCABULARY_IDS`
// (null = the discipline's default; another id answers 422 `section_vocabulary_unknown` at the field).
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { isUniqueViolation } from '@open-mercato/shared/lib/crud/errors'
import { DEFAULT_DISCIPLINE, isDisciplineId, isVocabularyId, type DisciplineId, type VocabularyId } from '@vereino/core'
import { authorizeScoped, type TargetLock } from '@/modules/foundation'
import { clubCoreErrors } from '../api/errors'
import { Section } from '../data/entities'
import { sectionCreateSchema, sectionDeleteSchema, sectionUpdateSchema } from '../data/validators'
import {
  SECTION_USAGE_LIST_LIMIT,
  needsUsageGuard,
  sectionNameProblem,
  sectionUsageConflict,
  type SectionState,
} from '../lib/section-usage'
import { disciplineSeederContracts, disciplineUsageContract } from '../services/discipline-contracts'
import { sectionUsageContract } from '../services/section-usage'
import {
  STRUCTURE_WRITE_KINDS,
  authorizeReplay,
  emitStructure,
  existingSpec,
  inWriteTransaction,
  structureEvents,
  structureLog,
  structureTarget,
  trustedTenantId,
  undoCreate,
  undoRestore,
  type StructureCommandResult,
} from './shared'

export const SECTION_RESOURCE_KIND = 'club_core.section'

/** The partial unique index on the live section names (`data/entities.ts`; its own concurrent migration). */
export const SECTION_NAME_INDEX = 'club_core_sections_org_name_unique'

const structureSectionEvents = structureEvents<Section>('section')

/** The section events carry the discipline next to the ids (any-discipline spec *API*, #1501). */
export const sectionEvents: typeof structureSectionEvents = {
  ...structureSectionEvents,
  buildPayload: (emit) => ({
    ...(structureSectionEvents.buildPayload?.(emit) as Record<string, unknown>),
    discipline: emit.entity.discipline,
  }),
}

export type SectionSnapshot = {
  id: string
  tenantId: string
  organizationId: string
  name: string
  description: string | null
  isActive: boolean
  /** Absent in snapshots written before #1501, so an undo then keeps the stored discipline. */
  discipline?: string
  /** The words override (#1740); absent in snapshots written before it, so an undo then keeps the stored one. */
  vocabulary?: string | null
}

export type SectionCommandResult = StructureCommandResult<Section, SectionSnapshot>

export function sectionSnapshot(row: Section): SectionSnapshot {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    name: row.name,
    description: row.description ?? null,
    isActive: row.isActive,
    discipline: row.discipline,
    vocabulary: row.vocabulary ?? null,
  }
}

function restoreSection(row: Section, before: SectionSnapshot): void {
  row.name = before.name
  row.description = before.description
  row.isActive = before.isActive
  if (before.discipline !== undefined) row.discipline = before.discipline
  if (before.vocabulary !== undefined) row.vocabulary = isVocabularyId(before.vocabulary) ? before.vocabulary : null
}

function loader(ctx: CommandRuntimeContext, includeDeleted = false) {
  return (em: EntityManager, id: string, lock: TargetLock): Promise<Section | null> => {
    const tenantId = trustedTenantId(ctx)
    if (!tenantId) return Promise.resolve(null)
    return em.findOne(Section, { id, tenantId, ...(includeDeleted ? {} : { deletedAt: null }) }, lock)
  }
}

/** Throws a name error with a field error on `name`, so the form shows it next to the field. */
async function throwNameError(code: 'section_name_length' | 'section_name_taken'): Promise<never> {
  const error = await clubCoreErrors.create(code, { field: 'name' })
  error.body = { ...error.body, fieldErrors: { name: String(error.body.error ?? code) } }
  throw error
}

/** Runs a section write and turns a violated name index (23505) into 409 `section_name_taken`. */
async function mappingNameConflict<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (error: unknown) {
    if (isUniqueViolation(error, SECTION_NAME_INDEX)) return throwNameError('section_name_taken')
    throw error
  }
}

function stateOf(row: Pick<Section, 'isActive' | 'deletedAt'>): SectionState {
  return { isActive: row.isActive, deleted: Boolean(row.deletedAt) }
}

/**
 * The deactivation guard (DD-U04): when the write moves the section from its current state to `next` and `groups` is
 * enabled, refuses with 409 `section_has_active_groups` (`details: { groups, total }`) while the section has active
 * groups. The caller holds the section's row lock (DD-U08).
 */
async function assertSectionFree(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: Section,
  next: SectionState,
): Promise<void> {
  if (!needsUsageGuard(stateOf(row), next)) return
  const contract = sectionUsageContract(ctx.container)
  if (!contract) return
  const usage = await contract.activeGroupsOf(em, {
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    sectionId: row.id,
    limit: SECTION_USAGE_LIST_LIMIT,
  })
  const conflict = sectionUsageConflict(usage)
  if (conflict) await clubCoreErrors.throw('section_has_active_groups', { details: conflict })
}

/** The parsed discipline, or 422 `section_discipline_unknown` at the field for an id outside the catalogue. */
async function parseDiscipline(value: string): Promise<DisciplineId> {
  if (isDisciplineId(value)) return value
  const error = await clubCoreErrors.create('section_discipline_unknown', { field: 'discipline' })
  error.body = { ...error.body, fieldErrors: { discipline: String(error.body.error ?? 'section_discipline_unknown') } }
  throw error
}

/** The parsed words override (null = none), or 422 `section_vocabulary_unknown` at the field (REQ-SV11). */
async function parseVocabulary(value: string | null): Promise<VocabularyId | null> {
  if (value === null || isVocabularyId(value)) return value
  const error = await clubCoreErrors.create('section_vocabulary_unknown', { field: 'vocabulary' })
  error.body = { ...error.body, fieldErrors: { vocabulary: String(error.body.error ?? 'section_vocabulary_unknown') } }
  throw error
}

/**
 * A discipline change (Q-AD05): refused with 409 `section_discipline_in_use` (`details: { groups }`, field error on
 * `discipline`) while a live group of the section carries an age category or a level; otherwise the new discipline's
 * dictionaries are seeded (idempotent) in the caller's transaction. The same discipline seeds it again (idempotent), so
 * a dictionary added to the template later (levels, #1502) reaches a section on its next save. Without `groups`
 * nothing is checked or seeded.
 */
async function changeDiscipline(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: Section,
  next: DisciplineId,
): Promise<void> {
  const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
  if (next === row.discipline) return seedDiscipline(ctx, em, scope, next)
  const usage = disciplineUsageContract(ctx.container)
  const groups = usage ? await usage.groupsUsingDiscipline(em, { ...scope, sectionId: row.id }) : 0
  if (groups > 0) {
    const error = await clubCoreErrors.create('section_discipline_in_use', { field: 'discipline', details: { groups } })
    error.body = { ...error.body, fieldErrors: { discipline: String(error.body.error ?? 'section_discipline_in_use') } }
    throw error
  }
  await seedDiscipline(ctx, em, scope, next)
}

/**
 * Seeds the club's dictionaries of `discipline` through `groups.disciplineSeeder` (absent without `groups`) and, for a
 * discipline offering `competition`, its attendance policy row through `activities.disciplineSeeder` (DD-AD11). Football's
 * dictionary comes with the club (`groups` set-up), so a football section seeds nothing and leaves it as it is.
 */
async function seedDiscipline(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  discipline: DisciplineId,
): Promise<void> {
  if (discipline === DEFAULT_DISCIPLINE) return
  for (const seeder of disciplineSeederContracts(ctx.container)) await seeder.seed(em, { ...scope, discipline })
}

function replayEm(ctx: CommandRuntimeContext): EntityManager {
  if (!ctx.transactionalEm) throw new Error('[internal] section undo needs the replay transaction')
  return ctx.transactionalEm
}

const createSectionCommand: CommandHandler<Record<string, unknown>, SectionCommandResult> = {
  id: 'club_core.sections.create',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const id = randomUUID()
    const result = await mappingNameConflict(() =>
      inWriteTransaction(ctx, 'club_core.sections.create', async (em) => {
        const authorized = await authorizeScoped(
          {
            input: sectionCreateSchema,
            resourceKind: SECTION_RESOURCE_KIND,
            allowedKinds: STRUCTURE_WRITE_KINDS,
            resolveTarget: (_parsed, _entity, scope) => structureTarget({ id, ...scope }, true),
          },
          rawInput,
          ctx,
          em,
        )
        const { parsed, tenantId, organizationId } = authorized
        const nameProblem = sectionNameProblem(parsed.name, null)
        if (nameProblem) await throwNameError(nameProblem)
        const discipline = await parseDiscipline(parsed.discipline ?? DEFAULT_DISCIPLINE)
        const vocabulary = await parseVocabulary(parsed.vocabulary ?? null)
        await seedDiscipline(ctx, em, { tenantId, organizationId }, discipline)
        const row = em.create(Section, {
          id,
          tenantId,
          organizationId,
          name: parsed.name,
          description: parsed.description ?? null,
          isActive: parsed.isActive ?? true,
          discipline,
          vocabulary,
        })
        em.persist(row)
        return { entity: row, actingRole: authorized.actingRole, before: null }
      }),
    )
    await emitStructure(ctx, result.entity, 'created', sectionEvents)
    return result
  },
  buildLog: ({ result }) =>
    structureLog({
      result,
      resourceKind: SECTION_RESOURCE_KIND,
      labelKey: 'club_core.audit.sections.create',
      fallback: 'Create a section',
      after: sectionSnapshot(result.entity),
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeReplay(ctx, SECTION_RESOURCE_KIND, logEntry.resourceId, loader(ctx), true)
  },
  async undo({ ctx, logEntry }) {
    const row = await authorizeReplay(ctx, SECTION_RESOURCE_KIND, logEntry.resourceId, loader(ctx), true)
    // Undoing a create deletes the section: refused once a group lives in it.
    await assertSectionFree(ctx, replayEm(ctx), row, { isActive: row.isActive, deleted: true })
    await undoCreate(ctx, row, sectionEvents)
  },
}

const updateSectionCommand: CommandHandler<Record<string, unknown>, SectionCommandResult> = {
  id: 'club_core.sections.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await mappingNameConflict(() =>
      inWriteTransaction(ctx, 'club_core.sections.update', async (em) => {
        const authorized = await authorizeScoped(
          existingSpec(sectionUpdateSchema, SECTION_RESOURCE_KIND, loader(ctx), true),
          rawInput,
          ctx,
          em,
        )
        const row = authorized.entity as Section
        const before = sectionSnapshot(row)
        const patch = authorized.parsed
        if (patch.name !== undefined) {
          const nameProblem = sectionNameProblem(patch.name, row.name)
          if (nameProblem) await throwNameError(nameProblem)
        }
        const isActive = patch.isActive ?? row.isActive
        await assertSectionFree(ctx, em, row, { isActive, deleted: false })
        if (patch.discipline !== undefined) {
          const discipline = await parseDiscipline(patch.discipline)
          await changeDiscipline(ctx, em, row, discipline)
          row.discipline = discipline
        }
        if (patch.vocabulary !== undefined) row.vocabulary = await parseVocabulary(patch.vocabulary)
        if (patch.name !== undefined) row.name = patch.name
        if (patch.description !== undefined) row.description = patch.description
        row.isActive = isActive
        row.updatedAt = new Date()
        return { entity: row, actingRole: authorized.actingRole, before }
      }),
    )
    await emitStructure(ctx, result.entity, 'updated', sectionEvents)
    return result
  },
  buildLog: ({ result }) =>
    structureLog({
      result,
      resourceKind: SECTION_RESOURCE_KIND,
      labelKey: 'club_core.audit.sections.update',
      fallback: 'Change a section',
      after: sectionSnapshot(result.entity),
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeReplay(ctx, SECTION_RESOURCE_KIND, logEntry.resourceId, loader(ctx), true)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as SectionSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing section snapshot for undo')
    const row = await authorizeReplay(ctx, SECTION_RESOURCE_KIND, before.id, loader(ctx), true)
    await assertSectionFree(ctx, replayEm(ctx), row, { isActive: before.isActive, deleted: false })
    if (before.discipline !== undefined && isDisciplineId(before.discipline)) {
      await changeDiscipline(ctx, replayEm(ctx), row, before.discipline)
    }
    await mappingNameConflict(() => undoRestore(ctx, row, before, restoreSection, sectionEvents, 'updated'))
  },
}

const deleteSectionCommand: CommandHandler<Record<string, unknown>, SectionCommandResult> = {
  id: 'club_core.sections.delete',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'club_core.sections.delete', async (em) => {
      const authorized = await authorizeScoped(
        existingSpec(sectionDeleteSchema, SECTION_RESOURCE_KIND, loader(ctx), true),
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as Section
      await assertSectionFree(ctx, em, row, { isActive: row.isActive, deleted: true })
      const before = sectionSnapshot(row)
      row.deletedAt = new Date()
      row.updatedAt = new Date()
      return { entity: row, actingRole: authorized.actingRole, before }
    })
    await emitStructure(ctx, result.entity, 'deleted', sectionEvents)
    return result
  },
  buildLog: ({ result }) =>
    structureLog({
      result,
      resourceKind: SECTION_RESOURCE_KIND,
      labelKey: 'club_core.audit.sections.delete',
      fallback: 'Delete a section',
      after: null,
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeReplay(ctx, SECTION_RESOURCE_KIND, logEntry.resourceId, loader(ctx, true), true)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as SectionSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing section snapshot for undo')
    const row = await authorizeReplay(ctx, SECTION_RESOURCE_KIND, before.id, loader(ctx, true), true)
    // A restore never deactivates a live section (the guard skips it), but its name may have been taken meanwhile.
    await mappingNameConflict(() => undoRestore(ctx, row, before, restoreSection, sectionEvents, 'created'))
  },
}

registerCommand(createSectionCommand)
registerCommand(updateSectionCommand)
registerCommand(deleteSectionCommand)
