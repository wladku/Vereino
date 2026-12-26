// The `communication` commands (foundation III REQ-M06, REQ-M07, REQ-M10; DD-M06, DD-M10…DD-M13; club spec REQ-009,
// R01, R15). Every one is non-undoable (DD-M11):
// - `communication.threads.create` — an announcement: a sent e-mail cannot be recalled;
// - `communication.threads.start_direct` — a member's direct thread to the staff (REQ-M12, DD-M18): the same;
// - `communication.threads.create_in_scope` — a thread in a scope a module registered (#1860, D-067 PC-8): the same;
// - `communication.threads.reply` — a reply: the same;
// - `communication.messages.revise` / `communication.messages.delete` — they append a revision or a tombstone; the
//   history is the record (an undo would have to remove an append-only row); both refuse a case's message (409
//   `case_immutable`, REQ-M09);
// - `communication.threads.mark_case` — marks a thread as a case (REQ-M09, DD-M11): an undo would unmark the case,
//   and no unmark command exists;
// - `communication.threads.mark_read` — no business state (not logged);
// - `communication.threads.record_cancellation` — the session thread of a cancellation, run by the subscriber under
//   the `system_job` source: the e-mail cannot be recalled;
// - `communication.threads.record_reschedule` — the session (or activity) thread of a moved, restored or re-planned
//   session (REQ-A09, #271), run by the subscribers under the `system_job` source: the same.
// Recipients come from the foundation's `resolveAudience` (P-29), delivery from its `dispatch` (P-30) with the
// templates in `emails/`, enqueued in the command's transaction and published after the commit.
// A thread of a module scope (`services/thread-scopes.ts`) takes its participants from the scope's provider instead of
// `resolveAudience`, and the provider's access replaces the grant rules for reading and posting: the reply, the edit,
// the deletion and the read marker then accept the caller's own person only (`self`) and ask the provider; marking a
// case keeps the built-in rule and also needs the provider's read access. An unregistered module scope is refused.
// A reply there reaches only the participants who may read the thread at the moment of sending, with the reasons the
// provider gives today (#1997, `currentParticipantsOf`).
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { z } from 'zod'
import {
  cancellationCoordinatorIds,
  findActingRole,
  type AudienceContact,
  type AudienceSpec,
  type GrantKind,
  type Scope,
} from '@vereino/core'
import {
  authorizeScoped,
  contactResolver,
  messageVocabulary,
  renderLocalized,
  type TargetLock,
  foundationErrors,
  resolveAudience,
  resolveMembers,
  scopeContract,
  scopeDenialCode,
  trustedScopeOf,
} from '@/modules/foundation'
import { communicationErrors } from '../api/errors'
import { Thread, ThreadMessage, ThreadParticipant } from '../data/entities'
import {
  countDirectThreadsSince,
  insertParticipants,
  lockDirectThreadAuthor,
  lockOccurrenceThread,
  openCase,
  threadScopeTypeOf,
  upsertReadMarker,
} from '../data/queries'
import {
  audienceSchema,
  cancellationSchema,
  directThreadSchema,
  messageDeleteSchema,
  messageReviseSchema,
  rescheduleSchema,
  scopedThreadCreateSchema,
  threadCreateSchema,
  threadMarkCaseSchema,
  threadReadSchema,
  threadReplySchema,
} from '../data/validators'
import {
  ORIGINAL_MESSAGE_KINDS,
  THREAD_READ_KINDS,
  audienceTarget,
  cancelledByOf,
  emailOnlyRecipients,
  isSystemMessage,
  isThreadStaff,
  participantRows,
  postingKinds,
  replyActingRole,
  replyRecipients,
  selfPersonId,
  staffParticipants,
  withExtraRecipients,
} from '../lib/thread-rules'
import { CASE_MANAGE_KINDS, messageChangeRefusal } from '../lib/case-rules'
import {
  addressedStaffIds,
  coachIdsOf,
  directLimitReached,
  directMembers,
  directParticipantRows,
  directWindowStart,
} from '../lib/direct-rules'
import { rescheduleLines, type ReschedulePoint, type RescheduleNotice } from '../lib/reschedule'
import {
  currentScopeParticipants,
  isBuiltInThreadScope,
  joiningParticipantRow,
  participantsAmong,
  scopeParticipantRows,
  unnamedParticipantIds,
  type ThreadScopeParticipant,
} from '../lib/thread-scopes'
import {
  resolveThreadScope,
  threadScopeAccess,
  threadScopeHref,
  threadScopeParticipants,
  threadScopeReaders,
  threadScopeSection,
  type ThreadScopeContext,
  type ThreadScopeProvider,
} from '../services/thread-scopes'
import { clubCoreDirectory, clubFacts, groupDirectory, personDirectory, scheduleDirectory } from '../services/directory'
import { resolveAudienceTarget, sessionLabel, type ResolvedTarget } from '../services/targets'
import {
  communicationLog,
  dispatchService,
  emitAfterCommit,
  inWriteTransaction,
  publishAfterCommit,
  threadTarget,
  type CommunicationScope,
} from './shared'

export const THREAD_RESOURCE_KIND = 'communication.thread'
export const MESSAGE_RESOURCE_KIND = 'communication.thread_message'

/** A member's (or staff's) read kinds of a thread they take part in: their own person, the section, the club. */
const PARTICIPANT_KINDS: readonly GrantKind[] = ['self', 'coordinator', 'club_admin']

export type ThreadCommandResult = {
  threadId: string
  messageId: string
  dispatchId: string | null
  actingRole: string
  scope: CommunicationScope
  threadUpdatedAt: string
  created?: boolean
  /** The reachable recipients of the message (the "Sent to {n} people" toast, E06-S20). */
  recipientCount?: number
}

function scopeOf(thread: { tenantId: string; organizationId: string }): CommunicationScope {
  return { tenantId: thread.tenantId, organizationId: thread.organizationId }
}

/** The trusted tenant and organization of a session context, or 403 before anything is read. */
function trusted(ctx: CommandRuntimeContext): CommunicationScope {
  const scope = trustedScopeOf(ctx)
  if (!scope) throw new Error('[internal] communication commands need a trusted scope')
  return scope
}

async function loadThread(
  em: EntityManager,
  scope: CommunicationScope,
  threadId: string,
  lock?: TargetLock,
): Promise<Thread | null> {
  return em.findOne(Thread, { id: threadId, ...scope, deletedAt: null }, lock)
}

/**
 * The provider of the module scope of the thread an input names, before the command authorizes anything (#1860): null
 * for a built-in thread, an unknown thread or an input without a thread id (the command then answers as it always
 * did); 403 `scope_denied` for a module scope nobody registered (fail closed).
 */
async function moduleScopeOfInput(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  rawInput: unknown,
): Promise<ThreadScopeProvider | null> {
  const scope = trustedScopeOf(ctx)
  const threadId = z.uuid().safeParse((rawInput as { threadId?: unknown } | null)?.threadId)
  if (!scope || !threadId.success) return null
  const scopeType = await threadScopeTypeOf(em, scope, threadId.data)
  if (scopeType === null || isBuiltInThreadScope(scopeType)) return null
  return resolveThreadScope(ctx.container, scopeType) ?? foundationErrors.throw('scope_denied')
}

/** The kinds a module scope's thread accepts: the caller's own person; the provider decides the rest. */
const MODULE_SCOPE_KINDS: readonly GrantKind[] = ['self']

