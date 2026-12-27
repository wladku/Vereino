// `people.guardianships.create|update|end|set_consents` (club spec glossary *Legal guardianship* and *Consents*, *Data
// Models* → `people_guardianships`; #26). The club administrator links a guardian and a ward with the relation, the
// primary-payer flag and the consents, changes them and ends the guardianship through `valid_to` (never deleted).
// At most one primary payer per ward at a time: overlapping periods are refused with 409
// `guardianship_primary_payer_conflict` under the ward's row lock, and the partial unique index backs the open-ended
// case. The same guardian and ward are linked once at a time (409 `guardianship_duplicate`) and links never chain: a
// person with a live guardian is not a guardian, a live guardian is not a ward (422, `assertLinkAllowed`). A guardian
// of the ward (or the administrator) changes the consents through `set_consents`; the ward cannot.
// Consents follow the P-08 transitions and record who changed them and when. The `people.guardianship.*` events let
// the role sync grant `vereino_payer` to an adult guardian with an account. The event photos spec (#871): only the
// guardian of the row grants `image`, staff only record a withdrawal with a note (BR-I05); every decision is appended to
// `people_consent_events` in the same transaction (DD-I07), an undo never lifts an image withdrawal (BR-I06), and an
// image withdrawal emits `people.consent.image_withdrawn` after the commit.
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { emitCrudSideEffects, emitCrudUndoSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import { notFound } from '@open-mercato/shared/lib/crud/errors'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { endsBefore, isInvertedPeriod, type ActingRole, type GrantKind, type Scope } from '@vereino/core'
import { authorizeScoped, foundationErrors, type AuthorizeScopedSpec } from '@/modules/foundation'
import { peopleErrors } from '../api/errors'
import { Guardianship, Person, type PersonConsentEvent } from '../data/entities'
import {
  guardianshipConsentsSchema,
  guardianshipCreateSchema,
  guardianshipEndSchema,
  guardianshipUpdateSchema,
} from '../data/validators'
import { consentDecisionRole, imageChangeProblem, ownerImageGrantBase } from '../lib/image-consent'
import {
  applyConsentChanges,
  changedConsents,
  firstOverlapping,
  parseStoredConsents,
  restoreConsentsKeepingWithdrawals,
  subjectOnlyChanges,
  withdraws,
  type ConsentChanges,
  type StoredConsents,
} from '../lib/people-rules'
import { clubToday } from '../services/club-clock'
import { emitImageWithdrawals, recordConsentEvents, type ConsentDecision } from '../services/consent-events'
import { emitMedicalUpdated } from '../services/medical'
import {
  actorPersonId,
  guardianshipEvents,
  guardianshipSnapshot,
  guardianshipTarget,
  inWriteTransaction,
  isUniqueViolation,
  loadGuardianshipLocked,
  loadPersonLocked,
  lockPerson,
  sessionOrJob,
  type GuardianshipSnapshot,
} from './shared'

const RESOURCE_KIND = 'people.guardianship'
/** Links, flags and periods: the club administrator only. */
const MANAGE_KINDS = ['club_admin'] as const
/** Consents: a guardian of the ward or the club administrator, least-privileged first (DD-F08). */
const CONSENT_KINDS = ['guardian', 'club_admin'] as const

type ClubScope = { tenantId: string; organizationId: string }
type Period = { validFrom: string; validTo: string | null }

export type GuardianshipCommandResult = {
  guardianship: Guardianship
  actingRole: ActingRole
  before: GuardianshipSnapshot | null
  /** The ward whose medical certificate date a `medical` withdrawal cleared (BR-O1, #682). */
  medicalClearedWard?: Person | null
  /** The consent decisions appended by the command (DD-I07, #871); emitted after the commit. */
  consentEvents?: PersonConsentEvent[]
}

/** Clears the ward's medical certificate date under its row lock; the ward when a date was cleared, else null. */
async function clearWardMedicalDate(
  em: EntityManager,
  ctx: CommandRuntimeContext,
  wardPersonId: string,
): Promise<Person | null> {
  const ward = await loadPersonLocked(em, ctx, wardPersonId, { lockMode: LockMode.PESSIMISTIC_WRITE })
  if (!ward?.medicalValidUntil) return null
  ward.medicalValidUntil = null
  ward.updatedAt = new Date()
  return ward
}

/**
 * 409 `guardianship_primary_payer_conflict` when another live primary-payer guardianship of the ward overlaps the
 * period. The caller holds the ward's row lock (`lockPerson`), which serializes every payer write of the ward.
 */
async function assertPrimaryPayerFree(
  em: EntityManager,
  scope: ClubScope,
  wardPersonId: string,
  period: Period,
  exceptId: string | null,
): Promise<void> {
  const others = await em.find(
    Guardianship,
    {
      ...scope,
      wardPersonId,
      isPrimaryPayer: true,
      deletedAt: null,
      ...(exceptId ? { id: { $ne: exceptId } } : {}),
    },
    { fields: ['id', 'validFrom', 'validTo'] },
  )
  const periods = others.map((row) => ({ validFrom: row.validFrom, validTo: row.validTo ?? null }))
  if (firstOverlapping(period, periods)) await peopleErrors.throw('guardianship_primary_payer_conflict')
}

/**
 * The link rules of a guardianship over its period (#26 follow-up, owner's decision 2026-11-03): the same guardian and
 * ward once at a time (409 `guardianship_duplicate`), and no chains — a person with a live guardian is not a guardian
 * (422 `guardianship_guardian_is_ward`) and a live guardian is not a ward (422 `guardianship_ward_is_guardian`). Ended
 * periods do not count. The caller holds both persons' row locks (`lockPair`).
 */
async function assertLinkAllowed(
  em: EntityManager,
  scope: ClubScope,
  link: { guardianPersonId: string; wardPersonId: string },
  period: Period,
  exceptId: string | null,
): Promise<void> {
  const rows = await em.find(
    Guardianship,
    {
      ...scope,
      deletedAt: null,
      ...(exceptId ? { id: { $ne: exceptId } } : {}),
      $or: [
        { guardianPersonId: link.guardianPersonId, wardPersonId: link.wardPersonId },
        { wardPersonId: link.guardianPersonId },
        { guardianPersonId: link.wardPersonId },
      ],
    },
    { fields: ['id', 'guardianPersonId', 'wardPersonId', 'validFrom', 'validTo'] },
  )
  type Link = { guardianPersonId: string; wardPersonId: string }
  const overlapping = (match: (row: Link) => boolean) =>
    firstOverlapping(
      period,
      rows.filter(match).map((row) => ({ validFrom: row.validFrom, validTo: row.validTo ?? null })),
    ) !== null
  if (overlapping((row) => row.guardianPersonId === link.guardianPersonId && row.wardPersonId === link.wardPersonId)) {
    await peopleErrors.throw('guardianship_duplicate')
  }
  if (overlapping((row) => row.wardPersonId === link.guardianPersonId)) {
    await peopleErrors.throw('guardianship_guardian_is_ward')
  }
  if (overlapping((row) => row.guardianPersonId === link.wardPersonId)) {
    await peopleErrors.throw('guardianship_ward_is_guardian')
  }
}

/**
 * Locks the guardian's and the ward's rows in a fixed order, so concurrent links of the same people serialize
 * without deadlocking; `false` when either person does not exist in the club.
 */
async function lockPair(em: EntityManager, scope: ClubScope, personIds: readonly [string, string]): Promise<boolean> {
  let found = true
  for (const personId of [...personIds].sort()) found = (await lockPerson(em, scope, personId)) && found
  return found
}

/** The partial unique index is the backstop of the payer rule: its violation answers the same 409. */
async function mapPayerViolation<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error: unknown) {
    if (isUniqueViolation(error)) return peopleErrors.throw('guardianship_primary_payer_conflict')
    throw error
  }
}

