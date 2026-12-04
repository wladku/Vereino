// `open_events.events.save` (open tournaments spec REQ-OE01, M-OE2, DD-OE02, DD-OE05, DD-OE10, DD-OE12, BR-OE5, BR-OE6;
// #1111): the sign-up settings and the whole category list of one club event, saved by an organiser of the event (an
// administrator, a coordinator of its section — every coordinator for a whole-club event — or a named organiser); anyone
// else gets 404 like an unknown event (D-034). The first save creates the open event row; later saves send its
// `updatedAt` (400 `lock_token_required` without it, 409 `optimistic_lock_conflict` when stale). Only an administrator
// or a coordinator of the event's section names organisers: from anyone else `organizerPersonIds` is ignored. Undoable:
// the undo restores the settings and the categories as they were (the first save's undo removes them).
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { randomUUID } from 'node:crypto'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { foundationErrors, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { openEventsErrors } from '../api/errors'
import { OpenEvent, OpenEventCategory, OpenEventEntry } from '../data/entities'
import { openEventSaveSchema, type OpenEventSaveInput } from '../data/validators'
import { emitOpenEventsEvent } from '../events'
import type { OpenEventsErrorCode } from '../lib/error-codes'
import { signupAllowedOnInstance } from '../lib/entries'
import { namesOrganisers, organiserRole } from '../lib/organisers'
import {
  blankToNull,
  normalisePartnerClubs,
  planCategories,
  setupProblem,
  type CategoryKind,
  type PartnerClub,
} from '../lib/setup'
import {
  clubEventFact,
  clubSettings,
  clubToday,
  organiserOptions,
  partnerClubOptions,
  type OpenEventsScope,
} from '../services/directory'

export const OPEN_EVENT_RESOURCE_KIND = 'open_events.open_event'

type CategorySnapshot = {
  id: string
  name: string
  kind: CategoryKind
  birthYearFrom: number
  birthYearTo: number
  places: number | null
  feeStandard: number
  feeMember: number | null
  feePartner: number | null
  currency: string
  sortOrder: number
}

export type OpenEventSnapshot = {
  id: string
  clubEventId: string
  signupEnabled: boolean
  signupClosesAt: string | null
  contactName: string | null
  contactEmail: string | null
  contactPhone: string | null
  rulesUrl: string | null
  informationText: string | null
  organizerPersonIds: string[]
  partnerClubs: PartnerClub[]
  categories: CategorySnapshot[]
}

export type OpenEventSaveResult = {
  entity: OpenEvent
  actingRole: ActingRole
  before: OpenEventSnapshot | null
  after: OpenEventSnapshot
}

function categorySnapshot(row: OpenEventCategory): CategorySnapshot {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    birthYearFrom: row.birthYearFrom,
    birthYearTo: row.birthYearTo,
    places: row.places ?? null,
    feeStandard: row.feeStandard,
    feeMember: row.feeMember ?? null,
    feePartner: row.feePartner ?? null,
    currency: row.currency,
    sortOrder: row.sortOrder,
  }
}

function snapshotOf(row: OpenEvent, categories: readonly OpenEventCategory[]): OpenEventSnapshot {
  return {
    id: row.id,
    clubEventId: row.clubEventId,
    signupEnabled: row.signupEnabled,
    signupClosesAt: row.signupClosesAt?.toISOString() ?? null,
    contactName: row.contactName ?? null,
    contactEmail: row.contactEmail ?? null,
    contactPhone: row.contactPhone ?? null,
    rulesUrl: row.rulesUrl ?? null,
    informationText: row.informationText ?? null,
    organizerPersonIds: [...row.organizerPersonIds],
    partnerClubs: row.partnerClubs.map((club) => ({ ...club })),
    categories: categories.map(categorySnapshot),
  }
}

/** Runs `phase` in one write transaction (the replay transaction when the command bus provides one). */
async function inWriteTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
): Promise<T> {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  await withAtomicFlush(
    em,
    [
      async () => {
        box.value = await phase(em)
      },
    ],
    { transaction: true, label },
  )
  if (!('value' in box)) throw new Error('[internal] the write transaction produced no result: ' + label)
  return box.value as T
}