/**
 * The provider's context for a thread of its scope, once the caller may `need` (read or post) there; 403
 * `scope_denied` otherwise. The tenant and organization are the thread's, which the command loaded in the trusted scope.
 */
async function requireScopeAccess(
  provider: ThreadScopeProvider,
  ctx: CommandRuntimeContext,
  em: EntityManager,
  thread: Thread,
  personId: string | null,
  need: 'read' | 'post',
): Promise<ThreadScopeContext & { scopeId: string }> {
  const scopeId = thread.scopeId ?? null
  if (!scopeId) return foundationErrors.throw('scope_denied')
  const scopeCtx = { ...scopeOf(thread), em }
  const access = await threadScopeAccess(provider, scopeCtx, { scopeId, userId: ctx.auth?.sub ?? null, personId })
  if (!access[need]) return foundationErrors.throw('scope_denied')
  return { ...scopeCtx, scopeId }
}

/**
 * The `link` param of a module scope's notice (#1949): the provider's own link of the thread when it gives a valid one,
 * else nothing, so the notice keeps the member thread link.
 */
function scopeLinkParam(
  provider: ThreadScopeProvider,
  threadId: string,
  scopeId: string | null | undefined,
): { link?: string } {
  const link = scopeId ? threadScopeHref(provider, threadId, scopeId) : null
  return link ? { link } : {}
}

/**
 * The provider's participants of a scope who are persons of this club, with their contacts: an id the club's contact
 * lookup does not find (another club's, an unknown one) is neither stored nor reached.
 */
async function scopeParticipantsOf(
  provider: ThreadScopeProvider,
  ctx: CommandRuntimeContext,
  scopeCtx: ThreadScopeContext,
  scopeId: string,
  grants: Scope,
): Promise<{ participants: ThreadScopeParticipant[]; contacts: Map<string, AudienceContact> }> {
  const listed = await threadScopeParticipants(provider, scopeCtx, scopeId)
  const found = await contactResolver(ctx.container).contacts(
    listed.map((participant) => participant.personId),
    {
      container: ctx.container,
      tenantId: scopeCtx.tenantId,
      organizationId: scopeCtx.organizationId,
      scope: grants,
      em: scopeCtx.em,
    },
  )
  const contacts = new Map(found.map((contact) => [contact.personId, contact]))
  return { participants: participantsAmong(listed, new Set(contacts.keys())), contacts }
}

/**
 * The stored participants of a module scope's thread whom a message may reach now (#1997, `currentScopeParticipants`):
 * those the provider names today (`named`, already narrowed to this club's persons) with today's reasons, and those it
 * does not name but still lets read, asked one by one (`threadScopeReaders`, fail closed); the caller passed the post
 * check already. A stored row alone reaches nobody, and the rows stay as they are.
 */
async function currentParticipantsOf(
  provider: ThreadScopeProvider,
  ctx: CommandRuntimeContext,
  scopeCtx: ThreadScopeContext & { scopeId: string },
  thread: Thread,
  named: readonly ThreadScopeParticipant[],
  callerPersonId: string,
  grants: Scope,
): Promise<Array<{ personId: string; reasons: string[] }>> {
  const stored = await participantsOf(scopeCtx.em, scopeOf(thread), thread.id)
  const unnamed = unnamedParticipantIds(stored, named, new Set([callerPersonId]))
  const found =
    unnamed.length > 0
      ? await contactResolver(ctx.container).contacts(unnamed, {
          container: ctx.container,
          tenantId: scopeCtx.tenantId,
          organizationId: scopeCtx.organizationId,
          scope: grants,
          em: scopeCtx.em,
        })
      : []
  const readers = await threadScopeReaders(
    provider,
    scopeCtx,
    scopeCtx.scopeId,
    found.map((contact) => ({ personId: contact.personId, userId: contact.userId })),
  )
  readers.add(callerPersonId)
  return currentScopeParticipants(stored, named, readers, thread.authorPersonId ?? null)
}

async function participantsOf(
  em: EntityManager,
  scope: CommunicationScope,
  threadId: string,
): Promise<ThreadParticipant[]> {
  return em.find(ThreadParticipant, { ...scope, threadId }, { orderBy: { personId: 'asc' } })
}

// --- communication.threads.create ---------------------------------------------------------------------------------

/** The grant kinds an announcement to the input's audience needs; an unparsable input falls through to validation. */
function kindsForInput(rawInput: unknown): { kinds: readonly GrantKind[]; persons: boolean } {
  const parsed = audienceSchema.safeParse((rawInput as { audience?: unknown } | null)?.audience)
  if (!parsed.success) return { kinds: ['club_admin'], persons: false }
  return { kinds: postingKinds(parsed.data.kind), persons: parsed.data.kind === 'persons' }
}

const createThreadCommand: CommandHandler<Record<string, unknown>, ThreadCommandResult> = {
  id: 'communication.threads.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const threadId = randomUUID()
    const messageId = randomUUID()
    const { kinds, persons } = kindsForInput(rawInput)
    const result = await inWriteTransaction(ctx, 'communication.threads.create', async (em) => {
      const orgScope = trusted(ctx)
      const authorized = await authorizeScoped(
        {
          input: threadCreateSchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: kinds,
          // A `persons` audience has no single target: the `people` provider keeps only the persons inside the
          // author's scope and the foundation refuses the request when one is missing (403 `scope_denied`).
          ...(persons ? { matchOptions: { clubWideKinds: ['coach', 'coordinator'] as GrantKind[] } } : {}),
          loadTarget: async (parsed, txEm) => ({
            target: await resolveAudienceTarget(ctx.container, orgScope, parsed.audience, txEm),
          }),
          lock: 'none',
          resolveTarget: (_parsed, holder, scope) => audienceTarget(threadId, scope, holder?.target ?? {}),
        },
        rawInput,
        ctx,
        em,
      )
      const { parsed, actingRole, tenantId, organizationId } = authorized
      const scope = { tenantId, organizationId }
      const target = (authorized.entity as { target: ResolvedTarget }).target
      const authorPersonId = selfPersonId(authorized.scope)
      if (!authorPersonId) return foundationErrors.throw(scopeDenialCode(authorized.scope))
      const audience: AudienceSpec = { kind: parsed.audience.kind, ids: parsed.audience.ids ?? [] }
      const resolved = await resolveAudience(
        audience,
        { container: ctx.container, ...scope, scope: authorized.scope, em },
        { exclude: [authorPersonId] },
      )
      const now = new Date()
      const thread = em.create(Thread, {
        id: threadId,
        ...scope,
        scopeType: target.scopeType,
        scopeId: target.scopeId,
        sectionId: target.sectionId,
        groupId: target.groupId,
        subject: parsed.subject,
        authorPersonId,
        lastMessageAt: now,
      })
      em.persist(thread)
      await em.flush()
      const { dispatchId } = await dispatchService(ctx).enqueue(
        em,
        {
          template: 'communication.announcement',
          params: { threadId, subject: parsed.subject, body: parsed.body },
          recipients: resolved.recipients,
          audience,
          source: { module: 'communication', type: 'communication:thread_message', id: messageId },
          idempotencyKey: `communication:thread:${messageId}`,
          actor: { userId: ctx.auth?.sub ?? null, actingRole },
          // The e-mail speaks the words of the thread's section (section vocabulary spec REQ-SV08, #1683).
          vocabulary: await messageVocabulary(ctx.container, scope, { sectionId: target.sectionId ?? null }),
        },
        { ...scope, scope: authorized.scope, em },
      )
      em.persist(
        em.create(ThreadMessage, {
          id: messageId,
          ...scope,
          threadId,
          kind: 'message',
          authorPersonId,
          actingRole,
          audience: 'all',
          body: parsed.body,
          dispatchId,
          recipientCount: resolved.counts.recipients,
        }),
      )
      await em.flush()
      await insertParticipants(
        em,
        scope,
        threadId,
        participantRows(resolved.recipients, { personId: authorPersonId, reason: 'author' }),
      )
      return {
        threadId,
        messageId,
        dispatchId,
        actingRole,
        scope,
        threadUpdatedAt: thread.updatedAt.toISOString(),
        recipientCount: resolved.counts.recipients,
      }
    })
    await publishAfterCommit(ctx, result.dispatchId, result.scope)
    await emitAfterCommit('communication.thread.created', result.scope, { id: result.threadId })
    await emitAfterCommit('communication.message.posted', result.scope, {
      id: result.messageId,
      threadId: result.threadId,
    })
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await communicationLog({
      labelKey: 'communication.audit.threads.create',
      fallback: 'Post an announcement',
      resourceKind: THREAD_RESOURCE_KIND,
      resourceId: result.threadId,
      scope: result.scope,
      actingRole: result.actingRole,
      context: { messageId: result.messageId, dispatchId: result.dispatchId },
    })),
    // No redo input: the raw input holds the free-text message body (#1664).
    replayable: false,
  }),
}