type ConsentChangeContext = {
  ctx: CommandRuntimeContext
  /** Who changes them: only a guardian gives or withdraws the `medical` consent (BR-O1, #682). */
  actingRole: ActingRole
  /** The caller's scope: its `self` grant names who changed the consents. */
  actorScope: Scope
  clubScope: ClubScope
  /** The command's write transaction: the club clock reads on its connection (#836). */
  em: EntityManager
  /** The guardianship's period after the command. */
  period: Period
  /** The guardian of the row: the only one who grants `image` on it (BR-I05). */
  guardianPersonId: string
  /** A staff withdrawal's note (BR-I05). */
  note?: string | null
}

type ConsentChangeResult = { consents: StoredConsents; decisions: ConsentDecision[] }

/**
 * The consents after the requested changes, recorded with the acting person (P-08 transitions). A request that
 * changes something on a guardianship whose last day has passed → 409 `guardianship_ended`; a request that changes
 * nothing is accepted as it is.
 */
async function changeConsents(
  current: StoredConsents,
  changes: ConsentChanges | undefined,
  context: ConsentChangeContext,
): Promise<ConsentChangeResult> {
  if (!changes) return { consents: current, decisions: [] }
  const actor = actorPersonId(context.actorScope)
  // #1005: the guardian's grant replaces a grant staff recorded on the row (it never counted, BR-I04).
  const base = ownerImageGrantBase(current, changes, actor, context.guardianPersonId)
  const result = applyConsentChanges(base, changes, new Date(), actor)
  if (result.changed.length === 0) return { consents: current, decisions: [] }
  if (context.actingRole !== 'guardian' && subjectOnlyChanges(result.changed).length > 0) {
    await peopleErrors.throw('medical_consent_subject_only')
  }
  if (result.changed.includes('image')) {
    const problem = imageChangeProblem({
      granted: result.consents.image?.granted === true,
      actingRole: context.actingRole,
      actorPersonId: actor,
      owner: context.guardianPersonId,
      note: context.note,
    })
    if (problem === 'scope_denied') await foundationErrors.throw('scope_denied')
    else if (problem) await peopleErrors.throw(problem)
  }
  const today = await clubToday(context.ctx.container, context.clubScope, undefined, context.em)
  if (endsBefore(context.period, today)) await peopleErrors.throw('guardianship_ended')
  return {
    consents: result.consents,
    decisions: result.changed.map((kind) => ({ kind, granted: result.consents[kind]?.granted === true })),
  }
}

