// Pure rules of the thread scope seam (#1860, D-067 PC-8): a module registers a thread scope type of its own from its
// `di.ts` with a provider that answers who takes part in a thread of that scope, whether a caller may read or post in
// it, and the section the thread belongs to. `communication` keeps the storage, the history, the cases, the unread
// state, the e-mail and the routes. Nothing here touches the database or the container; the registration and the
// resolver live in `services/thread-scopes.ts`.
import { THREAD_SCOPE_TYPES, memberThreadPath, type ThreadScopeType } from './thread-rules'

/** A module scope type: lower snake case, 3 to 40 characters, starting with a letter. */
export const THREAD_SCOPE_TYPE_PATTERN = /^[a-z][a-z0-9_]{2,39}$/

/** The DI token prefix of a registered thread scope (`communication.threadScope.<type>`). */
export const THREAD_SCOPE_TOKEN_PREFIX = 'communication.threadScope.'

/**
 * The reasons a provider may give for a participant. `coach` and `staff` make the person the thread's staff (they see
 * every reply and a reply of theirs reaches everyone); `participant`, `guardian` and `direct` make them a member, whose
 * reply reaches the staff only. `author` is the core's own reason and is never taken from a provider.
 */
export const THREAD_SCOPE_PARTICIPANT_REASONS = ['participant', 'coach', 'guardian', 'direct', 'staff'] as const
export type ThreadScopeParticipantReason = (typeof THREAD_SCOPE_PARTICIPANT_REASONS)[number]

/** The caller a provider decides about: the signed-in user and the person they are in this club (null when none). */
export type ThreadScopeCaller = { scopeId: string; userId: string | null; personId: string | null }

export type ThreadScopeAccess = { read: boolean; post: boolean }

export type ThreadScopeParticipant = { personId: string; reasons: ThreadScopeParticipantReason[] }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** True for a built-in scope type (`club`, `section`, `group`, `activity`, `occurrence`, `direct`). */
export function isBuiltInThreadScope(type: string): type is ThreadScopeType {
  return (THREAD_SCOPE_TYPES as readonly string[]).includes(type)
}

/** True for a value a module may register as its scope type: the pattern, never a built-in type. */
export function isModuleThreadScopeType(value: unknown): value is string {
  return typeof value === 'string' && THREAD_SCOPE_TYPE_PATTERN.test(value) && !isBuiltInThreadScope(value)
}

/** The DI token of a module scope type. */
export function threadScopeToken(type: string): string {
  return `${THREAD_SCOPE_TOKEN_PREFIX}${type}`
}

/** Why a registration is invalid (`ThreadScopeProvider` of `services/thread-scopes.ts`), or null for a valid one. */
export function threadScopeProviderProblem(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return 'not an object'
  const provider = value as Record<string, unknown>
  if (!isModuleThreadScopeType(provider.type)) {
    return `type must match ${THREAD_SCOPE_TYPE_PATTERN.source} and must not be a built-in scope type`
  }
  for (const key of ['participants', 'access', 'sectionSnapshot'] as const) {
    if (typeof provider[key] !== 'function') return `${key} must be a function`
  }
  return null
}

/**
 * The caller's access as the core applies it (fail closed): only a literal `true` grants, and posting needs reading.
 */
export function normalizeThreadScopeAccess(value: unknown): ThreadScopeAccess {
  if (typeof value !== 'object' || value === null) return { read: false, post: false }
  const access = value as Record<string, unknown>
  const read = access.read === true
  return { read, post: read && access.post === true }
}

function isReason(value: unknown): value is ThreadScopeParticipantReason {
  return (THREAD_SCOPE_PARTICIPANT_REASONS as readonly unknown[]).includes(value)
}

/**
 * The provider's participants as the core stores them: entries without a valid person id are dropped, reasons are kept
 * from the closed list only (`participant` when none is left), a person named twice is merged; sorted by person id.
 */
export function normalizeThreadScopeParticipants(value: unknown): ThreadScopeParticipant[] {
  if (!Array.isArray(value)) return []
  const rows = new Map<string, Set<ThreadScopeParticipantReason>>()
  for (const entry of value as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue
    const { personId, reasons } = entry as { personId?: unknown; reasons?: unknown }
    if (typeof personId !== 'string' || !UUID.test(personId)) continue
    const id = personId.toLowerCase()
    const set = rows.get(id) ?? new Set<ThreadScopeParticipantReason>()
    for (const reason of Array.isArray(reasons) ? reasons : []) if (isReason(reason)) set.add(reason)
    rows.set(id, set)
  }
  return [...rows]
    .map(([personId, set]) => ({ personId, reasons: set.size > 0 ? [...set].sort() : ['participant' as const] }))
    .sort((a, b) => a.personId.localeCompare(b.personId))
}

/** The participants who are persons of this club (`knownIds`: the ids the club's contact lookup found); others dropped. */
export function participantsAmong(
  participants: readonly ThreadScopeParticipant[],
  knownIds: ReadonlySet<string>,
): ThreadScopeParticipant[] {
  return participants.filter((participant) => knownIds.has(participant.personId))
}

/** The provider's section snapshot: a section id, or null for anything else. */
export function normalizeSectionSnapshot(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null
}