// --- communication.threads.create_in_scope ------------------------------------------------------------------------

/**
 * A thread in a scope a module registered (#1860, D-067 PC-8): the author is the caller's own person (`self`), the
 * scope's provider must let them post, its participants are the recipients (the author left out) and its section
 * snapshot files the thread. The scope type is stored in `scope_type`, the scope's id in `scope_id`; there is no group.
 * An unregistered scope answers 403 `scope_denied`. Not undoable for the reason of `threads.create`.
 */
const createInScopeCommand: CommandHandler<Record<string, unknown>, ThreadCommandResult> = {
  id: 'communication.threads.create_in_scope',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const threadId = randomUUID()
    const messageId = randomUUID()
    const result = await inWriteTransaction(ctx, 'communication.threads.create_in_scope', async (em) => {
      // Read on the transaction's connection (#728); the grant check itself runs in `authorizeScoped`.
      const self = trustedScopeOf(ctx) ? selfPersonId(await scopeContract.resolve(ctx, { em })) : null
      const authorized = await authorizeScoped(
        {
          input: scopedThreadCreateSchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: MODULE_SCOPE_KINDS,
          lock: 'none',
          resolveTarget: (_parsed, _entity, scope) => ({ id: threadId, ...scope, personId: self }),
        },
        rawInput,
        ctx,
        em,
      )
      const { parsed, actingRole, tenantId, organizationId } = authorized
      const scope = { tenantId, organizationId }
      const authorPersonId = selfPersonId(authorized.scope)
      const provider = resolveThreadScope(ctx.container, parsed.scope.type)
      if (!provider || !authorPersonId) return foundationErrors.throw('scope_denied')
      const scopeCtx = { ...scope, em }
      const caller = { scopeId: parsed.scope.id, userId: ctx.auth?.sub ?? null, personId: authorPersonId }
      if (!(await threadScopeAccess(provider, scopeCtx, caller)).post) return foundationErrors.throw('scope_denied')
      const { participants, contacts } = await scopeParticipantsOf(
        provider,
        ctx,
        scopeCtx,
        parsed.scope.id,
        authorized.scope,
      )
      const sectionId = await threadScopeSection(provider, scopeCtx, parsed.scope.id)
      const recipients = replyRecipients(participants, contacts, authorPersonId)
      const now = new Date()
      const thread = em.create(Thread, {
        id: threadId,
        ...scope,
        // The module's own type, kept in the same text column; every read checks it before the built-in rules apply.
        scopeType: parsed.scope.type as Thread['scopeType'],
        scopeId: parsed.scope.id,
        sectionId,
        groupId: null,
        subject: parsed.subject,
        authorPersonId,
        lastMessageAt: now,
      })
      em.persist(thread)
      await em.flush()
      const { dispatchId } = await dispatchService(ctx).enqueue(
        em,
        {
          template: 'communication.announcement',
          params: {
            threadId,
            subject: parsed.subject,
            body: parsed.body,
            ...scopeLinkParam(provider, threadId, parsed.scope.id),
          },
          recipients,
          source: { module: 'communication', type: 'communication:thread_message', id: messageId },
          idempotencyKey: `communication:thread:${messageId}`,
          actor: { userId: ctx.auth?.sub ?? null, actingRole },
          vocabulary: await messageVocabulary(ctx.container, scope, { sectionId }),
        },
        { ...scope, scope: authorized.scope, em },
      )
      const recipientCount = recipients.filter((recipient) => recipient.channels.length > 0).length
      em.persist(
        em.create(ThreadMessage, {
          id: messageId,
          ...scope,
          threadId,
          kind: 'message',
          authorPersonId,
          actingRole,
          audience: 'all',
          body: parsed.body,
          dispatchId,
          recipientCount,
        }),
      )
      await em.flush()
      await insertParticipants(em, scope, threadId, scopeParticipantRows(participants, authorPersonId))
      return {
        threadId,
        messageId,
        dispatchId,
        actingRole,
        scope,
        threadUpdatedAt: thread.updatedAt.toISOString(),
        recipientCount,
      }
    })
    await publishAfterCommit(ctx, result.dispatchId, result.scope)
    await emitAfterCommit('communication.thread.created', result.scope, { id: result.threadId })
    await emitAfterCommit('communication.message.posted', result.scope, {
      id: result.messageId,
      threadId: result.threadId,
    })
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await communicationLog({
      labelKey: 'communication.audit.threads.create_in_scope',
      fallback: 'Start a thread',
      resourceKind: THREAD_RESOURCE_KIND,
      resourceId: result.threadId,
      scope: result.scope,
      actingRole: result.actingRole,
      context: { messageId: result.messageId, dispatchId: result.dispatchId },
    })),
    // No redo input: the raw input holds the free-text message body (#1664).
    replayable: false,
  }),
}

// --- communication.threads.start_direct ---------------------------------------------------------------------------

/** A member writes as themself (`self`) or for a ward (`guardian`), never through a staff grant (DD-M18). */
const DIRECT_KINDS: readonly GrantKind[] = ['self', 'guardian']

/**
 * A member's direct thread (foundation III REQ-M12, DD-M18; #138): a guardian or a participant with an account writes
 * about a household member (`personId`: themself or a ward, matched by their `self` / `guardian` grant) to the
 * coaches of a group that member takes part in today, or to the coordinators of its section. The subject must hold a
 * live `participant` membership of the group active today (club time), else 403 `scope_denied`; no staff → 422
 * `direct_no_recipients`; the 21st direct thread of the member in 24 hours → 429 `direct_thread_limit` (counted under
 * an advisory lock on the organization and the author). The audience is the subject and the staff, expanded by
 * `resolveMembers` (a minor adds their active guardians). The thread's `scope_id` is the subject, so a guardian's ward
 * filter lists it under exactly that ward, with or without an account (#187). Not undoable for the reason of
 * `threads.create`: a sent e-mail cannot be recalled.
 */