/** Appends the decisions on `row` to `people_consent_events` in the command's transaction (DD-I07). */
function recordGuardianshipDecisions(
  em: EntityManager,
  ctx: CommandRuntimeContext,
  row: Guardianship,
  decisions: readonly ConsentDecision[],
  actor: string | null,
  note?: string | null,
): Promise<PersonConsentEvent[]> {
  return recordConsentEvents(em, ctx.container, {
    scope: { tenantId: row.tenantId, organizationId: row.organizationId },
    subjectPersonId: row.wardPersonId,
    guardianshipId: row.id,
    decisions,
    byPersonId: actor,
    byRole: consentDecisionRole({ guardianship: true, actorPersonId: actor, owner: row.guardianPersonId }),
    note,
  })
}

function emitGuardianship(ctx: CommandRuntimeContext, row: Guardianship, action: 'created' | 'updated') {
  return emitCrudSideEffects({
    dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
    action,
    entity: row,
    identifiers: { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId },
    events: guardianshipEvents,
  })
}

function existingSpec<TSchema extends z.ZodType<{ id: string }>>(
  input: TSchema,
  ctx: CommandRuntimeContext,
  allowedKinds: readonly GrantKind[],
): AuthorizeScopedSpec<TSchema, Guardianship> {
  return {
    input,
    resourceKind: RESOURCE_KIND,
    allowedKinds,
    loadTarget: (parsed, em, lock) => loadGuardianshipLocked(em, ctx, parsed.id, lock),
    resolveTarget: (_parsed, row) => guardianshipTarget(row as Guardianship),
  }
}

async function authorizeGuardianshipReplay(
  ctx: CommandRuntimeContext,
  id: string | null | undefined,
  allowedKinds: readonly GrantKind[],
): Promise<Guardianship> {
  return (await authorizeGuardianshipReplayActor(ctx, id, allowedKinds)).row
}

/** `authorizeGuardianshipReplay` with the replaying person (the author of the consent events an undo appends). */
async function authorizeGuardianshipReplayActor(
  ctx: CommandRuntimeContext,
  id: string | null | undefined,
  allowedKinds: readonly GrantKind[],
): Promise<{ row: Guardianship; actor: string | null }> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] guardianship replay needs the replay transaction and the id')
  const spec = existingSpec(z.object({ id: z.uuid() }), ctx, allowedKinds)
  const { entity, scope } = await authorizeScoped(spec, { id }, ctx, em, { mode: 'replay' })
  const row = entity as Guardianship
  // An undo never writes consents back onto an anonymised ward's guardianship, nor revives a link of one (#308).
  const anonymized = await em.count(Person, {
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    id: { $in: [row.guardianPersonId, row.wardPersonId] },
    anonymizedAt: { $ne: null },
  })
  if (anonymized > 0) await peopleErrors.throw('person_anonymized')
  return { row, actor: actorPersonId(scope) }
}

