// The read model of `communication` (foundation III REQ-M06, REQ-M10; DD-M12, DD-M13; R15): who is reading
// (their person, household and staff grants), the threads they see with unread state, a thread with its messages as
// the reader may see them, the unread count of the "Messages" tile, and the delivery status of a message for the
// staff. Visibility = participants ∪ the coordinators of the thread's section ∪ the club administrator; a member
// sees the messages for everyone and their own household's replies only — never another family's. A case (REQ-M09)
// keeps the same visibility and carries who marked it and when; the case register is the list filtered by `isCase`.
// The staff list filters by section (B-18, #103: a section the reader oversees, its groups', activities' and sessions'
// threads through the `section_id` snapshot) and names the last message; the thread page says which message the
// reader may delete and how many deliveries of each message are in each status.
// A thread of a module scope (#1860, D-067 PC-8; `services/thread-scopes.ts`) is never in these lists: it is listed by
// its scope (`listScopeThreads`) and opened when the scope's provider lets the reader read it; there is no staff grant
// on it (its staff are the participants the provider names as `coach` or `staff`) and an unregistered scope refuses.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { findActingRole, hasKind, type CalendarDate, type Scope } from '@vereino/core'
import {
  audienceProvider,
  contactResolver,
  foundationErrors,
  scopeContract,
  scopeDenialCode,
  trustedScopeOf,
  type DeliveryCounts,
  type DispatchService,
  type PagedDeliveries,
} from '@/modules/foundation'
import { Thread, ThreadMessage, ThreadParticipant, ThreadRead } from '../data/entities'
import {
  messageStamps,
  moduleScopeThreadHeaders,
  participationsOf,
  threadScopeTypeOf,
  type MessageStampRow,
  readMarkersOf,
  visibleThreadHeaders,
  type ThreadFilters,
  type ThreadHeader,
} from '../data/queries'
import { mayDeleteMessage, mayMarkCase } from '../lib/case-rules'
import {
  addressedPersonIds,
  byName,
  newestAddressedMessageAt,
  readStatusSummary,
  wardsByGuardian,
} from '../lib/read-status'
import {
  THREAD_READ_KINDS,
  audienceKindOf,
  excerpt,
  grantIds,
  householdOf,
  NOTICE_MESSAGE_KINDS,
  ORIGINAL_MESSAGE_KINDS,
  isOriginalMessage,
  isSystemMessage,
  isThreadStaff,
  isUnread,
  isVisibleTo,
  lastVisibleMessage,
  lastVisibleMessageAt,
  latestMessages,
  maySeeSection,
  pageWindow,
  pagedEnvelope,
  selfPersonId,
  type MessageAudience,
  type MessageKind,
  type MessageRow,
  type ThreadScopeType,
} from '../lib/thread-rules'
import { wardThreadsOf, type WardThreads } from '../lib/member-inbox'
import { isBuiltInThreadScope, type ThreadScopeAccess } from '../lib/thread-scopes'
import { resolveThreadScope, threadScopeAccess, type ThreadScopeProvider } from './thread-scopes'
import { activeGuardians, findPersons, groupDirectory, personName, type CommunicationScope } from './directory'
import { targetLabels } from './targets'

/** The reader: the trusted organization, their grants, their person and household. */
export type Viewer = {
  container: AwilixContainer
  scope: CommunicationScope
  /** The signed-in user (the feature check of "Mark as case"). */
  userId: string | null
  grants: Scope
  personId: string | null
  household: Set<string>
  clubWide: boolean
  sectionIds: string[]
}

/** The reader of a request, or null without a trusted organization. */
export async function viewerOf(ctx: CommandRuntimeContext): Promise<Viewer | null> {
  const scope = trustedScopeOf(ctx)
  if (!scope) return null
  const grants = await scopeContract.resolve(ctx)
  const personId = selfPersonId(grants)
  const wardIds = grantIds(grants, 'guardian')
  const selfIds = personId ? [personId] : []
  let guardians = new Map<string, string[]>()
  if (selfIds.length + wardIds.length > 0) {
    const club = await contactResolver(ctx.container).club({ container: ctx.container, ...scope, scope: grants })
    guardians = await activeGuardians(ctx.container, scope, [...selfIds, ...wardIds], club.today)
  }
  return {
    container: ctx.container,
    scope,
    userId: ctx.auth?.sub ?? null,
    grants,
    personId,
    household: householdOf(selfIds, wardIds, guardians),
    clubWide: hasKind(grants, 'club_admin'),
    sectionIds: grantIds(grants, 'coordinator'),
  }
}