const startDirectCommand: CommandHandler<Record<string, unknown>, ThreadCommandResult> = {
  id: 'communication.threads.start_direct',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const threadId = randomUUID()
    const messageId = randomUUID()
    const result = await inWriteTransaction(ctx, 'communication.threads.start_direct', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: directThreadSchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: DIRECT_KINDS,
          lock: 'none',
          resolveTarget: (parsed, _entity, scope) => ({ id: threadId, ...scope, personId: parsed.personId }),
        },
        rawInput,
        ctx,
        em,
      )
      const { parsed, actingRole, tenantId, organizationId } = authorized
      const scope = { tenantId, organizationId }
      const authorPersonId = selfPersonId(authorized.scope)
      if (!authorPersonId) return foundationErrors.throw('scope_denied')
      const audienceCtx = { container: ctx.container, ...scope, scope: authorized.scope, em }
      const { today } = await contactResolver(ctx.container).club(audienceCtx)
      const groups = groupDirectory(ctx.container)
      const group = (await groups.findGroups(scope, [parsed.groupId], em)).get(parsed.groupId)
      const memberships = await groups.membershipsOf(scope, [parsed.personId], { from: today, to: today }, em)
      const takesPart = memberships.some(
        (membership) => membership.groupId === parsed.groupId && membership.role === 'participant',
      )
      if (!group || !takesPart) return foundationErrors.throw('scope_denied')
      const candidates =
        parsed.to === 'coaches'
          ? coachIdsOf(await groups.rosterOn(scope, group.id, today, em))
          : await personDirectory(ctx.container).sectionCoordinatorIdsOn(scope, group.sectionId, today, em)
      const staffIds = addressedStaffIds(candidates, authorPersonId)
      if (staffIds.length === 0) return communicationErrors.throw('direct_no_recipients')
      await lockDirectThreadAuthor(em, organizationId, authorPersonId)
      const now = new Date()
      if (directLimitReached(await countDirectThreadsSince(em, scope, authorPersonId, directWindowStart(now)))) {
        return communicationErrors.throw('direct_thread_limit')
      }
      const members = directMembers(parsed.personId, staffIds)
      const resolved = await resolveMembers(members, audienceCtx, { exclude: [authorPersonId] })
      const thread = em.create(Thread, {
        id: threadId,
        ...scope,
        scopeType: 'direct',
        // The subject marks a member's direct thread: `countDirectThreadsSince` counts the daily limit by it.
        scopeId: parsed.personId,
        sectionId: group.sectionId,
        groupId: parsed.to === 'coaches' ? group.id : null,
        subject: parsed.subject,
        authorPersonId,
        lastMessageAt: now,
      })
      em.persist(thread)
      await em.flush()
      const { dispatchId } = await dispatchService(ctx).enqueue(
        em,
        {
          template: 'communication.announcement',
          params: { threadId, subject: parsed.subject, body: parsed.body },
          recipients: resolved.recipients,
          audience: { kind: 'persons', ids: members.map((member) => member.personId) },
          source: { module: 'communication', type: 'communication:thread_message', id: messageId },
          idempotencyKey: `communication:thread:${messageId}`,
          actor: { userId: ctx.auth?.sub ?? null, actingRole },
          vocabulary: await messageVocabulary(ctx.container, scope, { sectionId: group.sectionId ?? null }),
        },
        { ...scope, scope: authorized.scope, em },
      )
      em.persist(
        em.create(ThreadMessage, {
          id: messageId,
          ...scope,
          threadId,
          kind: 'message',
          authorPersonId,
          actingRole,
          audience: 'all',
          body: parsed.body,
          dispatchId,
          recipientCount: resolved.counts.recipients,
        }),
      )
      await em.flush()
      await insertParticipants(
        em,
        scope,
        threadId,
        directParticipantRows(resolved.recipients, authorPersonId, staffIds),
      )
      await upsertReadMarker(em, scope, threadId, authorPersonId, now)
      return {
        threadId,
        messageId,
        dispatchId,
        actingRole,
        scope,
        threadUpdatedAt: thread.updatedAt.toISOString(),
      }
    })
    await publishAfterCommit(ctx, result.dispatchId, result.scope)
    await emitAfterCommit('communication.thread.created', result.scope, { id: result.threadId })
    await emitAfterCommit('communication.message.posted', result.scope, {
      id: result.messageId,
      threadId: result.threadId,
    })
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await communicationLog({
      labelKey: 'communication.audit.threads.start_direct',
      fallback: 'Write to the coach',
      resourceKind: THREAD_RESOURCE_KIND,
      resourceId: result.threadId,
      scope: result.scope,
      actingRole: result.actingRole,
      context: { messageId: result.messageId, dispatchId: result.dispatchId },
    })),
    // No redo input: the raw input holds the free-text message body (#1664).
    replayable: false,
  }),
}

// --- communication.threads.reply ----------------------------------------------------------------------------------

/** The thread the caller takes part in or reads as staff, with their participation, loaded in the transaction. */
type ThreadAccess = { thread: Thread; selfPersonId: string | null; reasons: string[] | null; updatedAt: Date }

async function loadThreadAccess(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  threadId: string,
  lock: TargetLock | undefined,
): Promise<ThreadAccess | null> {
  const scope = trusted(ctx)
  const thread = await loadThread(em, scope, threadId, lock)
  if (!thread) return null
  // Read on the transaction's connection (#728): a second pooled connection here deadlocks the pool under load.
  const self = selfPersonId(await scopeContract.resolve(ctx, { em }))
  const participation = self ? await em.findOne(ThreadParticipant, { ...scope, threadId, personId: self }) : null
  return {
    thread,
    selfPersonId: self,
    reasons: participation ? participation.reasons : null,
    updatedAt: thread.updatedAt,
  }
}

/**
 * A participant is matched through their own person (`self` grant); staff through the section or the club. In a
 * module scope (`moduleScope`) only the caller's own person, whether or not they take part: the provider decides then.
 */
function accessTarget(access: ThreadAccess | null, id: string, scope: CommunicationScope, moduleScope = false) {
  if (!access) return { id, ...scope }
  if (moduleScope) return { id: access.thread.id, ...scopeOf(access.thread), personId: access.selfPersonId }
  return threadTarget(access.thread, access.reasons ? access.selfPersonId : null)
}