async function buildGuardianshipLog(result: GuardianshipCommandResult, labelKey: string, fallback: string) {
  const { translate } = await resolveTranslations()
  const row = result.guardianship
  return {
    actionLabel: translate(labelKey, fallback),
    resourceKind: RESOURCE_KIND,
    resourceId: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    parentResourceKind: 'people.person',
    parentResourceId: row.wardPersonId,
    snapshotBefore: result.before,
    snapshotAfter: guardianshipSnapshot(row),
    context: { actingRole: result.actingRole },
  }
}

/**
 * Undo of an update or an end restores the relation, the payer flag, the consents and the period (the payer rule is
 * checked again); undo of a consent change restores the consents only. An image withdrawal stays (BR-I06), and every
 * consent the undo changes is appended as a correcting consent event by the undoing person (DD-I07).
 */
function restoreGuardianship(allowedKinds: readonly GrantKind[], restores: 'all' | 'consents') {
  return async (ctx: CommandRuntimeContext, before: GuardianshipSnapshot | null | undefined): Promise<void> => {
    if (!before?.id) throw new Error('[internal] missing guardianship snapshot for undo')
    const { row, actor } = await authorizeGuardianshipReplayActor(ctx, before.id, allowedKinds)
    const em = ctx.transactionalEm as EntityManager
    if (restores === 'all') {
      const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
      const period = { validFrom: before.validFrom, validTo: before.validTo }
      await lockPair(em, scope, [row.guardianPersonId, row.wardPersonId])
      await assertLinkAllowed(em, scope, row, period, row.id)
      if (before.isPrimaryPayer) await assertPrimaryPayerFree(em, scope, row.wardPersonId, period, row.id)
      row.relation = before.relation
      row.isPrimaryPayer = before.isPrimaryPayer
      row.validFrom = period.validFrom
      row.validTo = period.validTo
    }
    const current = parseStoredConsents(row.consents)
    const restored = restoreConsentsKeepingWithdrawals(current, parseStoredConsents(before.consents))
    row.consents = restored
    row.updatedAt = new Date()
    const events = await recordGuardianshipDecisions(em, ctx, row, changedConsents(current, restored), actor)
    await mapPayerViolation(() => em.flush())
    await emitImageWithdrawals(events)
    await emitCrudUndoSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'updated',
      entity: row,
      identifiers: { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId },
      events: guardianshipEvents,
    })
  }
}

const restoreManaged = restoreGuardianship(MANAGE_KINDS, 'all')
const restoreConsents = restoreGuardianship(CONSENT_KINDS, 'consents')