const isId = (value: string | null): value is string => value !== null

/** The feature of marking a case (club spec ACL; the route of `communication.threads.mark_case` requires it). */
const CASE_FEATURE = 'communication.cases.manage'

/** Whether the reader holds a feature in the organization (wildcard-aware, the platform's check). */
async function hasFeature(viewer: Viewer, feature: string): Promise<boolean> {
  if (!viewer.userId) return false
  const rbac = viewer.container.resolve<RbacService>('rbacService')
  return rbac.userHasAllFeatures(viewer.userId, [feature], viewer.scope)
}

function emOf(viewer: Viewer): EntityManager {
  return viewer.container.resolve<EntityManager>('em').fork()
}

function headerTarget(
  viewer: Viewer,
  header: Pick<ThreadHeader, 'id' | 'sectionId' | 'groupId' | 'scopeType' | 'scopeId'>,
) {
  return {
    id: header.id,
    ...viewer.scope,
    sectionId: header.sectionId,
    groupId: header.groupId,
    occurrenceId: header.scopeType === 'occurrence' ? header.scopeId : null,
  }
}

/** The staff grant (coordinator of the section, club administrator) the reader holds on a thread, or null. */
export function staffRoleOn(
  viewer: Viewer,
  header: Pick<ThreadHeader, 'id' | 'sectionId' | 'groupId' | 'scopeType' | 'scopeId'>,
) {
  return findActingRole(viewer.grants, THREAD_READ_KINDS, headerTarget(viewer, header))
}

export type ThreadListItem = {
  id: string
  scopeType: ThreadScopeType
  scopeId: string | null
  scopeLabel: string | null
  subject: string
  authorName: string | null
  isCase: boolean
  caseOpenedAt: string | null
  caseOpenedByName: string | null
  lastMessageAt: string
  createdAt: string
  messageCount: number
  /** The newest message the reader sees, their own included: its author (null for a system message) and time. */
  lastMessage: { authorName: string | null; system: boolean; createdAt: string } | null
  unread: boolean
}

export type ThreadListQuery = {
  page?: number
  pageSize?: number
  filters: Omit<ThreadFilters, 'ward'>
  /** The threads about one of the reader's wards (E06-S20); any other person lists nothing. */
  wardId?: string
  unreadOnly: boolean
  /** `member`: the inbox — the reader's own threads only, whatever their staff grants allow. */
  participantOnly: boolean
}

type Summary = {
  header: ThreadHeader
  unread: boolean
  messageCount: number
  lastAt: Date
  last: MessageStampRow | null
}

async function summaries(
  em: EntityManager,
  viewer: Viewer,
  headers: readonly ThreadHeader[],
  moduleScope = false,
): Promise<Summary[]> {
  const ids = headers.map((header) => header.id)
  const [stamps, participations, reads] = await Promise.all([
    messageStamps(em, viewer.scope, ids),
    viewer.personId ? participationsOf(em, viewer.scope, viewer.personId, ids) : new Map<string, string[]>(),
    viewer.personId ? readMarkersOf(em, viewer.scope, viewer.personId, ids) : new Map<string, Date>(),
  ])
  const byThread = new Map<string, typeof stamps>()
  for (const stamp of stamps) byThread.set(stamp.threadId, [...(byThread.get(stamp.threadId) ?? []), stamp])
  return headers.map((header) => {
    const staff = isThreadStaff({
      viewerPersonId: viewer.personId,
      authorPersonId: header.authorPersonId,
      participantReasons: participations.get(header.id) ?? null,
      staffRole: moduleScope ? null : staffRoleOn(viewer, header),
    })
    const reader = { personId: viewer.personId, staff, household: viewer.household }
    const threadStamps = byThread.get(header.id) ?? []
    const lastVisible = lastVisibleMessageAt(threadStamps, reader)
    const messageCount = threadStamps.filter((stamp) => isOriginalMessage(stamp) && isVisibleTo(stamp, reader)).length
    return {
      header,
      unread: viewer.personId ? isUnread(lastVisible, reads.get(header.id) ?? null) : false,
      messageCount,
      lastAt: lastVisible && lastVisible > header.createdAt ? lastVisible : header.createdAt,
      last: lastVisibleMessage(threadStamps, reader),
    }
  })
}

