// `people.persons.create` and `people.persons.update` (foundation spec DD-F18, P-02, P-09; TEST-F01, TEST-F06). Each
// `execute` calls `authorizeScoped` first inside its write transaction; the acting role goes into the result and
// `buildLog` writes it to the log's `context.actingRole`; undo re-checks the current scope in `authorizeReplay`.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { emitCrudSideEffects, emitCrudUndoSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { hashForLookup } from '@open-mercato/shared/lib/encryption/aes'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { assertSupportedLocale, authorizeScoped, type AuthorizeScopedSpec } from '@/modules/foundation'
import { peopleErrors } from '../api/errors'
import { Person } from '../data/entities'
import { personCreateSchema, personUpdateSchema } from '../data/validators'
import { personExternalId, personPesel } from '../encryption'
import {
  personCreateRedoProjection,
  personUpdateRedoInput,
  personUpdateRedoProjection,
  type PersonRedoSnapshot,
} from '../lib/audit-redo'
import { isValidPesel } from '../lib/people-rules'
import {
  assertNotAnonymized,
  assertPhoneAllowed,
  inWriteTransaction,
  isUniqueViolation,
  loadPersonLocked,
  personEvents,
  personIndexer,
  personSnapshot,
  personTarget,
  sessionOrJob,
  type PersonSnapshot,
} from './shared'

const RESOURCE_KIND = 'people.person'

export type PersonCommandResult = { person: Person; actingRole: ActingRole; before: PersonSnapshot | null }

/** 422 for a malformed PESEL, 409 when another live person of the organization has the same one (by hash). */
async function assertPeselAvailable(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  pesel: string,
  exceptPersonId: string | null,
): Promise<void> {
  if (!isValidPesel(pesel)) await peopleErrors.throw('pesel_invalid')
  const duplicate = await em.findOne(
    Person,
    {
      ...scope,
      deletedAt: null,
      peselHash: { $in: personPesel.lookup(pesel) },
      ...(exceptPersonId ? { id: { $ne: exceptPersonId } } : {}),
    },
    { fields: ['id'] },
  )
  if (duplicate) await peopleErrors.throw('pesel_duplicate')
}

/** 409 when another live person of the organization has the same import identifier (by hash, #28). */
async function assertExternalIdAvailable(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  externalId: string,
  exceptPersonId: string | null,
): Promise<void> {
  const duplicate = await em.findOne(
    Person,
    {
      ...scope,
      deletedAt: null,
      externalIdHash: { $in: personExternalId.lookup(externalId) },
      ...(exceptPersonId ? { id: { $ne: exceptPersonId } } : {}),
    },
    { fields: ['id'] },
  )
  if (duplicate) await peopleErrors.throw('external_id_duplicate')
}

/** The unique indexes are the backstop of both checks: a race answers the same 409. */
async function mapUniqueViolation<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error: unknown) {
    if (!isUniqueViolation(error)) throw error
    const external = error instanceof Error && error.message.includes('external_id_hash')
    return peopleErrors.throw(external ? 'external_id_duplicate' : 'pesel_duplicate')
  }
}

function emitPersonSideEffects(ctx: CommandRuntimeContext, person: Person, action: 'created' | 'updated' | 'deleted') {
  return emitCrudSideEffects({
    dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
    action,
    entity: person,
    identifiers: { id: person.id, tenantId: person.tenantId, organizationId: person.organizationId },
    events: personEvents,
    indexer: personIndexer,
  })
}

/** Replay check shared by undo of create and update: the target person, allowed grants as in `execute`. */
function personReplaySpec(
  ctx: CommandRuntimeContext,
  allowedKinds: AuthorizeScopedSpec<z.ZodType, Person>['allowedKinds'],
): AuthorizeScopedSpec<z.ZodType<{ id: string }>, Person> {
  return {
    input: z.object({ id: z.uuid() }),
    resourceKind: RESOURCE_KIND,
    allowedKinds,
    loadTarget: (parsed, em, lock) => loadPersonLocked(em, ctx, parsed.id, lock),
    resolveTarget: (_parsed, entity) => personTarget(entity as Person),
  }
}