const createGuardianshipCommand: CommandHandler<Record<string, unknown>, GuardianshipCommandResult> = {
  id: 'people.guardianships.create',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const id = randomUUID()
    const result = await mapPayerViolation(() =>
      inWriteTransaction(ctx, 'people.guardianships.create', async (em) => {
        const authorized = await authorizeScoped(
          {
            input: guardianshipCreateSchema,
            resourceKind: RESOURCE_KIND,
            // A job context: the accept of an application, after `enrolment` authorized its decider (#800).
            ...sessionOrJob(ctx, MANAGE_KINDS),
            resolveTarget: (parsed, _entity, scope) => ({ id, ...scope, personId: parsed.wardPersonId }),
          },
          rawInput,
          ctx,
          em,
        )
        const { parsed, tenantId, organizationId } = authorized
        if (parsed.guardianPersonId === parsed.wardPersonId) await peopleErrors.throw('guardianship_self')
        const scope = { tenantId, organizationId }
        // Both row locks serialize the link and primary-payer checks of concurrent writes for the same people.
        if (!(await lockPair(em, scope, [parsed.guardianPersonId, parsed.wardPersonId]))) {
          const { translate } = await resolveTranslations()
          throw notFound(translate('foundation.errors.not_found', 'Not found'))
        }
        const period = { validFrom: parsed.validFrom, validTo: parsed.validTo ?? null }
        await assertLinkAllowed(em, scope, parsed, period, null)
        if (parsed.isPrimaryPayer) await assertPrimaryPayerFree(em, scope, parsed.wardPersonId, period, null)
        const changed = await changeConsents({}, parsed.consents, {
          ctx,
          actingRole: authorized.actingRole,
          actorScope: authorized.scope,
          clubScope: scope,
          em,
          period,
          guardianPersonId: parsed.guardianPersonId,
        })
        const guardianship = em.create(Guardianship, {
          id,
          tenantId,
          organizationId,
          guardianPersonId: parsed.guardianPersonId,
          wardPersonId: parsed.wardPersonId,
          relation: parsed.relation,
          isPrimaryPayer: parsed.isPrimaryPayer,
          consents: changed.consents,
          validFrom: period.validFrom,
          validTo: period.validTo,
        })
        em.persist(guardianship)
        const consentEvents = await recordGuardianshipDecisions(
          em,
          ctx,
          guardianship,
          changed.decisions,
          actorPersonId(authorized.scope),
        )
        return { guardianship, actingRole: authorized.actingRole, before: null, consentEvents }
      }),
    )
    await emitGuardianship(ctx, result.guardianship, 'created')
    await emitImageWithdrawals(result.consentEvents ?? [])
    return result
  },
  buildLog: ({ result }) => buildGuardianshipLog(result, 'people.audit.guardianships.create', 'Add a guardianship'),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeGuardianshipReplay(ctx, logEntry.resourceId, MANAGE_KINDS)
  },
  async undo({ ctx, logEntry }) {
    const row = await authorizeGuardianshipReplay(ctx, logEntry.resourceId, MANAGE_KINDS)
    row.deletedAt = new Date()
    await ctx.transactionalEm?.flush()
    await emitCrudUndoSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'deleted',
      entity: row,
      identifiers: { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId },
      events: guardianshipEvents,
    })
  },
}

const updateGuardianshipCommand: CommandHandler<Record<string, unknown>, GuardianshipCommandResult> = {
  id: 'people.guardianships.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await mapPayerViolation(() =>
      inWriteTransaction(ctx, 'people.guardianships.update', async (em) => {
        const spec = existingSpec(guardianshipUpdateSchema, ctx, MANAGE_KINDS)
        const authorized = await authorizeScoped(spec, rawInput, ctx, em)
        const row = authorized.entity as Guardianship
        const before = guardianshipSnapshot(row)
        const patch = authorized.parsed
        const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
        const period = {
          validFrom: patch.validFrom ?? row.validFrom,
          validTo: patch.validTo !== undefined ? patch.validTo : (row.validTo ?? null),
        }
        if (isInvertedPeriod(period.validFrom, period.validTo)) await foundationErrors.throw('validity_inverted')
        const isPrimaryPayer = patch.isPrimaryPayer ?? row.isPrimaryPayer
        await lockPair(em, scope, [row.guardianPersonId, row.wardPersonId])
        await assertLinkAllowed(em, scope, row, period, row.id)
        if (isPrimaryPayer) await assertPrimaryPayerFree(em, scope, row.wardPersonId, period, row.id)
        const changed = await changeConsents(before.consents, patch.consents, {
          ctx,
          actingRole: authorized.actingRole,
          actorScope: authorized.scope,
          clubScope: scope,
          em,
          period,
          guardianPersonId: row.guardianPersonId,
          note: patch.note,
        })
        if (patch.relation !== undefined) row.relation = patch.relation
        row.isPrimaryPayer = isPrimaryPayer
        row.consents = changed.consents
        row.validFrom = period.validFrom
        row.validTo = period.validTo
        row.updatedAt = new Date()
        const consentEvents = await recordGuardianshipDecisions(
          em,
          ctx,
          row,
          changed.decisions,
          actorPersonId(authorized.scope),
          patch.note,
        )
        return { guardianship: row, actingRole: authorized.actingRole, before, consentEvents }
      }),
    )
    await emitGuardianship(ctx, result.guardianship, 'updated')
    await emitImageWithdrawals(result.consentEvents ?? [])
    return result
  },
  buildLog: ({ result }) => buildGuardianshipLog(result, 'people.audit.guardianships.update', 'Change a guardianship'),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeGuardianshipReplay(ctx, logEntry.resourceId, MANAGE_KINDS)
  },
  async undo({ ctx, logEntry }) {
    await restoreManaged(ctx, logEntry.snapshotBefore as GuardianshipSnapshot | null | undefined)
  },
}