const replyCommand: CommandHandler<Record<string, unknown>, ThreadCommandResult> = {
  id: 'communication.threads.reply',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const messageId = randomUUID()
    const result = await inWriteTransaction(ctx, 'communication.threads.reply', async (em) => {
      const provider = await moduleScopeOfInput(ctx, em, rawInput)
      const authorized = await authorizeScoped(
        {
          input: threadReplySchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: provider ? MODULE_SCOPE_KINDS : PARTICIPANT_KINDS,
          loadTarget: (parsed, txEm, lock) => loadThreadAccess(ctx, txEm, parsed.threadId, lock),
          // A reply appends to its thread; the thread is not a versioned record the replier edits.
          lock: 'none',
          resolveTarget: (parsed, access, scope) => accessTarget(access, parsed.threadId, scope, provider !== null),
        },
        rawInput,
        ctx,
        em,
      )
      const access = authorized.entity as ThreadAccess
      const { thread } = access
      const scope = scopeOf(thread)
      const authorPersonId = access.selfPersonId
      if (!authorPersonId) return foundationErrors.throw(scopeDenialCode(authorized.scope))
      let reasons = access.reasons
      // A module scope's thread: the participants who may read it now, with today's reasons (#1997).
      let current: Array<{ personId: string; reasons: string[] }> | null = null
      if (provider) {
        // The provider's participants of today join the thread (a newcomer is reached), and so does a caller the
        // provider lets post without naming them, as a member.
        const scopeCtx = await requireScopeAccess(provider, ctx, em, thread, authorPersonId, 'post')
        const { participants: rows } = await scopeParticipantsOf(
          provider,
          ctx,
          scopeCtx,
          scopeCtx.scopeId,
          authorized.scope,
        )
        const named = rows.find((row) => row.personId === authorPersonId)
        await insertParticipants(
          em,
          scope,
          thread.id,
          named || reasons ? rows : [...rows, joiningParticipantRow(authorPersonId)],
        )
        current = await currentParticipantsOf(provider, ctx, scopeCtx, thread, rows, authorPersonId, authorized.scope)
        reasons = current.find((row) => row.personId === authorPersonId)?.reasons ?? null
      }
      // A module scope's thread has no staff grant: its staff are the participants the provider names as such.
      const staffRole = provider ? null : findActingRole(authorized.scope, THREAD_READ_KINDS, threadTarget(thread))
      const staff = isThreadStaff({
        viewerPersonId: authorPersonId,
        authorPersonId: thread.authorPersonId ?? null,
        participantReasons: reasons,
        staffRole,
      })
      const firstMessage = await em.findOne(
        ThreadMessage,
        { ...scope, threadId: thread.id, kind: 'message' },
        { orderBy: { createdAt: 'asc' }, fields: ['id', 'actingRole'] },
      )
      const actingRole = replyActingRole(
        staffRole ?? authorized.actingRole,
        reasons ?? [],
        firstMessage?.actingRole ?? null,
      )
      // A coordinator or the administrator who was not addressed joins the thread as staff.
      if (!provider && !access.reasons) {
        await insertParticipants(em, scope, thread.id, [{ personId: authorPersonId, reasons: ['staff'] }])
      }
      const participants = current ?? (await participantsOf(em, scope, thread.id))
      const addressed = staff ? participants : staffParticipants(participants)
      const contacts = await contactResolver(ctx.container).contacts(
        addressed.map((participant) => participant.personId),
        { container: ctx.container, ...scope, scope: authorized.scope, em },
      )
      const recipients = replyRecipients(
        addressed,
        new Map(contacts.map((contact) => [contact.personId, contact])),
        authorPersonId,
      )
      const { dispatchId } = await dispatchService(ctx).enqueue(
        em,
        {
          template: 'communication.reply',
          params: {
            threadId: thread.id,
            subject: thread.subject,
            body: authorized.parsed.body,
            ...(provider ? scopeLinkParam(provider, thread.id, thread.scopeId) : {}),
          },
          recipients,
          source: { module: 'communication', type: 'communication:thread_message', id: messageId },
          idempotencyKey: `communication:thread:${messageId}`,
          actor: { userId: ctx.auth?.sub ?? null, actingRole: authorized.actingRole },
        },
        { ...scope, scope: authorized.scope, em },
      )
      em.persist(
        em.create(ThreadMessage, {
          id: messageId,
          ...scope,
          threadId: thread.id,
          kind: 'message',
          authorPersonId,
          actingRole,
          audience: staff ? 'all' : 'staff',
          body: authorized.parsed.body,
          dispatchId,
          recipientCount: recipients.filter((recipient) => recipient.channels.length > 0).length,
        }),
      )
      thread.lastMessageAt = new Date()
      await em.flush()
      await upsertReadMarker(em, scope, thread.id, authorPersonId, thread.lastMessageAt)
      return {
        threadId: thread.id,
        messageId,
        dispatchId,
        actingRole,
        scope,
        threadUpdatedAt: thread.updatedAt.toISOString(),
      }
    })
    await publishAfterCommit(ctx, result.dispatchId, result.scope)
    await emitAfterCommit('communication.message.posted', result.scope, {
      id: result.messageId,
      threadId: result.threadId,
    })
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await communicationLog({
      labelKey: 'communication.audit.threads.reply',
      fallback: 'Reply in a thread',
      resourceKind: MESSAGE_RESOURCE_KIND,
      resourceId: result.messageId,
      scope: result.scope,
      actingRole: result.actingRole,
      parent: { resourceKind: THREAD_RESOURCE_KIND, resourceId: result.threadId },
      context: { dispatchId: result.dispatchId },
    })),
    // No redo input: the raw input holds the free-text message body (#1664).
    replayable: false,
  }),
}

// --- communication.messages.revise / communication.messages.delete ------------------------------------------------

type MessageAccess = { thread: Thread; message: ThreadMessage; deleted: boolean; updatedAt: Date }

async function loadMessageAccess(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  threadId: string,
  messageId: string,
  lock: TargetLock,
): Promise<MessageAccess | null> {
  const scope = trusted(ctx)
  const thread = await loadThread(em, scope, threadId, lock)
  if (!thread) return null
  const message = await em.findOne(ThreadMessage, {
    id: messageId,
    ...scope,
    threadId,
    kind: { $in: [...ORIGINAL_MESSAGE_KINDS] },
  })
  if (!message) return null
  const tombstone = await em.findOne(
    ThreadMessage,
    { ...scope, threadId, kind: 'tombstone', supersedesMessageId: messageId },
    { fields: ['id'] },
  )
  return { thread, message, deleted: tombstone !== null, updatedAt: thread.updatedAt }
}

/** The author edits through their own person (`self`); a coordinator of the section or the administrator too. */
function messageTarget(access: MessageAccess | null, id: string, scope: CommunicationScope) {
  if (!access) return { id, ...scope }
  return threadTarget(access.thread, access.message.authorPersonId ?? null)
}

function changeMessageCommand(
  kind: 'revision' | 'tombstone',
): CommandHandler<Record<string, unknown>, ThreadCommandResult> {
  const id = kind === 'revision' ? 'communication.messages.revise' : 'communication.messages.delete'
  return {
    id,
    isUndoable: false,
    async execute(rawInput, ctx) {
      const rowId = randomUUID()
      const result = await inWriteTransaction(ctx, id, async (em) => {
        const provider = await moduleScopeOfInput(ctx, em, rawInput)
        const authorized = await authorizeScoped(
          {
            input: kind === 'revision' ? messageReviseSchema : messageDeleteSchema,
            resourceKind: THREAD_RESOURCE_KIND,
            // In a module scope only the message's author, while the provider lets them post.
            allowedKinds: provider ? MODULE_SCOPE_KINDS : PARTICIPANT_KINDS,
            loadTarget: (parsed, txEm, lock) => loadMessageAccess(ctx, txEm, parsed.threadId, parsed.messageId, lock),
            resolveTarget: (parsed, access, scope) => messageTarget(access, parsed.threadId, scope),
          },
          rawInput,
          ctx,
          em,
        )
        const access = authorized.entity as MessageAccess
        const { thread, message } = access
        const scope = scopeOf(thread)
        if (provider) await requireScopeAccess(provider, ctx, em, thread, selfPersonId(authorized.scope), 'post')
        // The thread is row-locked, so a marking that commits first is seen here (REQ-M09: a case refuses every change).
        const refusal = messageChangeRefusal({
          threadIsCase: thread.isCase,
          system: isSystemMessage({ kind: message.kind, authorPersonId: message.authorPersonId ?? null }),
          deleted: access.deleted,
        })
        if (refusal) return communicationErrors.throw(refusal)
        const editorPersonId = selfPersonId(authorized.scope)
        em.persist(
          em.create(ThreadMessage, {
            id: rowId,
            ...scope,
            threadId: thread.id,
            kind,
            supersedesMessageId: message.id,
            authorPersonId: editorPersonId,
            actingRole: authorized.actingRole,
            audience: message.audience,
            body: kind === 'revision' ? ((authorized.parsed as { body?: string }).body ?? null) : null,
          }),
        )
        thread.lastMessageAt = new Date()
        await em.flush()
        return {
          threadId: thread.id,
          messageId: message.id,
          dispatchId: null,
          actingRole: authorized.actingRole,
          scope,
          threadUpdatedAt: thread.updatedAt.toISOString(),
        }
      })
      await emitAfterCommit(
        kind === 'revision' ? 'communication.message.updated' : 'communication.message.deleted',
        result.scope,
        { id: result.messageId, threadId: result.threadId },
      )
      return result
    },
    buildLog: async ({ result }) => ({
      ...(await communicationLog({
        labelKey: kind === 'revision' ? 'communication.audit.messages.revise' : 'communication.audit.messages.delete',
        fallback: kind === 'revision' ? 'Edit a message' : 'Delete a message',
        resourceKind: MESSAGE_RESOURCE_KIND,
        resourceId: result.messageId,
        scope: result.scope,
        actingRole: result.actingRole,
        parent: { resourceKind: THREAD_RESOURCE_KIND, resourceId: result.threadId },
      })),
      // No redo input: the raw input of a revision holds the free-text message body (#1664).
      replayable: false,
    }),
  }
}