async function authorizePersonReplay(
  ctx: CommandRuntimeContext,
  personId: string | null | undefined,
  allowedKinds: AuthorizeScopedSpec<z.ZodType, Person>['allowedKinds'],
): Promise<Person> {
  const em = ctx.transactionalEm
  if (!em || !personId) throw new Error('[internal] person replay needs the replay transaction and the person id')
  const { entity } = await authorizeScoped(personReplaySpec(ctx, allowedKinds), { id: personId }, ctx, em, {
    mode: 'replay',
  })
  // An undo never writes an anonymised person's data back (#308).
  await assertNotAnonymized(entity)
  return entity as Person
}

const CREATE_KINDS = ['club_admin'] as const

const createPersonCommand: CommandHandler<Record<string, unknown>, PersonCommandResult> = {
  id: 'people.persons.create',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const id = randomUUID()
    const result = await mapUniqueViolation(() =>
      inWriteTransaction(ctx, 'people.persons.create', async (em) => {
        const authorized = await authorizeScoped(
          {
            input: personCreateSchema,
            resourceKind: RESOURCE_KIND,
            // A job context: the accept of an application, after `enrolment` authorized its decider (#800).
            ...sessionOrJob(ctx, CREATE_KINDS),
            resolveTarget: (_parsed, _entity, scope) => ({ id, ...scope, personId: id }),
          },
          rawInput,
          ctx,
          em,
        )
        const { parsed, tenantId, organizationId } = authorized
        const pesel = parsed.pesel ?? null
        if (pesel) await assertPeselAvailable(em, { tenantId, organizationId }, pesel, null)
        const externalId = parsed.externalId ?? null
        if (externalId) await assertExternalIdAvailable(em, { tenantId, organizationId }, externalId, null)
        const preferredLocale = parsed.preferredLocale ? await assertSupportedLocale(parsed.preferredLocale) : null
        await assertPhoneAllowed(parsed.phone, null)
        const person = em.create(Person, {
          id,
          tenantId,
          organizationId,
          firstName: parsed.firstName,
          lastName: parsed.lastName,
          preferredLocale,
          birthDate: parsed.birthDate ?? null,
          email: parsed.email ?? null,
          phone: parsed.phone ?? null,
          notes: parsed.notes ?? null,
          pesel,
          externalId,
          // The platform fills the lookup hashes when a row is updated, but not on this insert in every context (a
          // person created by a job command had none, #968), so the duplicate checks above and the unique indexes
          // would miss it. The value is the one the platform writes (`hashForLookup` of the plain text).
          peselHash: pesel ? hashForLookup(pesel) : null,
          externalIdHash: externalId ? hashForLookup(externalId) : null,
        })
        em.persist(person)
        return { person, actingRole: authorized.actingRole, before: null }
      }),
    )
    await emitPersonSideEffects(ctx, result.person, 'created')
    return result
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.persons.create', 'Create person'),
      resourceKind: RESOURCE_KIND,
      resourceId: result.person.id,
      tenantId: result.person.tenantId,
      organizationId: result.person.organizationId,
      snapshotAfter: personSnapshot(result.person),
      context: { actingRole: result.actingRole },
      // No raw input in the audit log: it holds the names, the birth date, the PESEL and the contact data (#1664).
      // A redo of the create is refused anyway: the undone person is soft-deleted and `authorizeReplay` finds none.
      redoInput: personCreateRedoProjection(),
    }
  },
  async authorizeReplay({ ctx, logEntry }) {
    await authorizePersonReplay(ctx, logEntry.resourceId, CREATE_KINDS)
  },
  async undo({ ctx, logEntry }) {
    const person = await authorizePersonReplay(ctx, logEntry.resourceId, CREATE_KINDS)
    person.deletedAt = new Date()
    await ctx.transactionalEm?.flush()
    await emitCrudUndoSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'deleted',
      entity: person,
      identifiers: { id: person.id, tenantId: person.tenantId, organizationId: person.organizationId },
      events: personEvents,
      indexer: personIndexer,
    })
  },
}

/** Least-privileged first (DD-F08): an administrator editing her own ward is recorded as `guardian`. */
const UPDATE_KINDS = ['self', 'guardian', 'club_admin'] as const