function visibility(viewer: Viewer, participantOnly: boolean) {
  return { personId: viewer.personId, clubWide: viewer.clubWide, sectionIds: viewer.sectionIds, participantOnly }
}

/** The subjects of threads, decrypted, by id. */
async function subjectsOf(em: EntityManager, viewer: Viewer, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const rows = await findWithDecryption(
    em,
    Thread,
    { id: { $in: [...ids] }, ...viewer.scope },
    { fields: ['id', 'subject', 'tenantId', 'organizationId'] },
    viewer.scope,
  )
  return new Map(rows.map((row) => [row.id, row.subject]))
}

/** Every period of membership, so a thread of a group the ward has left still concerns it. */
const ANY_PERIOD = { from: '0001-01-01', to: '9999-12-31' }

/** The groups and sections that make a thread one about the ward (`groups.directory`, never its entities). */
async function wardThreads(viewer: Viewer, wardId: string): Promise<WardThreads> {
  const directory = groupDirectory(viewer.container)
  const memberships = await directory.membershipsOf(viewer.scope, [wardId], ANY_PERIOD)
  const groups = await directory.findGroups(viewer.scope, [...new Set(memberships.map((row) => row.groupId))])
  return wardThreadsOf(wardId, memberships, groups)
}

/** The threads the reader sees, newest activity first, in the S6.4 envelope. */
export async function listThreads(viewer: Viewer, query: ThreadListQuery) {
  const em = emOf(viewer)
  const window = pageWindow(query.page, query.pageSize)
  // A section outside the reader's grants lists nothing, so a forged id never shows another section's threads.
  if (query.filters.sectionId && !maySeeSection(viewer, query.filters.sectionId)) {
    return pagedEnvelope<ThreadListItem>([], 0, window)
  }
  // Likewise a person who is not the reader's ward: a forged id never narrows to someone else's child.
  if (query.wardId && !grantIds(viewer.grants, 'guardian').includes(query.wardId)) {
    return pagedEnvelope<ThreadListItem>([], 0, window)
  }
  const filters: ThreadFilters = query.wardId
    ? { ...query.filters, ward: await wardThreads(viewer, query.wardId) }
    : query.filters
  const headers = await visibleThreadHeaders(em, viewer.scope, visibility(viewer, query.participantOnly), filters)
  return pageOf(em, viewer, await summaries(em, viewer, headers), query.unreadOnly, window)
}

/**
 * The threads of one module scope (#1860, D-067 PC-8) when its provider lets the reader read it, newest activity first,
 * in the S6.4 envelope; 403 `scope_denied` otherwise and for an unregistered scope. The reader's grants play no part.
 */
export async function listScopeThreads(
  viewer: Viewer,
  query: {
    scopeType: string
    scopeId: string
    page?: number
    pageSize?: number
    isCase?: boolean
    unreadOnly: boolean
  },
) {
  const em = emOf(viewer)
  const window = pageWindow(query.page, query.pageSize)
  const provider = resolveThreadScope(viewer.container, query.scopeType)
  if (!provider || !(await scopeAccessOf(viewer, em, provider, query.scopeId)).read) {
    return foundationErrors.throw('scope_denied')
  }
  const headers = await moduleScopeThreadHeaders(em, viewer.scope, {
    scopeType: query.scopeType,
    scopeId: query.scopeId,
    ...(query.isCase === undefined ? {} : { isCase: query.isCase }),
  })
  return pageOf(em, viewer, await summaries(em, viewer, headers, true), query.unreadOnly, window)
}