/** Throws a coded error that also names the field (the form shows it there). */
async function throwField(code: OpenEventsErrorCode, field?: string): Promise<never> {
  if (!field) return openEventsErrors.throw(code)
  const error = await openEventsErrors.create(code, { field })
  error.body = { ...error.body, fieldErrors: { [field]: String(error.body.error ?? code) } }
  throw error
}

function lockedRow(em: EntityManager, scope: OpenEventsScope, clubEventId: string): Promise<OpenEvent | null> {
  return em.findOne(OpenEvent, { ...scope, clubEventId, deletedAt: null }, { lockMode: LockMode.PESSIMISTIC_WRITE })
}

function liveCategories(em: EntityManager, scope: OpenEventsScope, openEventId: string): Promise<OpenEventCategory[]> {
  return em.find(
    OpenEventCategory,
    { ...scope, openEventId, deletedAt: null },
    { orderBy: { sortOrder: 'asc', createdAt: 'asc', id: 'asc' } },
  )
}

/** The S5.2 version check of an existing row: the client's `updatedAt` must be the row's. */
async function assertVersion(row: OpenEvent, sent: string | null | undefined): Promise<void> {
  const expected = sent ? Date.parse(sent) : Number.NaN
  if (Number.isNaN(expected)) return foundationErrors.throw('lock_token_required')
  if (expected !== row.updatedAt.getTime()) {
    throw new CrudHttpError(409, { error: 'record_modified', code: 'optimistic_lock_conflict' })
  }
}

/** The organisers a save stores: the sent list when the caller names organisers (each a coach or coordinator today). */
async function organisersToStore(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: OpenEventsScope,
  input: OpenEventSaveInput,
  current: readonly string[],
  canName: boolean,
): Promise<string[]> {
  if (!canName || input.organizerPersonIds === undefined) return [...current]
  const wanted = [...new Set(input.organizerPersonIds)]
  if (wanted.length === 0) return []
  const today = clubToday(await clubSettings(ctx.container, scope))
  const allowed = new Set((await organiserOptions(ctx.container, scope, today, em)).map((option) => option.personId))
  if (wanted.some((id) => !allowed.has(id))) return throwField('organiser_invalid', 'organizerPersonIds')
  return wanted
}

/** The partner list a save stores: a picked institution must be one of the club's clubs (DD-OE10). */
async function partnersToStore(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: OpenEventsScope,
  input: OpenEventSaveInput,
): Promise<PartnerClub[]> {
  const partners = normalisePartnerClubs(input.partnerClubs, randomUUID)
  const picked = partners.flatMap((partner) => (partner.institutionId ? [partner.institutionId] : []))
  if (picked.length === 0) return partners
  const clubs = new Set((await partnerClubOptions(ctx.container, scope, em)).map((option) => option.institutionId))
  if (picked.some((id) => !clubs.has(id))) return throwField('partner_club_invalid', 'partnerClubs')
  return partners
}

function applyCategory(row: OpenEventCategory, input: OpenEventSaveInput['categories'][number], sortOrder: number) {
  row.name = input.name
  row.kind = input.kind
  row.birthYearFrom = input.birthYearFrom
  row.birthYearTo = input.birthYearTo
  row.places = input.places ?? null
  row.feeStandard = input.feeStandard
  row.feeMember = input.kind === 'individual' ? (input.feeMember ?? null) : null
  row.feePartner = input.feePartner ?? null
  row.sortOrder = sortOrder
}

