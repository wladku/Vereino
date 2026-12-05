// Shared pieces of the `duties` commands (volunteer duty spec *API, Command, and Error Contracts*; #1126): the write
// transaction with the database backstops, the order of the checks (duties on → caller → session → grants or
// eligibility → minor → state), the row locks, the audit entry and the post-commit work. `authorizeScoped` parses the
// input, checks the trusted scope and the lock token; who may act on the record is decided here by grants, eligibility
// and ownership — never a role name.
import { LockMode, UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { z } from 'zod'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { findActingRole, type ActingRole, type GrantKind, type Scope } from '@vereino/core'
import { authorizeScoped, scopeContract, trustedScopeOf, type TrustedScope } from '@/modules/foundation'
import { dutiesErrors } from '../api/errors'
import { DutySignup, DutySlot } from '../data/entities'
import { emitDutiesEvent, type DutiesEventId } from '../events'
import type { AudienceCircle } from '../lib/eligibility'
import type { SessionWindow, SlotAudience } from '../lib/rules'
import { clubEventParts, sessionFacts, type DutiesScope, type OccurrenceFact } from '../services/directory'
import { enqueueNotices, publishNotices, type DutyNotice } from '../services/notify'
import {
  NOBODY,
  assertDutiesOn,
  isEventCoordinator,
  isSessionStaff,
  loadClubEvent,
  loadSession,
  type DutiesOn,
  type SessionContext,
} from '../services/session'

export const SLOT_RESOURCE_KIND = 'duties.slot'
export const SIGNUP_RESOURCE_KIND = 'duties.signup'
export const SETTINGS_RESOURCE_KIND = 'duties.settings'
export const TEMPLATE_RESOURCE_KIND = 'duties.template'

/** Runs `phase` in one write transaction (the replay transaction when the command bus provides one). */
export async function inWriteTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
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
    // The database backstops of *Proposed Solution* 4: one active sign-up per person and slot, `taken ≤ capacity`; and
    // one live template name per section (phase 2, #1127).
    if (error instanceof UniqueConstraintViolationException) {
      if (error.message.includes('duties_templates_name_unique'))
        return dutiesErrors.throw('duties_template_name_taken')
      return dutiesErrors.throw('duties_already_signed_up')
    }
    if (error instanceof Error && error.message.includes('duties_slots_taken_check')) {
      return dutiesErrors.throw('duties_slot_full')
    }
    throw error
  }
  if (!('value' in box)) throw new Error('[internal] the write transaction produced no result: ' + label)
  return box.value as T
}

/** The trusted scope of the command, or 404 (an unscoped caller never reaches duties data). */
export async function dutiesScope(ctx: CommandRuntimeContext): Promise<TrustedScope> {
  const scope = trustedScopeOf(ctx)
  if (!scope) return dutiesErrors.throw('duties_session_not_found')
  return scope
}

export type WriteContext = {
  scope: DutiesScope
  on: DutiesOn
  grants: Scope
  /** The person the caller is (`self` grant); null for an account linked to no person (an administrator may be one). */
  personId: string | null
  userId: string | null
  now: Date
}

/** Duties on (404), the caller's grants and person; the first checks of every write. */
export async function prepareWrite(ctx: CommandRuntimeContext, em: EntityManager): Promise<WriteContext> {
  const scope = await dutiesScope(ctx)
  const on = await assertDutiesOn(ctx.container, scope, em)
  const grants = await scopeContract.resolve(ctx, { em })
  return {
    scope,
    on,
    grants,
    personId: grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null,
    userId: ctx.auth?.sub ?? null,
    now: new Date(),
  }
}

const WRITE_KINDS: readonly GrantKind[] = ['self', 'coach', 'coordinator', 'club_admin']

/**
 * Parses the input, checks the trusted scope and, for a loaded row, the lock token. The target is the organization (or
 * the row) with the caller's person: any of the caller's grants in this club passes; the record-level check follows.
 */
export async function authorizeWrite<TSchema extends z.ZodType, TEntity extends object & { updatedAt?: Date }>(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  rawInput: unknown,
  write: WriteContext,
  spec: {
    input: TSchema
    resourceKind: string
    loadTarget?: (parsed: z.output<TSchema>, em: EntityManager) => Promise<TEntity | null>
    expectedUpdatedAt?: (parsed: z.output<TSchema>) => string | undefined
  },
) {
  return authorizeScoped<TSchema, TEntity>(
    {
      input: spec.input,
      resourceKind: spec.resourceKind,
      allowedKinds: WRITE_KINDS,
      matchOptions: { clubWideKinds: ['coach', 'coordinator'] },
      ...(spec.loadTarget ? { loadTarget: spec.loadTarget } : {}),
      resolveTarget: (_parsed, entity, scope) => ({
        id: (entity as { id?: string } | null)?.id ?? scope.organizationId,
        ...scope,
        ...(write.personId ? { personId: write.personId } : {}),
      }),
      expectedUpdatedAt: spec.expectedUpdatedAt,
    },
    rawInput,
    ctx,
    em,
  )
}

