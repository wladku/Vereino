// The template commands of `duties` (volunteer duty spec REQ-VD09, *Proposed Solution* 8, S-D3, J-VD02; phase 2,
// #1127): a coordinator of a section (or the club administrator) creates, edits and deletes the section's duty
// templates — a name unique among its live templates and 1–12 items placed relative to a session's start; the session's
// staff apply one to a planned session of the same section in one step, which creates every item as an independent open
// slot (`template_id` kept for statistics only). An item whose window breaks the slot window rule, or has already
// started, is named in the refusal and nothing is created. Template edits are undoable through the action log only by a
// new edit; none of them notifies anyone.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { dutiesErrors } from '../api/errors'
import { DutySlot, DutyTemplate } from '../data/entities'
import {
  applyTemplateSchema,
  createTemplateSchema,
  updateTemplateSchema,
  versionedSchema,
} from '../data/validators'
import { blankToNull } from '../lib/rules'
import { expandTemplate, parseItems, serializeItems, templateNameKey, type TemplateItem } from '../lib/templates'
import { listSections, type DutiesScope } from '../services/directory'
import { isSessionStaff } from '../services/session'
import { coordinatesSection, findTemplate } from '../services/templates'
import {
  SLOT_RESOURCE_KIND,
  TEMPLATE_RESOURCE_KIND,
  afterCommit,
  authorizeWrite,
  dutiesLog,
  inWriteTransaction,
  prepareWrite,
  sessionFor,
  staffRole,
  type DutiesCommandResult,
  type WriteContext,
} from './shared'

/** Ids, names of the duties and counts only: no notes in the audit log. */
function templateSnapshot(row: DutyTemplate, items: readonly TemplateItem[]) {
  return {
    id: row.id,
    sectionId: row.sectionId,
    name: row.name,
    items: items.map((item) => ({
      name: item.name,
      capacity: item.capacity,
      startOffsetMinutes: item.startOffsetMinutes,
      durationMinutes: item.durationMinutes,
      audience: item.audience,
    })),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function coordinatorRole(write: WriteContext) {
  return write.grants.some((grant) => grant.kind === 'club_admin') ? ('club_admin' as const) : ('coordinator' as const)
}

/** 404 unless the caller coordinates the section and it is a live section of this club. */
async function assertCoordinates(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  write: WriteContext,
  sectionId: string,
): Promise<void> {
  if (!coordinatesSection(write.grants, write.scope, sectionId)) return dutiesErrors.throw('duties_template_not_found')
  const sections = await listSections(ctx.container, write.scope, [sectionId], em)
  if (sections.length === 0) return dutiesErrors.throw('duties_template_not_found')
}

/** 409 when another live template of the section already has the name (case and spaces ignored). */
async function assertNameFree(
  em: EntityManager,
  scope: DutiesScope,
  sectionId: string,
  nameKey: string,
  exceptId: string | null,
): Promise<void> {
  const clash = await em.findOne(DutyTemplate, {
    ...scope,
    sectionId,
    nameKey,
    deletedAt: null,
    ...(exceptId ? { id: { $ne: exceptId } } : {}),
  })
  if (clash) return dutiesErrors.throw('duties_template_name_taken')
}

function templateLoader(write: WriteContext) {
  return async (input: { id: string }, em: EntityManager) => {
    const locked = await em.findOne(
      DutyTemplate,
      { id: input.id, ...write.scope, deletedAt: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    return locked ? findTemplate(em, write.scope, locked.id) : null
  }
}

function templateResult(
  write: WriteContext,
  row: DutyTemplate,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): DutiesCommandResult {
  return {
    kind: 'template',
    id: row.id,
    status: row.deletedAt ? 'deleted' : 'active',
    updatedAt: row.updatedAt.toISOString(),
    scope: write.scope,
    actingRole: coordinatorRole(write),
    before,
    after,
    dispatchIds: [],
    events: [],
  }
}

function normalizedItems(items: readonly TemplateItem[]): TemplateItem[] {
  return items.map((item) => ({ ...item, name: item.name.trim(), notes: blankToNull(item.notes) }))
}

const createTemplateCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.templates.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'duties.templates.create', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeWrite(ctx, em, rawInput, write, {
        input: createTemplateSchema,
        resourceKind: TEMPLATE_RESOURCE_KIND,
      })
      await assertCoordinates(ctx, em, write, parsed.sectionId)
      const nameKey = templateNameKey(parsed.name)
      await assertNameFree(em, write.scope, parsed.sectionId, nameKey, null)
      const items = normalizedItems(parsed.items)
      const row = em.create(DutyTemplate, {
        ...write.scope,
        sectionId: parsed.sectionId,
        name: parsed.name,
        nameKey,
        items: serializeItems(items),
      })
      em.persist(row)
      await em.flush()
      return templateResult(write, row, null, templateSnapshot(row, items))
    })
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.templates.create', 'Add a duty template'),
}

const updateTemplateCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.templates.update',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'duties.templates.update', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed, entity } = await authorizeWrite<typeof updateTemplateSchema, DutyTemplate>(
        ctx,
        em,
        rawInput,
        write,
        {
          input: updateTemplateSchema,
          resourceKind: TEMPLATE_RESOURCE_KIND,
          loadTarget: templateLoader(write),
          expectedUpdatedAt: (input) => input.updatedAt,
        },
      )
      const row = entity as DutyTemplate
      await assertCoordinates(ctx, em, write, row.sectionId)
      const before = templateSnapshot(row, parseItems(row.items))
      if (parsed.name !== undefined) {
        const nameKey = templateNameKey(parsed.name)
        await assertNameFree(em, write.scope, row.sectionId, nameKey, row.id)
        row.name = parsed.name
        row.nameKey = nameKey
      }
      const items = parsed.items ? normalizedItems(parsed.items) : parseItems(row.items)
      if (parsed.items) row.items = serializeItems(items)
      row.updatedAt = write.now
      await em.flush()
      return templateResult(write, row, before, templateSnapshot(row, items))
    })
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.templates.update', 'Edit a duty template'),
}

const deleteTemplateCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.templates.delete',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'duties.templates.delete', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { entity } = await authorizeWrite<typeof versionedSchema, DutyTemplate>(ctx, em, rawInput, write, {
        input: versionedSchema,
        resourceKind: TEMPLATE_RESOURCE_KIND,
        loadTarget: templateLoader(write),
        expectedUpdatedAt: (input) => input.updatedAt,
      })
      const row = entity as DutyTemplate
      await assertCoordinates(ctx, em, write, row.sectionId)
      const before = templateSnapshot(row, parseItems(row.items))
      // Slots made from it keep their copy and the id (statistics only); the template simply disappears.
      row.deletedAt = write.now
      row.updatedAt = write.now
      await em.flush()
      return templateResult(write, row, before, null)
    })
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.templates.delete', 'Delete a duty template'),
}

const applyTemplateCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.slots.apply_template',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.slots.apply_template', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeWrite(ctx, em, rawInput, write, {
        input: applyTemplateSchema,
        resourceKind: SLOT_RESOURCE_KIND,
      })
      const context = await sessionFor(ctx, write, parsed.id, em, 'duties_session_not_found')
      if (!isSessionStaff(write.grants, write.scope, context, write.personId)) {
        return dutiesErrors.throw('duties_session_not_found')
      }
      const template = await findTemplate(em, write.scope, parsed.templateId)
      // A template of another section (or club) reads as unknown: templates belong to their section.
      if (!template || template.sectionId !== context.session.sectionId) {
        return dutiesErrors.throw('duties_template_not_found')
      }
      if (context.session.status !== 'planned') return dutiesErrors.throw('duties_slot_closed')
      const session = { startAt: new Date(context.session.startAt), endAt: new Date(context.session.endAt) }
      const expansion = expandTemplate(parseItems(template.items), session, write.now)
      if (!expansion.ok) {
        return dutiesErrors.throw(
          expansion.reason === 'window_invalid' ? 'duties_template_window_invalid' : 'duties_template_item_started',
          { item: expansion.name },
        )
      }
      // An unreadable item list (never written by the commands) creates nothing and reads as unknown.
      if (expansion.slots.length === 0) return dutiesErrors.throw('duties_template_not_found')
      const slots = expansion.slots.map(({ item, window }) =>
        em.create(DutySlot, {
          ...write.scope,
          occurrenceId: context.session.id,
          activityId: context.session.activityId,
          groupId: context.session.groupId,
          sectionId: context.session.sectionId,
          audience: item.audience,
          name: item.name,
          notes: blankToNull(item.notes),
          startsAt: window.startsAt,
          endsAt: window.endsAt,
          sessionStartAt: session.startAt,
          sessionEndAt: session.endAt,
          capacity: item.capacity,
          templateId: template.id,
          createdByPersonId: write.personId,
        }),
      )
      for (const slot of slots) em.persist(slot)
      await em.flush()
      const first = slots[0] as DutySlot
      return {
        kind: 'slot' as const,
        id: first.id,
        status: first.status,
        updatedAt: first.updatedAt.toISOString(),
        scope: write.scope,
        actingRole: staffRole(write, context.session),
        before: null,
        after: {
          occurrenceId: context.session.id,
          templateId: template.id,
          slotIds: slots.map((slot) => slot.id),
        },
        dispatchIds: [],
        ids: slots.map((slot) => slot.id),
        events: slots.map((slot) => ({
          id: 'duties.slot.created' as const,
          payload: { id: slot.id, occurrenceId: slot.occurrenceId, templateId: template.id },
        })),
      }
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.slots.apply_template', 'Add duty slots from a template'),
}

registerCommand(createTemplateCommand)
registerCommand(updateTemplateCommand)
registerCommand(deleteTemplateCommand)
registerCommand(applyTemplateCommand)