/** The reader's access to a module scope, as its provider answers it in the reader's trusted scope (fail closed). */
function scopeAccessOf(
  viewer: Viewer,
  em: EntityManager,
  provider: ThreadScopeProvider,
  scopeId: string,
): Promise<ThreadScopeAccess> {
  return threadScopeAccess(
    provider,
    { ...viewer.scope, em },
    { scopeId, userId: viewer.userId, personId: viewer.personId },
  )
}

/** One page of thread summaries as list items, newest activity first. */
async function pageOf(
  em: EntityManager,
  viewer: Viewer,
  summaryList: Summary[],
  unreadOnly: boolean,
  window: { page: number; pageSize: number; offset: number },
) {
  const all = summaryList.sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime())
  const matching = unreadOnly ? all.filter((summary) => summary.unread) : all
  const page = matching.slice(window.offset, window.offset + window.pageSize)
  const ids = page.map((summary) => summary.header.id)
  const [subjects, labels, authors] = await Promise.all([
    subjectsOf(em, viewer, ids),
    targetLabels(
      viewer.container,
      viewer.scope,
      page.map((summary) => summary.header),
    ),
    findPersons(
      viewer.container,
      viewer.scope,
      page.flatMap(({ header, last }) =>
        [header.authorPersonId, header.caseOpenedByPersonId, last?.authorPersonId ?? null].filter(isId),
      ),
    ),
  ])
  const items: ThreadListItem[] = page.map(({ header, unread, messageCount, lastAt, last }) => ({
    id: header.id,
    scopeType: header.scopeType,
    scopeId: header.scopeId,
    scopeLabel: header.scopeId ? (labels.get(`${header.scopeType}:${header.scopeId}`) ?? null) : null,
    subject: subjects.get(header.id) ?? '',
    authorName: header.authorPersonId ? personName(authors.get(header.authorPersonId)) : null,
    isCase: header.isCase,
    caseOpenedAt: header.caseOpenedAt?.toISOString() ?? null,
    caseOpenedByName: header.caseOpenedByPersonId ? personName(authors.get(header.caseOpenedByPersonId)) : null,
    lastMessageAt: lastAt.toISOString(),
    createdAt: header.createdAt.toISOString(),
    messageCount,
    lastMessage: last
      ? {
          authorName: last.authorPersonId ? personName(authors.get(last.authorPersonId)) : null,
          system: isSystemMessage(last),
          createdAt: last.createdAt.toISOString(),
        }
      : null,
    unread,
  }))
  return pagedEnvelope(items, matching.length, window)
}

/** The number of the reader's own threads with an unread message (the "Messages" tile, DD-M13). */
export async function unreadCount(viewer: Viewer): Promise<number> {
  if (!viewer.personId) return 0
  const em = emOf(viewer)
  const headers = await visibleThreadHeaders(em, viewer.scope, visibility(viewer, true), {})
  return (await summaries(em, viewer, headers)).filter((summary) => summary.unread).length
}

export type ThreadMessageItem = {
  id: string
  authorName: string | null
  own: boolean
  actingRole: string
  audience: MessageAudience
  body: string | null
  createdAt: string
  editedAt: string | null
  deleted: boolean
  system: boolean
  /** The original message's kind: a message, a cancellation notice or a moved-session notice (REQ-A09). */
  kind: MessageKind
  recipientCount: number
  hasDeliveries: boolean
  /** The reader may delete the message now (B-19): its author or staff, not a case, not a system or deleted one. */
  canDelete: boolean
  /** The message's deliveries by status for a reader who sees the delivery status; null otherwise or without any. */
  deliveryCounts: DeliveryCounts | null
  /** The e-mail deliveries of the reader's own message by status (M-07, E06-S20); null for others' or without any. */
  emailCounts: DeliveryCounts | null
}