// --- communication.threads.mark_case ------------------------------------------------------------------------------

export type MarkCaseResult = {
  threadId: string
  actingRole: string
  scope: CommunicationScope
  caseOpenedAt: string
  threadUpdatedAt: string
}

/**
 * Marks a thread as a case (foundation III REQ-M09, DD-M11; club spec REQ-010): the coordinator of the thread's section
 * or the administrator, with the thread's version (S5.2). Records who (`case_opened_by_person_id`), when
 * (`case_opened_at`) and the acting role (R01, the log's `context.actingRole`) with a conditional update, so a second
 * marking answers 409 `case_already_open`. Not undoable: an undo would unmark the case.
 */
const markCaseCommand: CommandHandler<Record<string, unknown>, MarkCaseResult> = {
  id: 'communication.threads.mark_case',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'communication.threads.mark_case', async (em) => {
      const provider = await moduleScopeOfInput(ctx, em, rawInput)
      const authorized = await authorizeScoped(
        {
          input: threadMarkCaseSchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: CASE_MANAGE_KINDS,
          loadTarget: (parsed, txEm, lock) => loadThread(txEm, trusted(ctx), parsed.threadId, lock),
          resolveTarget: (parsed, thread, scope) => (thread ? threadTarget(thread) : { id: parsed.threadId, ...scope }),
        },
        rawInput,
        ctx,
        em,
      )
      const thread = authorized.entity as Thread
      const scope = scopeOf(thread)
      if (thread.isCase) return communicationErrors.throw('case_already_open')
      const openedByPersonId = selfPersonId(authorized.scope)
      if (!openedByPersonId) return foundationErrors.throw(scopeDenialCode(authorized.scope))
      // A module scope's case: the built-in rule above, and the provider must let the caller read the thread.
      if (provider) await requireScopeAccess(provider, ctx, em, thread, openedByPersonId, 'read')
      const at = new Date()
      if (!(await openCase(em, scope, thread.id, openedByPersonId, at))) {
        return communicationErrors.throw('case_already_open')
      }
      return {
        threadId: thread.id,
        actingRole: authorized.actingRole,
        scope,
        caseOpenedAt: at.toISOString(),
        threadUpdatedAt: at.toISOString(),
      }
    })
    await emitAfterCommit('communication.case.opened', result.scope, { id: result.threadId })
    return result
  },
  buildLog: ({ result }) =>
    communicationLog({
      labelKey: 'communication.audit.threads.mark_case',
      fallback: 'Mark a thread as a case',
      resourceKind: THREAD_RESOURCE_KIND,
      resourceId: result.threadId,
      scope: result.scope,
      actingRole: result.actingRole,
      context: { caseOpenedAt: result.caseOpenedAt },
    }),
}

// --- communication.threads.mark_read ------------------------------------------------------------------------------

export type MarkReadResult = { threadId: string; lastReadAt: string }

const markReadCommand: CommandHandler<Record<string, unknown>, MarkReadResult> = {
  id: 'communication.threads.mark_read',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'communication.threads.mark_read', async (em) => {
      const provider = await moduleScopeOfInput(ctx, em, rawInput)
      const authorized = await authorizeScoped(
        {
          input: threadReadSchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: provider ? MODULE_SCOPE_KINDS : PARTICIPANT_KINDS,
          loadTarget: (parsed, txEm) => loadThreadAccess(ctx, txEm, parsed.threadId, undefined),
          // A read marker is the reader's own state, not an edit of the thread.
          lock: 'none',
          resolveTarget: (parsed, access, scope) => accessTarget(access, parsed.threadId, scope, provider !== null),
        },
        rawInput,
        ctx,
        em,
      )
      const access = authorized.entity as ThreadAccess
      if (!access.selfPersonId) return foundationErrors.throw(scopeDenialCode(authorized.scope))
      if (provider) await requireScopeAccess(provider, ctx, em, access.thread, access.selfPersonId, 'read')
      const at = new Date()
      await upsertReadMarker(em, scopeOf(access.thread), access.thread.id, access.selfPersonId, at)
      return { threadId: access.thread.id, lastReadAt: at.toISOString() }
    })
  },
}

// --- communication.threads.record_cancellation (the subscriber `communication:session-cancelled`) -----------------

export type CancellationResult = ThreadCommandResult & { threadCreated: boolean }