/** The acting role of a staff write: the least privileged grant that covers the session. */
export function staffRole(
  write: WriteContext,
  session: Pick<OccurrenceFact, 'id' | 'groupId' | 'sectionId'>,
): ActingRole {
  return (
    findActingRole(write.grants, ['coach', 'coordinator', 'club_admin'], {
      id: session.id,
      ...write.scope,
      groupId: session.groupId,
      occurrenceId: session.id,
      sectionId: session.sectionId,
    }) ?? 'coach'
  )
}

/** The session of a slot with its audiences, or 404 with `code`. */
export async function sessionFor(
  ctx: CommandRuntimeContext,
  write: WriteContext,
  occurrenceId: string,
  em: EntityManager,
  code: 'duties_session_not_found' | 'duties_slot_not_found' | 'duties_signup_not_found',
): Promise<SessionContext> {
  const context = await loadSession(ctx.container, write.scope, occurrenceId, write.on, em, write.now)
  if (!context) return dutiesErrors.throw(code)
  return context
}

/**
 * What a slot sits on, as the slot commands need it (phase 5, REQ-VD16, #1130): a session, or a club event as a whole.
 * `status` is `planned` while the target takes writes; `window` bounds a slot's window (the session's times, or the
 * event's planned part sessions); `manage` says whether the caller manages its slots (staff of the session; for an
 * event its coordinator); `audience` composes who may take a slot of the given audience.
 */
export type SlotTarget = {
  kind: 'session' | 'event'
  id: string
  status: string | null
  window: SessionWindow | null
  manage: boolean
  actingRole: ActingRole
  sectionId: string | null
  audience(kind: SlotAudience): Promise<AudienceCircle>
  /** The session of a session target (its activity, group and section snapshots); null for an event. */
  session: OccurrenceFact | null
}

/** A session as a slot target, or 404 with `code`. */
export async function sessionTarget(
  ctx: CommandRuntimeContext,
  write: WriteContext,
  occurrenceId: string,
  em: EntityManager,
  code: 'duties_session_not_found' | 'duties_slot_not_found' | 'duties_signup_not_found',
): Promise<SlotTarget> {
  const context = await sessionFor(ctx, write, occurrenceId, em, code)
  return {
    kind: 'session',
    id: context.session.id,
    status: context.session.status,
    window: { startAt: new Date(context.session.startAt), endAt: new Date(context.session.endAt) },
    manage: isSessionStaff(write.grants, write.scope, context, write.personId),
    actingRole: staffRole(write, context.session),
    sectionId: context.session.sectionId,
    audience: (kind) => (kind === 'event' ? Promise.resolve(NOBODY) : context.audience(kind)),
    session: context.session,
  }
}

/** A club event as a whole as a slot target, or 404 with `code` (an unknown, removed or other-club event). */
export async function eventTarget(
  ctx: CommandRuntimeContext,
  write: WriteContext,
  clubEventId: string,
  em: EntityManager,
  code: 'duties_session_not_found' | 'duties_slot_not_found' | 'duties_signup_not_found',
): Promise<SlotTarget> {
  const context = await loadClubEvent(ctx.container, write.scope, clubEventId, write.on, em, write.now)
  if (!context) return dutiesErrors.throw(code)
  const target = { id: context.event.id, ...write.scope, sectionId: context.event.sectionId }
  return {
    kind: 'event',
    id: context.event.id,
    status: context.status,
    window: context.window,
    manage: isEventCoordinator(write.grants, write.scope, context.event),
    actingRole: findActingRole(write.grants, ['coordinator', 'club_admin'], target) ?? 'coordinator',
    sectionId: context.event.sectionId,
    audience: (kind) => (kind === 'event' ? context.audience() : Promise.resolve(NOBODY)),
    session: null,
  }
}

/** The target of an existing slot: its session, or its club event as a whole. */
export function targetOfSlot(
  ctx: CommandRuntimeContext,
  write: WriteContext,
  slot: Pick<DutySlot, 'occurrenceId' | 'clubEventId'>,
  em: EntityManager,
  code: 'duties_slot_not_found' | 'duties_signup_not_found',
): Promise<SlotTarget> {
  if (slot.clubEventId) return eventTarget(ctx, write, slot.clubEventId, em, code)
  return sessionTarget(ctx, write, slot.occurrenceId ?? '', em, code)
}