/** Ends a guardianship: `valid_to` becomes its last active day (default: today in the club zone). */
const endGuardianshipCommand: CommandHandler<Record<string, unknown>, GuardianshipCommandResult> = {
  id: 'people.guardianships.end',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'people.guardianships.end', async (em) => {
      const spec = existingSpec(guardianshipEndSchema, ctx, MANAGE_KINDS)
      const authorized = await authorizeScoped(spec, rawInput, ctx, em)
      const row = authorized.entity as Guardianship
      const before = guardianshipSnapshot(row)
      const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      const validTo = authorized.parsed.validTo ?? (await clubToday(ctx.container, scope, undefined, em))
      if (isInvertedPeriod(row.validFrom, validTo)) await foundationErrors.throw('validity_inverted')
      row.validTo = validTo
      row.updatedAt = new Date()
      return { guardianship: row, actingRole: authorized.actingRole, before }
    })
    await emitGuardianship(ctx, result.guardianship, 'updated')
    return result
  },
  buildLog: ({ result }) => buildGuardianshipLog(result, 'people.audit.guardianships.end', 'End a guardianship'),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeGuardianshipReplay(ctx, logEntry.resourceId, MANAGE_KINDS)
  },
  async undo({ ctx, logEntry }) {
    await restoreManaged(ctx, logEntry.snapshotBefore as GuardianshipSnapshot | null | undefined)
  },
}

/**
 * A guardian of the ward or the club administrator grants or withdraws consents (club spec glossary *Consents*): the
 * ward, a coordinator and a former guardian get 403 `scope_denied`; the acting role (`guardian` or `club_admin`) goes
 * into the log.
 */
const setConsentsCommand: CommandHandler<Record<string, unknown>, GuardianshipCommandResult> = {
  id: 'people.guardianships.set_consents',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'people.guardianships.set_consents', async (em) => {
      const spec = existingSpec(guardianshipConsentsSchema, ctx, CONSENT_KINDS)
      const authorized = await authorizeScoped(spec, rawInput, ctx, em)
      const row = authorized.entity as Guardianship
      const before = guardianshipSnapshot(row)
      const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
      const changed = await changeConsents(before.consents, authorized.parsed.consents, {
        ctx,
        actingRole: authorized.actingRole,
        actorScope: authorized.scope,
        clubScope: scope,
        em,
        period: { validFrom: row.validFrom, validTo: row.validTo ?? null },
        guardianPersonId: row.guardianPersonId,
        note: authorized.parsed.note,
      })
      row.consents = changed.consents
      row.updatedAt = new Date()
      const consentEvents = await recordGuardianshipDecisions(
        em,
        ctx,
        row,
        changed.decisions,
        actorPersonId(authorized.scope),
        authorized.parsed.note,
      )
      // A guardian's withdrawal of the `medical` consent clears the ward's date (BR-O1, #682), whatever another
      // guardian decided: the date is entered again once a consent is in force.
      const ward =
        withdraws(authorized.parsed.consents, 'medical') &&
        parseStoredConsents(before.consents).medical?.granted === true &&
        !row.consents.medical?.granted
          ? await clearWardMedicalDate(em, ctx, row.wardPersonId)
          : null
      return { guardianship: row, actingRole: authorized.actingRole, before, medicalClearedWard: ward, consentEvents }
    })
    await emitGuardianship(ctx, result.guardianship, 'updated')
    if (result.medicalClearedWard) await emitMedicalUpdated(ctx, result.medicalClearedWard)
    await emitImageWithdrawals(result.consentEvents ?? [])
    return result
  },
  buildLog: ({ result }) =>
    buildGuardianshipLog(result, 'people.audit.guardianships.set_consents', 'Change the consents'),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeGuardianshipReplay(ctx, logEntry.resourceId, CONSENT_KINDS)
  },
  async undo({ ctx, logEntry }) {
    await restoreConsents(ctx, logEntry.snapshotBefore as GuardianshipSnapshot | null | undefined)
  },
}

registerCommand(createGuardianshipCommand)
registerCommand(updateGuardianshipCommand)
registerCommand(endGuardianshipCommand)
registerCommand(setConsentsCommand)