const recordCancellationCommand: CommandHandler<Record<string, unknown>, CancellationResult | null> = {
  id: 'communication.threads.record_cancellation',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'communication.threads.record_cancellation', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: cancellationSchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: ['system_job'],
          resolveTarget: (_parsed, _entity, scope) => ({ id: scope.organizationId, ...scope }),
          lock: 'none',
          scopeSource: { job: true },
        },
        rawInput,
        ctx,
        em,
      )
      const { parsed, tenantId, organizationId } = authorized
      const scope = { tenantId, organizationId }
      const directory = scheduleDirectory(ctx.container)
      if (!directory) return null
      const occurrence = (await directory.findOccurrences(scope, [parsed.occurrenceId], em)).get(parsed.occurrenceId)
      if (!occurrence || occurrence.status !== 'cancelled') return null
      await lockOccurrenceThread(em, organizationId, occurrence.id)
      const { timeZone } = await clubFacts(ctx.container, scope, em)
      let thread = await em.findOne(Thread, {
        ...scope,
        scopeType: 'occurrence',
        scopeId: occurrence.id,
        deletedAt: null,
      })
      const threadCreated = !thread
      const now = new Date()
      if (!thread) {
        thread = em.create(Thread, {
          id: randomUUID(),
          ...scope,
          scopeType: 'occurrence',
          scopeId: occurrence.id,
          sectionId: occurrence.sectionId,
          groupId: occurrence.groupId,
          subject: sessionLabel(occurrence.activityName, occurrence.startAt, timeZone),
          authorPersonId: null,
          lastMessageAt: now,
        })
        em.persist(thread)
        await em.flush()
      }
      const messageId = randomUUID()
      const audience: AudienceSpec = { kind: 'occurrence', ids: [occurrence.id] }
      const resolved = await resolveAudience(audience, {
        container: ctx.container,
        ...scope,
        scope: authorized.scope,
        em,
      })
      // #139: a coach's cancellation also reaches the section's live coordinators (as staff), never the canceller.
      const actorPersonId = parsed.actorPersonId ?? null
      const coordinatorIds = cancellationCoordinatorIds(
        parsed.actingRole ?? null,
        parsed.actingRole === 'coach'
          ? await personDirectory(ctx.container).sectionCoordinatorIdsOn(
              scope,
              occurrence.sectionId,
              occurrence.occurrenceDate,
              em,
            )
          : [],
        actorPersonId,
      )
      const coordinators =
        coordinatorIds.length > 0
          ? await resolveMembers(
              coordinatorIds.map((personId) => ({ personId, reason: 'coach' as const })),
              { container: ctx.container, ...scope, scope: authorized.scope, em },
            )
          : null
      const audienceRecipients = withExtraRecipients(resolved.recipients, coordinators?.recipients ?? [])
      // E-mail only: the in-app notice stays `activities.occurrence_cancelled` (REQ-M07).
      const recipients = emailOnlyRecipients(audienceRecipients, parsed.actorUserId ?? null)
      const reason = occurrence.cancelReason ?? ''
      // R01: the notice names who cancelled and in which role; an event older than #139 names nobody.
      const canceller = actorPersonId
        ? (await personDirectory(ctx.container).findPersons(scope, [actorPersonId], em)).get(actorPersonId)
        : undefined
      const cancelledBy = canceller ? cancelledByOf(canceller, parsed.actingRole ?? null) : null
      const { dispatchId, created } = await dispatchService(ctx).enqueue(
        em,
        {
          template: 'communication.session_cancelled',
          params: {
            threadId: thread.id,
            activityName: occurrence.activityName ?? '',
            startAt: occurrence.startAt.toISOString(),
            endAt: occurrence.endAt.toISOString(),
            gatheringAt: occurrence.gatheringAt?.toISOString() ?? null,
            timeZone,
            reason,
            ...(cancelledBy ? { cancelledByName: cancelledBy.name, cancelledByRole: cancelledBy.role } : {}),
          },
          recipients,
          audience,
          source: { module: 'communication', type: 'communication:thread_message', id: messageId },
          // Keyed by the cancellation event (S4.6): a replayed event finds this dispatch and adds nothing.
          idempotencyKey: `communication:cancel:${parsed.eventKey}`,
          actor: { userId: null, actingRole: 'system' },
          // J-SV02: the e-mail speaks the words of the session's section (REQ-SV08, #1683).
          vocabulary: await messageVocabulary(ctx.container, scope, { sectionId: occurrence.sectionId ?? null }),
        },
        { ...scope, scope: authorized.scope, em },
      )
      if (!created) {
        return {
          threadId: thread.id,
          messageId,
          dispatchId: null,
          actingRole: 'system',
          scope,
          threadUpdatedAt: thread.updatedAt.toISOString(),
          created: false,
          threadCreated,
        }
      }
      em.persist(
        em.create(ThreadMessage, {
          id: messageId,
          ...scope,
          threadId: thread.id,
          // A named canceller makes it a `cancellation` notice (#139); without one it stays the anonymous system message.
          kind: cancelledBy ? 'cancellation' : 'message',
          authorPersonId: cancelledBy ? actorPersonId : null,
          actingRole: cancelledBy?.role ?? 'system',
          audience: 'all',
          body: reason,
          dispatchId,
          recipientCount: recipients.filter((recipient) => recipient.channels.length > 0).length,
        }),
      )
      thread.lastMessageAt = now
      await em.flush()
      await insertParticipants(em, scope, thread.id, participantRows(audienceRecipients, null))
      return {
        threadId: thread.id,
        messageId,
        dispatchId,
        actingRole: 'system',
        scope,
        threadUpdatedAt: thread.updatedAt.toISOString(),
        created: true,
        threadCreated,
      }
    })
    if (!result?.created) return result
    await publishAfterCommit(ctx, result.dispatchId, result.scope)
    if (result.threadCreated)
      await emitAfterCommit('communication.thread.created', result.scope, { id: result.threadId })
    await emitAfterCommit('communication.message.posted', result.scope, {
      id: result.messageId,
      threadId: result.threadId,
    })
    return result
  },
}

// --- communication.threads.record_reschedule (the subscribers `communication:session-moved`, `…:schedule-changed`) ---

/** What a moved-session notice is about: its thread, its audience, the date its coordinators are read on, its texts. */
type RescheduleSubject = {
  scopeType: 'occurrence' | 'activity'
  scopeId: string
  sectionId: string
  groupId: string
  subject: string
  activityName: string
  onDate: string
  notice: RescheduleNotice
}

const MINUTE_MS = 60_000

/** The gathering instant `minutes` before `startAt`, or null without a gathering time. */
function gatheringIsoOf(startAt: Date, minutes: number | null): string | null {
  return minutes && minutes > 0 ? new Date(startAt.getTime() - minutes * MINUTE_MS).toISOString() : null
}

/**
 * The session (still planned — a session cancelled meanwhile announces nothing) or the activity a notice is about, read
 * through `activities.scheduleDirectory`, with the place names of `club_core`; null when there is nothing to announce.
 */
async function rescheduleSubject(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: CommunicationScope,
  input: z.output<typeof rescheduleSchema>,
  timeZone: string,
): Promise<RescheduleSubject | null> {
  const directory = scheduleDirectory(ctx.container)
  if (!directory) return null
  const places = async (ids: Array<string | null>) => {
    const wanted = [...new Set(ids.filter((id): id is string => id !== null))]
    const found = await clubCoreDirectory(ctx.container).findPlaces(scope, wanted, em)
    return (placeId: string | null, venueName: string | null) =>
      placeId ? (found.get(placeId)?.name ?? '') : (venueName ?? '')
  }
  if (input.activityId && input.scheduleChange) {
    const activity = (await directory.findActivities(scope, [input.activityId], em)).get(input.activityId)
    if (!activity) return null
    const change = input.scheduleChange
    const placeOf = await places([change.before.placeId, change.after.placeId])
    const rule = (value: typeof change.before) => ({
      startTime: value.startTime,
      endTime: value.endTime,
      gatheringMinutesBefore: value.gatheringMinutesBefore,
      place: placeOf(value.placeId, value.venueName),
    })
    return {
      scopeType: 'activity',
      scopeId: activity.id,
      sectionId: activity.sectionId,
      groupId: activity.groupId,
      subject: activity.name,
      activityName: activity.name,
      onDate: change.from,
      notice: {
        kind: 'series',
        from: change.from,
        movedCount: change.movedCount,
        before: rule(change.before),
        after: rule(change.after),
      },
    }
  }
  const occurrenceId = input.occurrenceId as string
  const occurrence = (await directory.findOccurrences(scope, [occurrenceId], em)).get(occurrenceId)
  const change = input.change
  if (!occurrence || occurrence.status !== 'planned' || !change) return null
  const placeOf = await places([change.before.placeId, occurrence.placeId ?? null])
  const after: ReschedulePoint = {
    startAt: occurrence.startAt.toISOString(),
    endAt: occurrence.endAt.toISOString(),
    gatheringAt: occurrence.gatheringAt?.toISOString() ?? null,
    place: placeOf(occurrence.placeId ?? null, occurrence.venueName ?? null),
  }
  const before: ReschedulePoint = {
    startAt: change.before.startAt,
    endAt: change.before.endAt,
    gatheringAt: gatheringIsoOf(new Date(change.before.startAt), change.before.gatheringMinutesBefore),
    place: placeOf(change.before.placeId, change.before.venueName),
  }
  return {
    scopeType: 'occurrence',
    scopeId: occurrence.id,
    sectionId: occurrence.sectionId,
    groupId: occurrence.groupId,
    subject: sessionLabel(occurrence.activityName, occurrence.startAt, timeZone),
    activityName: occurrence.activityName ?? '',
    onDate: occurrence.occurrenceDate,
    notice: change.kinds.includes('restored') ? { kind: 'restored', after } : { kind: 'moved', before, after },
  }
}