export type ThreadDetail = {
  id: string
  scopeType: ThreadScopeType
  scopeId: string | null
  scopeLabel: string | null
  subject: string
  authorName: string | null
  isCase: boolean
  caseOpenedAt: string | null
  caseOpenedByName: string | null
  createdAt: string
  updatedAt: string
  lastMessageAt: string
  /** The reader is the thread's staff: they see every reply and the delivery status. */
  staff: boolean
  /** The reader may see the delivery status (the author, the section's coordinator, the administrator). */
  canSeeDeliveries: boolean
  /** The reader may mark the thread as a case (REQ-M09): not a case yet, a staff grant on it and the feature. */
  canMarkCase: boolean
  unread: boolean
  messages: ThreadMessageItem[]
}

/**
 * A thread the reader may open, or 404 (unknown) / 403 `scope_denied` (not theirs; `scope_unlinked` when the account
 * is not linked to a person of this club, #155).
 */
async function visibleHeader(em: EntityManager, viewer: Viewer, threadId: string) {
  const thread = await findOneWithDecryption(
    em,
    Thread,
    { id: threadId, ...viewer.scope, deletedAt: null },
    undefined,
    viewer.scope,
  )
  if (!thread) return null
  const header: ThreadHeader = {
    id: thread.id,
    scopeType: thread.scopeType,
    scopeId: thread.scopeId ?? null,
    sectionId: thread.sectionId ?? null,
    groupId: thread.groupId ?? null,
    authorPersonId: thread.authorPersonId ?? null,
    isCase: thread.isCase,
    caseOpenedAt: thread.caseOpenedAt ?? null,
    caseOpenedByPersonId: thread.caseOpenedByPersonId ?? null,
    lastMessageAt: thread.lastMessageAt,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
  }
  const participations = viewer.personId
    ? await participationsOf(em, viewer.scope, viewer.personId, [thread.id])
    : new Map<string, string[]>()
  const reasons = participations.get(thread.id) ?? null
  const moduleScope = !isBuiltInThreadScope(header.scopeType)
  // A module scope's thread: its provider's read access replaces the grant rules; posting decides who edits.
  const scopeAccess = moduleScope ? await moduleThreadAccess(em, viewer, header) : null
  const staffRole = moduleScope ? null : staffRoleOn(viewer, header)
  if (scopeAccess ? !scopeAccess.read : !reasons && !staffRole) {
    return foundationErrors.throw(scopeDenialCode(viewer.grants))
  }
  const staff = isThreadStaff({
    viewerPersonId: viewer.personId,
    authorPersonId: header.authorPersonId,
    participantReasons: reasons,
    staffRole,
  })
  return { thread, header, staff, staffRole, reasons, mayPost: scopeAccess?.post ?? true }
}

/** The reader's access to a module scope's thread; none for an unregistered scope or a thread without a scope id. */
async function moduleThreadAccess(em: EntityManager, viewer: Viewer, header: ThreadHeader): Promise<ThreadScopeAccess> {
  const provider = resolveThreadScope(viewer.container, header.scopeType)
  if (!provider || !header.scopeId) return { read: false, post: false }
  return scopeAccessOf(viewer, em, provider, header.scopeId)
}