const updatePersonCommand: CommandHandler<Record<string, unknown>, PersonCommandResult> = {
  id: 'people.persons.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await mapUniqueViolation(() =>
      inWriteTransaction(ctx, 'people.persons.update', async (em) => {
        const authorized = await authorizeScoped(
          {
            input: personUpdateSchema,
            resourceKind: RESOURCE_KIND,
            allowedKinds: UPDATE_KINDS,
            loadTarget: (parsed, txEm, lock) => loadPersonLocked(txEm, ctx, parsed.id, lock),
            resolveTarget: (_parsed, entity) => personTarget(entity as Person),
            expectedUpdatedAt: (parsed) => parsed.expectedUpdatedAt,
          },
          rawInput,
          ctx,
          em,
        )
        const person = authorized.entity as Person
        await assertNotAnonymized(person)
        const before = personSnapshot(person)
        const patch = authorized.parsed
        if (patch.firstName !== undefined) person.firstName = patch.firstName
        if (patch.lastName !== undefined) person.lastName = patch.lastName
        if (patch.preferredLocale !== undefined) {
          person.preferredLocale = patch.preferredLocale ? await assertSupportedLocale(patch.preferredLocale) : null
        }
        if (patch.birthDate !== undefined) person.birthDate = patch.birthDate
        if (patch.email !== undefined) person.email = patch.email
        if (patch.phone !== undefined) {
          // The profile's rule (#191): only a changed number is checked, so a value stored before it stays editable.
          await assertPhoneAllowed(patch.phone, person.phone)
          person.phone = patch.phone
        }
        if (patch.notes !== undefined) person.notes = patch.notes
        if (patch.pesel !== undefined) {
          const pesel = patch.pesel
          if (pesel) {
            await assertPeselAvailable(
              em,
              { tenantId: authorized.tenantId, organizationId: authorized.organizationId },
              pesel,
              person.id,
            )
            person.pesel = pesel
          } else {
            person.pesel = null
            person.peselHash = null
          }
        }
        if (patch.externalId !== undefined) {
          const externalId = patch.externalId
          if (externalId) {
            await assertExternalIdAvailable(
              em,
              { tenantId: authorized.tenantId, organizationId: authorized.organizationId },
              externalId,
              person.id,
            )
            person.externalId = externalId
          } else {
            person.externalId = null
            person.externalIdHash = null
          }
        }
        person.updatedAt = new Date()
        return { person, actingRole: authorized.actingRole, before }
      }),
    )
    await emitPersonSideEffects(ctx, result.person, 'updated')
    return result
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.persons.update', 'Update person'),
      resourceKind: RESOURCE_KIND,
      resourceId: result.person.id,
      tenantId: result.person.tenantId,
      organizationId: result.person.organizationId,
      snapshotBefore: result.before,
      snapshotAfter: personSnapshot(result.person),
      context: { actingRole: result.actingRole },
      // The person id only (#1664): the raw input holds personal data; `redo` rebuilds it from `snapshotAfter`.
      redoInput: personUpdateRedoProjection(result.person.id),
    }
  },
  async authorizeReplay({ ctx, logEntry }) {
    await authorizePersonReplay(ctx, logEntry.resourceId, UPDATE_KINDS)
  },
  /** Puts back the fields the undo restored, from the entry's `snapshotAfter` (`lib/audit-redo.ts`, #1664). */
  async redo({ ctx, logEntry }) {
    const input = personUpdateRedoInput(logEntry.snapshotAfter as PersonRedoSnapshot | null | undefined)
    if (!input) throw new Error('[internal] missing person snapshot for redo')
    return updatePersonCommand.execute(input, ctx)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as PersonSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing person snapshot for undo')
    const person = await authorizePersonReplay(ctx, before.id, UPDATE_KINDS)
    person.firstName = before.firstName
    person.lastName = before.lastName
    person.preferredLocale = before.preferredLocale
    person.birthDate = before.birthDate
    person.email = before.email
    // Snapshots written before #26 carry no phone.
    if (before.phone !== undefined) person.phone = before.phone
    person.updatedAt = new Date()
    await ctx.transactionalEm?.flush()
    await emitCrudUndoSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'updated',
      entity: person,
      identifiers: { id: person.id, tenantId: person.tenantId, organizationId: person.organizationId },
      events: personEvents,
      indexer: personIndexer,
    })
  },
}

registerCommand(createPersonCommand)
registerCommand(updatePersonCommand)