/**
 * The status of the slot's target now: its session's (null when the session is gone), or for a slot on a club event
 * `planned` while the event is planned with a planned part session.
 */
export async function slotTargetStatus(
  ctx: CommandRuntimeContext,
  scope: DutiesScope,
  slot: Pick<DutySlot, 'occurrenceId' | 'clubEventId'>,
  em: EntityManager,
): Promise<string | null> {
  if (slot.clubEventId) {
    const event = await clubEventParts(ctx.container, scope, slot.clubEventId, em)
    if (!event) return null
    const planned = event.status === 'planned' && event.sessions.some((session) => session.status === 'planned')
    return planned ? 'planned' : 'cancelled'
  }
  if (!slot.occurrenceId) return null
  return (await sessionFacts(ctx.container, scope, [slot.occurrenceId], em)).get(slot.occurrenceId)?.status ?? null
}

export function lockedSlot(em: EntityManager, scope: DutiesScope, id: string): Promise<DutySlot | null> {
  return em.findOne(DutySlot, { id, ...scope, deletedAt: null }, { lockMode: LockMode.PESSIMISTIC_WRITE })
}

/** A sign-up row-locked after its slot (the slot first, as every other write locks them). */
export async function lockedSignupWithSlot(
  em: EntityManager,
  scope: DutiesScope,
  id: string,
): Promise<{ signup: DutySignup; slot: DutySlot } | null> {
  const plain = await em.findOne(DutySignup, { id, ...scope, deletedAt: null }, { fields: ['id', 'slotId'] })
  if (!plain) return null
  const slot = await lockedSlot(em, scope, plain.slotId)
  if (!slot) return null
  const signup = await em.findOne(
    DutySignup,
    { id, ...scope, deletedAt: null },
    { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
  )
  return signup ? { signup, slot } : null
}

/** 409 `duties_overlap` when the person holds an active sign-up whose window overlaps the slot's. */
export async function assertNoOverlap(em: EntityManager, write: WriteContext, personId: string, slot: DutySlot) {
  const clash = await em.findOne(
    DutySignup,
    {
      ...write.scope,
      personId,
      active: true,
      deletedAt: null,
      slotId: { $ne: slot.id },
      slotStartsAt: { $lt: slot.endsAt },
      slotEndsAt: { $gt: slot.startsAt },
    },
    { fields: ['id'] },
  )
  if (clash) return dutiesErrors.throw('duties_overlap')
}

/** Ids, statuses and times only: never the notes or a name of a person (the audit log keeps no free text). */
export function slotSnapshot(row: DutySlot) {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId ?? null,
    clubEventId: row.clubEventId ?? null,
    status: row.status,
    audience: row.audience,
    capacity: row.capacity,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function signupSnapshot(row: DutySignup) {
  return {
    id: row.id,
    slotId: row.slotId,
    personId: row.personId,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export type DutiesCommandResult = {
  kind: 'slot' | 'signup' | 'template'
  id: string
  status: string
  updatedAt: string
  scope: DutiesScope
  actingRole: ActingRole
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  dispatchIds: string[]
  /** The slots a template application created (phase 2, #1127). */
  ids?: string[]
  /** The people a help request went to (phase 3, #1128). */
  recipientCount?: number
  /** When the slot's next help request may go (phase 3, #1128). */
  nextHelpRequestAt?: string | null
  /** When an assignment expires unanswered (phase 4, #1129). */
  expiresAt?: string | null
  events: Array<{ id: DutiesEventId; payload: Record<string, unknown> }>
}

/** After the commit: the events and the published notices. */
export async function afterCommit(ctx: CommandRuntimeContext, result: DutiesCommandResult): Promise<void> {
  for (const event of result.events) {
    await emitDutiesEvent(event.id, { ...event.payload, ...result.scope }, { persistent: true, ...result.scope })
  }
  await publishNotices(ctx.container, result.scope, result.dispatchIds)
}

const RESOURCE_KINDS: Record<DutiesCommandResult['kind'], string> = {
  slot: SLOT_RESOURCE_KIND,
  signup: SIGNUP_RESOURCE_KIND,
  template: TEMPLATE_RESOURCE_KIND,
}

export async function dutiesLog(result: DutiesCommandResult, labelKey: string, fallback: string) {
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
  }
}

/** Enqueues the notices of a write in its transaction. */
export function notify(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  write: WriteContext,
  actingRole: ActingRole,
  notices: readonly DutyNotice[],
): Promise<string[]> {
  return enqueueNotices(
    ctx.container,
    em,
    write.scope,
    { userId: write.userId, actingRole, personId: write.personId },
    notices,
  )
}

/** The acting role recorded for a member write: the caller acts as their own person. */
export const SELF_ROLE: ActingRole = 'self'