export async function threadDetail(viewer: Viewer, threadId: string): Promise<ThreadDetail | null> {
  const em = emOf(viewer)
  const found = await visibleHeader(em, viewer, threadId)
  if (!found) return null
  const { thread, header, staff, staffRole, mayPost } = found
  // Marking a case keeps the built-in rule in a module scope too (the section snapshot's coordinator, the administrator).
  const caseRole = isBuiltInThreadScope(header.scopeType) ? staffRole : staffRoleOn(viewer, header)
  const rows = await findWithDecryption(
    em,
    ThreadMessage,
    { ...viewer.scope, threadId: thread.id },
    { orderBy: { createdAt: 'asc' } },
    viewer.scope,
  )
  const byId = new Map(rows.map((row) => [row.id, row]))
  const reader = { personId: viewer.personId, staff, household: viewer.household }
  const views = latestMessages(
    rows.map((row): MessageRow => ({
      id: row.id,
      kind: row.kind,
      supersedesMessageId: row.supersedesMessageId ?? null,
      authorPersonId: row.authorPersonId ?? null,
      actingRole: row.actingRole,
      audience: row.audience,
      body: row.body ?? null,
      createdAt: row.createdAt,
    })),
  ).filter((view) => isVisibleTo(view, reader))
  const authorIds = [
    ...new Set([
      ...views.flatMap((view) => (view.authorPersonId ? [view.authorPersonId] : [])),
      ...[header.authorPersonId, header.caseOpenedByPersonId].filter(isId),
    ]),
  ]
  const canSeeDeliveries = staffRole !== null || (viewer.personId !== null && viewer.personId === header.authorPersonId)
  const dispatchIds = canSeeDeliveries
    ? views.flatMap((view) => {
        const dispatchId = byId.get(view.id)?.dispatchId
        return dispatchId ? [dispatchId] : []
      })
    : []
  const ownDispatchIds = views.flatMap((view) => {
    const dispatchId = byId.get(view.id)?.dispatchId
    return dispatchId && viewer.personId !== null && view.authorPersonId === viewer.personId ? [dispatchId] : []
  })
  const dispatch = viewer.container.resolve<DispatchService>('foundationDispatch')
  const dispatchCtx = { ...viewer.scope, scope: viewer.grants }
  const [names, labels, reads, hasCaseFeature, counts, emailCounts] = await Promise.all([
    findPersons(viewer.container, viewer.scope, authorIds),
    targetLabels(viewer.container, viewer.scope, [header]),
    viewer.personId ? readMarkersOf(em, viewer.scope, viewer.personId, [thread.id]) : new Map<string, Date>(),
    // Asked only when the marking is otherwise possible: a staff grant on a thread that is not a case yet.
    !header.isCase && caseRole ? hasFeature(viewer, CASE_FEATURE) : false,
    dispatchIds.length > 0 ? dispatch.countsOf(dispatchIds, dispatchCtx) : new Map<string, DeliveryCounts>(),
    ownDispatchIds.length > 0
      ? dispatch.countsOf(ownDispatchIds, dispatchCtx, { channel: 'email' })
      : new Map<string, DeliveryCounts>(),
  ])
  const lastVisible = lastVisibleMessageAt(
    rows.map((row) => ({
      authorPersonId: row.authorPersonId ?? null,
      audience: row.audience,
      createdAt: row.createdAt,
    })),
    reader,
  )
  return {
    id: thread.id,
    scopeType: header.scopeType,
    scopeId: header.scopeId,
    scopeLabel: header.scopeId ? (labels.get(`${header.scopeType}:${header.scopeId}`) ?? null) : null,
    subject: thread.subject,
    authorName: header.authorPersonId ? personName(names.get(header.authorPersonId)) : null,
    isCase: thread.isCase,
    caseOpenedAt: header.caseOpenedAt?.toISOString() ?? null,
    caseOpenedByName: header.caseOpenedByPersonId ? personName(names.get(header.caseOpenedByPersonId)) : null,
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
    lastMessageAt: thread.lastMessageAt.toISOString(),
    staff,
    canSeeDeliveries,
    canMarkCase: mayMarkCase({ isCase: header.isCase, staffRole: caseRole, hasCaseFeature }),
    unread: viewer.personId ? isUnread(lastVisible, reads.get(thread.id) ?? null) : false,
    messages: views.map((view) => {
      const row = byId.get(view.id)
      const own = viewer.personId !== null && view.authorPersonId === viewer.personId
      return {
        id: view.id,
        authorName: view.authorPersonId ? personName(names.get(view.authorPersonId)) : null,
        own,
        actingRole: view.actingRole,
        audience: view.audience,
        body: view.body,
        createdAt: view.createdAt.toISOString(),
        editedAt: view.editedAt?.toISOString() ?? null,
        deleted: view.deleted,
        system: view.system,
        kind: view.kind,
        recipientCount: row?.recipientCount ?? 0,
        hasDeliveries: canSeeDeliveries && Boolean(row?.dispatchId),
        canDelete: mayDeleteMessage({
          threadIsCase: header.isCase,
          system: view.system,
          deleted: view.deleted,
          // In a module scope only while the provider lets the author post.
          own: own && mayPost,
          staffRole,
        }),
        deliveryCounts: canSeeDeliveries && row?.dispatchId ? (counts.get(row.dispatchId) ?? null) : null,
        emailCounts: own && row?.dispatchId ? (emailCounts.get(row.dispatchId) ?? null) : null,
      }
    }),
  }
}