/**
 * `communication.threads.record_reschedule` (groups and activities parity spec REQ-A09, DD-A07, DD-A08; D-031 §7;
 * #271): the notice of a moved or restored session goes to its session thread (created on demand, locked as
 * `record_cancellation` locks it), the notice of a series change to the activity's thread. The message (`reschedule`)
 * is written whole in the club's language and names who made the change; the e-mail `communication.session_moved`
 * reaches the audience — the session's (or the activity's) and, for a coach's change, the section's coordinators —
 * never the actor, by e-mail only (the in-app notice is `activities.occurrence_moved`). Idempotent by the event key: a
 * replayed or concurrent event adds nothing. Not undoable: a sent e-mail cannot be recalled.
 */
const recordRescheduleCommand: CommandHandler<Record<string, unknown>, CancellationResult | null> = {
  id: 'communication.threads.record_reschedule',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'communication.threads.record_reschedule', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: rescheduleSchema,
          resourceKind: THREAD_RESOURCE_KIND,
          allowedKinds: ['system_job'],
          resolveTarget: (_parsed, _entity, scope) => ({ id: scope.organizationId, ...scope }),
          lock: 'none',
          scopeSource: { job: true },
        },
        rawInput,
        ctx,
        em,
      )
      const { parsed, tenantId, organizationId } = authorized
      const scope = { tenantId, organizationId }
      const { timeZone, defaultLocale } = await clubFacts(ctx.container, scope, em)
      const target = await rescheduleSubject(ctx, em, scope, parsed, timeZone)
      if (!target) return null
      await lockOccurrenceThread(em, organizationId, target.scopeId)
      let thread = await em.findOne(Thread, {
        ...scope,
        scopeType: target.scopeType,
        scopeId: target.scopeId,
        deletedAt: null,
      })
      const threadCreated = !thread
      const now = new Date()
      if (!thread) {
        thread = em.create(Thread, {
          id: randomUUID(),
          ...scope,
          scopeType: target.scopeType,
          scopeId: target.scopeId,
          sectionId: target.sectionId,
          groupId: target.groupId,
          subject: target.subject,
          authorPersonId: null,
          lastMessageAt: now,
        })
        em.persist(thread)
        await em.flush()
      }
      const messageId = randomUUID()
      const audience: AudienceSpec = { kind: target.scopeType, ids: [target.scopeId] }
      const audienceCtx = { container: ctx.container, ...scope, scope: authorized.scope, em }
      const resolved = await resolveAudience(audience, audienceCtx)
      // As for a cancellation (#139): a coach's change also reaches the section's live coordinators, never the actor.
      const actorPersonId = parsed.actorPersonId ?? null
      const coordinatorIds = cancellationCoordinatorIds(
        parsed.actingRole ?? null,
        parsed.actingRole === 'coach'
          ? await personDirectory(ctx.container).sectionCoordinatorIdsOn(scope, target.sectionId, target.onDate, em)
          : [],
        actorPersonId,
      )
      const coordinators =
        coordinatorIds.length > 0
          ? await resolveMembers(
              coordinatorIds.map((personId) => ({ personId, reason: 'coach' as const })),
              audienceCtx,
            )
          : null
      const audienceRecipients = withExtraRecipients(resolved.recipients, coordinators?.recipients ?? [])
      // E-mail only: the in-app notice is `activities.occurrence_moved`. The actor is left out by user and by person.
      const recipients = emailOnlyRecipients(audienceRecipients, parsed.actorUserId ?? null).filter(
        (recipient) => recipient.personId !== actorPersonId,
      )
      const actor = actorPersonId
        ? (await personDirectory(ctx.container).findPersons(scope, [actorPersonId], em)).get(actorPersonId)
        : undefined
      const movedBy = actor ? cancelledByOf(actor, parsed.actingRole ?? null) : null
      const body = await renderLocalized(
        defaultLocale,
        (t, locale) =>
          rescheduleLines(t, target.notice, { activityName: target.activityName, locale, timeZone }, movedBy).lead,
      )
      const { dispatchId, created } = await dispatchService(ctx).enqueue(
        em,
        {
          template: 'communication.session_moved',
          params: {
            threadId: thread.id,
            activityName: target.activityName,
            timeZone,
            notice: target.notice,
            ...(movedBy ? { movedByName: movedBy.name, movedByRole: movedBy.role } : {}),
          },
          recipients,
          audience,
          source: { module: 'communication', type: 'communication:thread_message', id: messageId },
          // Keyed by the change event (DD-A09): a replayed event finds this dispatch and adds nothing.
          idempotencyKey: `communication:reschedule:${parsed.eventKey}`,
          actor: { userId: null, actingRole: 'system' },
          vocabulary: await messageVocabulary(ctx.container, scope, { sectionId: target.sectionId ?? null }),
        },
        { ...scope, scope: authorized.scope, em },
      )
      if (!created) {
        return {
          threadId: thread.id,
          messageId,
          dispatchId: null,
          actingRole: 'system',
          scope,
          threadUpdatedAt: thread.updatedAt.toISOString(),
          created: false,
          threadCreated,
        }
      }
      em.persist(
        em.create(ThreadMessage, {
          id: messageId,
          ...scope,
          threadId: thread.id,
          kind: 'reschedule',
          authorPersonId: movedBy ? actorPersonId : null,
          actingRole: movedBy?.role ?? 'system',
          audience: 'all',
          body,
          dispatchId,
          recipientCount: recipients.filter((recipient) => recipient.channels.length > 0).length,
        }),
      )
      thread.lastMessageAt = now
      await em.flush()
      await insertParticipants(em, scope, thread.id, participantRows(audienceRecipients, null))
      return {
        threadId: thread.id,
        messageId,
        dispatchId,
        actingRole: 'system',
        scope,
        threadUpdatedAt: thread.updatedAt.toISOString(),
        created: true,
        threadCreated,
      }
    })
    if (!result?.created) return result
    await publishAfterCommit(ctx, result.dispatchId, result.scope)
    if (result.threadCreated)
      await emitAfterCommit('communication.thread.created', result.scope, { id: result.threadId })
    await emitAfterCommit('communication.message.posted', result.scope, {
      id: result.messageId,
      threadId: result.threadId,
    })
    return result
  },
}

registerCommand(createThreadCommand)
registerCommand(startDirectCommand)
registerCommand(createInScopeCommand)
registerCommand(replyCommand)
registerCommand(changeMessageCommand('revision'))
registerCommand(changeMessageCommand('tombstone'))
registerCommand(markCaseCommand)
registerCommand(markReadCommand)
registerCommand(recordCancellationCommand)
registerCommand(recordRescheduleCommand)