/**
 * The participant rows of a new thread of a module scope: the author (`author`, plus the provider's reasons when the
 * provider names them too) and the provider's participants.
 */
export function scopeParticipantRows(
  participants: readonly ThreadScopeParticipant[],
  authorPersonId: string,
): Array<{ personId: string; reasons: string[] }> {
  const rows = participants.map((participant) => ({
    personId: participant.personId,
    reasons:
      participant.personId === authorPersonId ? ['author', ...participant.reasons].sort() : [...participant.reasons],
  }))
  if (!rows.some((row) => row.personId === authorPersonId)) rows.push({ personId: authorPersonId, reasons: ['author'] })
  return rows.sort((a, b) => a.personId.localeCompare(b.personId))
}

/**
 * The participant row of a caller who may post in a module scope but whom the provider does not name: a member
 * (`direct`), so their reply reaches the thread's staff only.
 */
export function joiningParticipantRow(personId: string): { personId: string; reasons: string[] } {
  return { personId, reasons: ['direct'] }
}

/** The longest thread link a provider may give (#1949); a route path is far shorter. */
export const THREAD_HREF_MAX = 500

/** A same-origin path: one leading slash (never `//` or `/\`), no scheme or host, no whitespace, backslash or control. */
const SAME_ORIGIN_PATH = /^\/(?![/\\])[^\s\\\u0000-\u001f\u007f]*$/

/** True for a link a notice may carry as the thread's link (#1949): a same-origin path of at most `THREAD_HREF_MAX`. */
export function isSameOriginPath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= THREAD_HREF_MAX && SAME_ORIGIN_PATH.test(value)
}

/**
 * Why a provider's thread link was dropped: `invalid` (not a same-origin path, a promise included) or `threw`.
 * Absent, `undefined` and `null` are no problem: the notice keeps the core's own link.
 */
export type ThreadHrefProblem = 'invalid' | 'threw'

/**
 * The link of a module scope's thread from the provider's optional `threadHref(threadId, scopeId)` (#1949): the path it
 * gives when it is a same-origin path, else null with the problem (null without one when it gives none or has none).
 */
export function providerThreadHref(
  provider: { threadHref?: unknown },
  threadId: string,
  scopeId: string,
): { href: string | null; problem: ThreadHrefProblem | null } {
  if (typeof provider.threadHref !== 'function') return { href: null, problem: null }
  let value: unknown
  try {
    value = (provider.threadHref as (threadId: string, scopeId: string) => unknown)(threadId, scopeId)
  } catch {
    return { href: null, problem: 'threw' }
  }
  if (value === null || value === undefined) return { href: null, problem: null }
  // The link is synchronous; a promise is refused, and its rejection is caught so it never ends the process.
  if (value instanceof Promise) value.catch(() => undefined)
  return isSameOriginPath(value) ? { href: value, problem: null } : { href: null, problem: 'invalid' }
}

/** The e-mail link of a message notice: a module scope's own link of the thread (#1949), else the member thread. */
export function messageEmailLink(threadId: string, link: string | undefined): string {
  return link ?? memberThreadPath(threadId)
}

/** The in-app link of a message notice: a module scope's own link (#1949), else null (the notification type's own). */
export function messageInAppLink(link: string | undefined): string | null {
  return link ?? null
}

/**
 * The stored participants of a module scope's thread whom the provider does not name today (#1997): only its access
 * can still admit them, so the core asks it for each of them before a message reaches them. `admitted` are persons
 * already known to read (the caller who passed the post check); they are not asked again.
 */
export function unnamedParticipantIds(
  stored: ReadonlyArray<{ personId: string }>,
  named: readonly ThreadScopeParticipant[],
  admitted: ReadonlySet<string>,
): string[] {
  const today = new Set(named.map((participant) => participant.personId))
  return stored
    .map((participant) => participant.personId)
    .filter((personId) => !today.has(personId) && !admitted.has(personId))
}

/**
 * The participants a message in a module scope's thread may reach at the moment of sending (#1997): every stored
 * participant the provider names today, with today's reasons, and every one it does not name but still lets read
 * (`readers`: its access, such as a caller who joined by posting), as a member (`direct`). Anyone else keeps their row
 * and their history but is reached by nothing. A stored reason never counts: a former coach whom the provider now
 * names as a participant is a member. The thread's author keeps the core's own `author` reason while they may read.
 * Sorted by person id.
 */
export function currentScopeParticipants(
  stored: ReadonlyArray<{ personId: string }>,
  named: readonly ThreadScopeParticipant[],
  readers: ReadonlySet<string>,
  threadAuthorPersonId: string | null,
): Array<{ personId: string; reasons: string[] }> {
  const today = new Map(named.map((participant) => [participant.personId, participant.reasons]))
  const rows: Array<{ personId: string; reasons: string[] }> = []
  for (const { personId } of stored) {
    const reasons = today.get(personId) ?? (readers.has(personId) ? joiningParticipantRow(personId).reasons : null)
    if (!reasons) continue
    rows.push({ personId, reasons: personId === threadAuthorPersonId ? ['author', ...reasons].sort() : [...reasons] })
  }
  return rows.sort((a, b) => a.personId.localeCompare(b.personId))
}