/**
 * The delivery status of one message of a thread (the first one when none is named), for the author, the section's
 * coordinator and the administrator (DD-M12; `DeliveryStatusList`). Never an address.
 */
export async function threadDeliveries(
  viewer: Viewer,
  threadId: string,
  query: { messageId?: string; page?: number; pageSize?: number; problemsOnly: boolean },
): Promise<PagedDeliveries | null> {
  const em = emOf(viewer)
  const found = await visibleHeader(em, viewer, threadId)
  if (!found) return null
  const { header, staffRole } = found
  if (!staffRole && !(viewer.personId && viewer.personId === header.authorPersonId)) {
    return foundationErrors.throw(scopeDenialCode(viewer.grants))
  }
  const message = await em.findOne(
    ThreadMessage,
    {
      ...viewer.scope,
      threadId,
      kind: { $in: [...ORIGINAL_MESSAGE_KINDS] },
      ...(query.messageId ? { id: query.messageId } : {}),
    },
    { orderBy: { createdAt: 'asc' }, fields: ['id', 'dispatchId'] },
  )
  if (!message?.dispatchId) return null
  const dispatch = viewer.container.resolve<DispatchService>('foundationDispatch')
  return dispatch.deliveriesOf(
    message.dispatchId,
    { page: query.page, pageSize: query.pageSize, problemsOnly: query.problemsOnly },
    { ...viewer.scope, scope: viewer.grants },
  )
}

export type ThreadReadStatusItem = {
  personId: string
  name: string | null
  /** The children of the thread's audience this person is the guardian of, by name; nothing else about them. */
  wards: Array<{ name: string | null }>
}