const saveOpenEventCommand: CommandHandler<Record<string, unknown>, OpenEventSaveResult> = {
  id: 'open_events.events.save',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'open_events.events.save', async (em) => {
      const scope = trustedScopeOf(ctx)
      if (!scope) return openEventsErrors.throw('open_event_not_found')
      const input = openEventSaveSchema.parse(rawInput)
      const fact = await clubEventFact(ctx.container, scope, input.clubEventId, em)
      if (!fact) return openEventsErrors.throw('open_event_not_found')
      const grants = await scopeContract.resolve(ctx, { em })
      const existing = await lockedRow(em, scope, fact.id)
      const actingRole = organiserRole(grants, fact, existing?.organizerPersonIds ?? [])
      if (!actingRole) return openEventsErrors.throw('open_event_not_found')
      if (existing) await assertVersion(existing, input.updatedAt)
      const problem = setupProblem(input, fact)
      if (problem) return throwField(problem.code, problem.field)
      const stored = existing ? await liveCategories(em, scope, existing.id) : []
      const plan = planCategories(
        stored.map((row) => row.id),
        input.categories,
      )
      if (plan.unknownIndex !== null) {
        return throwField('category_not_found', `categories.${String(plan.unknownIndex)}.id`)
      }
      // Phase 2 (#1112, M-OE2): a category is deleted only while it has no entries.
      if (
        plan.remove.length > 0 &&
        (await em.count(OpenEventEntry, { ...scope, categoryId: { $in: plan.remove } })) > 0
      ) {
        return openEventsErrors.throw('category_has_entries')
      }
      // *Rollout*, Q-OE11: a production instance opens sign-up only with `OPEN_EVENTS_SIGNUP_PRODUCTION` on.
      if (input.signupEnabled && !signupAllowedOnInstance(process.env)) {
        return throwField('signup_not_allowed_on_instance', 'signupEnabled')
      }
      const organizerPersonIds = await organisersToStore(
        ctx,
        em,
        scope,
        input,
        existing?.organizerPersonIds ?? [],
        namesOrganisers(grants, fact),
      )
      const partnerClubs = await partnersToStore(ctx, em, scope, input)
      const settings = await clubSettings(ctx.container, scope)
      const before = existing ? snapshotOf(existing, stored) : null
      const now = new Date()
      const row =
        existing ??
        em.create(OpenEvent, {
          id: randomUUID(),
          ...scope,
          clubEventId: fact.id,
        })
      row.signupEnabled = input.signupEnabled
      row.signupClosesAt = input.signupClosesAt ? new Date(input.signupClosesAt) : null
      row.contactName = input.contactName ?? null
      row.contactEmail = input.contactEmail ?? null
      row.contactPhone = input.contactPhone ?? null
      row.rulesUrl = input.rulesUrl ?? null
      row.informationText = blankToNull(input.informationText)
      row.organizerPersonIds = organizerPersonIds
      row.partnerClubs = partnerClubs
      row.eventStartsAt = fact.startsAt ? new Date(fact.startsAt) : null
      row.eventEndsAt = fact.endsAt ? new Date(fact.endsAt) : null
      row.updatedAt = now
      if (!existing) em.persist(row)
      const byId = new Map(stored.map((category) => [category.id, category]))
      const live: OpenEventCategory[] = []
      for (const kept of plan.keep) {
        const category = byId.get(kept.id) as OpenEventCategory
        applyCategory(category, kept.input, kept.sortOrder)
        category.updatedAt = now
        live.push(category)
      }
      for (const created of plan.create) {
        const category = em.create(OpenEventCategory, {
          id: randomUUID(),
          ...scope,
          openEventId: row.id,
          name: created.input.name,
          kind: created.input.kind,
          birthYearFrom: created.input.birthYearFrom,
          birthYearTo: created.input.birthYearTo,
          feeStandard: created.input.feeStandard,
          currency: settings.currency,
          sortOrder: created.sortOrder,
        })
        applyCategory(category, created.input, created.sortOrder)
        em.persist(category)
        live.push(category)
      }
      for (const id of plan.remove) {
        const category = byId.get(id) as OpenEventCategory
        category.deletedAt = now
        category.updatedAt = now
      }
      live.sort((a, b) => a.sortOrder - b.sortOrder)
      return { entity: row, actingRole, before, after: snapshotOf(row, live) }
    })
    await emitSaved(result.entity)
    return result
  },
  buildLog: async ({ result }) => {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('open_events.audit.events.save', 'Save the sign-up settings of a club event'),
      resourceKind: OPEN_EVENT_RESOURCE_KIND,
      resourceId: result.entity.id,
      tenantId: result.entity.tenantId,
      organizationId: result.entity.organizationId,
      snapshotBefore: result.before,
      snapshotAfter: result.after,
      payload: { undo: { before: result.before, after: result.after } },
      context: { actingRole: result.actingRole, clubEventId: result.entity.clubEventId },
    }
  },
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeReplay(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const { row, em, scope } = await authorizeReplay(ctx, logEntry.resourceId)
    const before = logEntry.snapshotBefore as OpenEventSnapshot | null | undefined
    const now = new Date()
    const current = await liveCategories(em, scope, row.id)
    if (!before) {
      // The first save's undo: the event has no sign-up settings again.
      row.deletedAt = now
      row.updatedAt = now
      for (const category of current) {
        category.deletedAt = now
        category.updatedAt = now
      }
      await em.flush()
      await emitSaved(row)
      return
    }
    row.signupEnabled = before.signupEnabled
    row.signupClosesAt = before.signupClosesAt ? new Date(before.signupClosesAt) : null
    row.contactName = before.contactName
    row.contactEmail = before.contactEmail
    row.contactPhone = before.contactPhone
    row.rulesUrl = before.rulesUrl
    row.informationText = before.informationText
    row.organizerPersonIds = [...before.organizerPersonIds]
    row.partnerClubs = before.partnerClubs.map((club) => ({ ...club }))
    row.updatedAt = now
    const wanted = new Set(before.categories.map((category) => category.id))
    for (const category of current) {
      if (wanted.has(category.id)) continue
      category.deletedAt = now
      category.updatedAt = now
    }
    const rows = await em.find(OpenEventCategory, { ...scope, openEventId: row.id, id: { $in: [...wanted] } })
    const byId = new Map(rows.map((category) => [category.id, category]))
    for (const snapshot of before.categories) {
      const category = byId.get(snapshot.id)
      if (!category) continue
      category.name = snapshot.name
      category.kind = snapshot.kind
      category.birthYearFrom = snapshot.birthYearFrom
      category.birthYearTo = snapshot.birthYearTo
      category.places = snapshot.places
      category.feeStandard = snapshot.feeStandard
      category.feeMember = snapshot.feeMember
      category.feePartner = snapshot.feePartner
      category.currency = snapshot.currency
      category.sortOrder = snapshot.sortOrder
      category.deletedAt = null
      category.updatedAt = now
    }
    await em.flush()
    await emitSaved(row)
  },
}

/** The undo is authorized like the save: an organiser of the event, on today's grants. */
async function authorizeReplay(
  ctx: CommandRuntimeContext,
  id: string | null | undefined,
): Promise<{ row: OpenEvent; em: EntityManager; scope: OpenEventsScope }> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] open event replay needs the replay transaction and the id')
  const scope = trustedScopeOf(ctx)
  if (!scope) return openEventsErrors.throw('open_event_not_found')
  const row = await em.findOne(OpenEvent, { id, ...scope, deletedAt: null }, { lockMode: LockMode.PESSIMISTIC_WRITE })
  if (!row) return openEventsErrors.throw('open_event_not_found')
  const fact = await clubEventFact(ctx.container, scope, row.clubEventId, em)
  const grants = await scopeContract.resolve(ctx, { em })
  if (!fact || !organiserRole(grants, fact, row.organizerPersonIds)) {
    return openEventsErrors.throw('open_event_not_found')
  }
  return { row, em, scope }
}

function emitSaved(row: OpenEvent): Promise<void> {
  const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
  return emitOpenEventsEvent(
    'open_events.event.saved',
    { id: row.id, clubEventId: row.clubEventId, ...scope },
    { persistent: true, ...scope },
  )
}

registerCommand(saveOpenEventCommand)