export type ThreadReadStatus = {
  /** The newest message for everyone the count is measured against; null when the thread has none left. */
  since: string | null
  addressedCount: number
  openedCount: number
  items: ThreadReadStatusItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/**
 * The audience members of a built-in thread scope today (the persons its provider returns), so a guardian in the list
 * is named with the child of this audience; none for a module scope, a thread without a scope id or a missing provider.
 */
async function audienceMemberIds(viewer: Viewer, header: ThreadHeader, today: CalendarDate): Promise<string[]> {
  if (!isBuiltInThreadScope(header.scopeType)) return []
  const kind = audienceKindOf(header.scopeType)
  if (kind !== 'club' && !header.scopeId) return []
  const provider = audienceProvider(viewer.container, kind)
  if (!provider) return []
  const members = await provider.members(
    { kind, ids: kind === 'club' ? [] : [header.scopeId as string] },
    { container: viewer.container, ...viewer.scope, scope: viewer.grants, today },
  )
  return [...new Set(members.map((member) => member.personId))]
}

/**
 * Who has opened a thread since its newest message for everyone (#2188, DD-M13): "opened by n of m" over the addressed
 * people (the participants who are not the thread's staff) and one page of those who have not, each once with the
 * children of the audience they are the guardian of. For the thread's author, the section's coordinator and the club
 * administrator (the delivery-status rule); anyone else who may open the thread gets 403 `scope_denied`. Only an
 * in-app open moves a read marker: an e-mail read is not tracked and counts as not opened.
 */
export async function threadReadStatus(
  viewer: Viewer,
  threadId: string,
  query: { page?: number; pageSize?: number },
): Promise<ThreadReadStatus | null> {
  const em = emOf(viewer)
  const found = await visibleHeader(em, viewer, threadId)
  if (!found) return null
  const { header, staffRole } = found
  if (!staffRole && !(viewer.personId && viewer.personId === header.authorPersonId)) {
    return foundationErrors.throw(scopeDenialCode(viewer.grants))
  }
  const window = pageWindow(query.page, query.pageSize)
  const [messages, participants, reads] = await Promise.all([
    em.find(
      ThreadMessage,
      { ...viewer.scope, threadId },
      { fields: ['id', 'kind', 'supersedesMessageId', 'audience', 'createdAt'], orderBy: { createdAt: 'asc' } },
    ),
    em.find(ThreadParticipant, { ...viewer.scope, threadId }, { fields: ['personId', 'reasons'] }),
    em.find(ThreadRead, { ...viewer.scope, threadId, deletedAt: null }, { fields: ['personId', 'lastReadAt'] }),
  ])
  const sinceAt = newestAddressedMessageAt(
    latestMessages(
      messages.map((row): MessageRow => ({
        id: row.id,
        kind: row.kind,
        supersedesMessageId: row.supersedesMessageId ?? null,
        authorPersonId: null,
        actingRole: '',
        audience: row.audience,
        body: null,
        createdAt: row.createdAt,
      })),
    ),
  )
  const summary = readStatusSummary(
    addressedPersonIds(participants),
    new Map(reads.map((row) => [row.personId, row.lastReadAt])),
    sinceAt,
  )
  const names = await findPersons(viewer.container, viewer.scope, summary.notOpenedIds)
  const sorted = byName(summary.notOpenedIds.map((personId) => ({ personId, name: personName(names.get(personId)) })))
  const page = sorted.slice(window.offset, window.offset + window.pageSize)
  let wardsOf = new Map<string, string[]>()
  let wardNames: Awaited<ReturnType<typeof findPersons>> = new Map()
  if (page.length > 0) {
    const club = await contactResolver(viewer.container).club({
      container: viewer.container,
      ...viewer.scope,
      scope: viewer.grants,
    })
    const memberIds = await audienceMemberIds(viewer, header, club.today)
    if (memberIds.length > 0) {
      const guardians = await activeGuardians(viewer.container, viewer.scope, memberIds, club.today)
      wardsOf = wardsByGuardian(
        guardians,
        page.map((row) => row.personId),
      )
      wardNames = await findPersons(viewer.container, viewer.scope, [...new Set([...wardsOf.values()].flat())])
    }
  }
  const items: ThreadReadStatusItem[] = page.map((row) => ({
    personId: row.personId,
    name: row.name,
    wards: byName(
      (wardsOf.get(row.personId) ?? []).map((wardId) => ({
        personId: wardId,
        name: personName(wardNames.get(wardId)),
      })),
    ).map(({ name }) => ({ name })),
  }))
  return {
    since: sinceAt?.toISOString() ?? null,
    addressedCount: summary.addressedCount,
    openedCount: summary.openedCount,
    ...pagedEnvelope(items, sorted.length, window),
  }
}

/**
 * Whether the newest session notice in a session's thread is a move (REQ-A09, #271): the share text then names the new
 * time, place and gathering. The caller has already authorized the session; only a yes or no leaves here.
 */
export async function sessionLastMoved(viewer: Viewer, occurrenceId: string): Promise<boolean> {
  const em = emOf(viewer)
  const thread = await em.findOne(
    Thread,
    { ...viewer.scope, scopeType: 'occurrence', scopeId: occurrenceId, deletedAt: null },
    { fields: ['id'] },
  )
  if (!thread) return false
  const notice = await em.findOne(
    ThreadMessage,
    { ...viewer.scope, threadId: thread.id, kind: { $in: [...NOTICE_MESSAGE_KINDS] } },
    { orderBy: { createdAt: 'desc' }, fields: ['id', 'kind'] },
  )
  return notice?.kind === 'reschedule'
}

/** The stored scope type of a live thread of the reader's organization, or null (#1860: the routes' feature gate). */
export function storedScopeTypeOf(viewer: Viewer, threadId: string): Promise<string | null> {
  return threadScopeTypeOf(emOf(viewer), viewer.scope, threadId)
}

/** The subject of a thread the reader may open, for the thread share text (DD-M14). */
export async function threadSubject(viewer: Viewer, threadId: string): Promise<string | null> {
  const em = emOf(viewer)
  const found = await visibleHeader(em, viewer, threadId)
  return found ? excerpt(found.thread.subject, 160) : null
}
