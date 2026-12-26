// The thread scope seam (#1860, D-067 PC-8; rules in `lib/thread-scopes.ts`). A module registers a scope type of its
// own from its `di.ts` with `registerThreadScope` (checked at boot) or as a plain `asValue` under
// `communication.threadScope.<type>`, so it need not import `communication`. The commands and the read model resolve
// the provider of a stored thread's scope type here and apply its answers through the normalisers, so a provider that
// answers anything but a literal `true` grants nothing. A built-in scope type can never be registered over; an
// unregistered or invalid module scope resolves to null and its threads are refused.
import type { EntityManager } from '@mikro-orm/postgresql'
import { asValue, type AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import {
  isBuiltInThreadScope,
  providerThreadHref,
  normalizeSectionSnapshot,
  normalizeThreadScopeAccess,
  normalizeThreadScopeParticipants,
  threadScopeProviderProblem,
  threadScopeToken,
  type ThreadScopeAccess,
  type ThreadScopeCaller,
  type ThreadScopeParticipant,
} from '../lib/thread-scopes'

const logger = createLogger('communication').child({ component: 'thread-scopes' })

/** The trusted scope a provider answers in: the session's (or the command's) tenant and organization, never a payload's. */
export type ThreadScopeContext = { tenantId: string; organizationId: string; em: EntityManager }

/** What a module registers for its scope type (`registerThreadScope`). */
export type ThreadScopeProvider = {
  type: string
  /** The persons a thread of the scope reaches; the core adds the author. */
  participants(ctx: ThreadScopeContext, scopeId: string): Promise<ReadonlyArray<ThreadScopeParticipant>>
  /** Whether the caller may read and post in the scope's threads; replaces the `communication.*` features there. */
  access(ctx: ThreadScopeContext, caller: ThreadScopeCaller): Promise<ThreadScopeAccess>
  /** The section a new thread of the scope is filed under (vocabulary, section filter), or null. */
  sectionSnapshot(ctx: ThreadScopeContext, scopeId: string): Promise<string | null>
  /**
   * Optional (#1949): the link of the scope's thread in in-app and e-mail notices, for a participant who reads it on
   * the module's own page without `communication.view`. A same-origin path only (one leading `/`, never `//` or a
   * scheme); absent, null, throwing or anything else keeps the core's `/club/messages/{threadId}`.
   */
  threadHref?(threadId: string, scopeId: string): string | null
}

/** Registers a thread scope provider in a module's `di.ts`; throws on an invalid one so the mistake shows at boot. */
export function registerThreadScope(container: AwilixContainer, provider: ThreadScopeProvider): void {
  const problem = threadScopeProviderProblem(provider)
  if (problem) throw new Error(`[internal] thread scope ${provider.type}: ${problem}`)
  container.register({ [threadScopeToken(provider.type)]: asValue(provider) })
}

/** The provider of a module scope type, or null (a built-in type, nothing registered, an invalid registration). */
export function resolveThreadScope(container: AwilixContainer, type: string): ThreadScopeProvider | null {
  if (isBuiltInThreadScope(type)) return null
  const token = threadScopeToken(type)
  if (!container.hasRegistration(token)) return null
  const registered: unknown = container.resolve(token)
  if (threadScopeProviderProblem(registered)) return null
  const provider = registered as ThreadScopeProvider
  return provider.type === type ? provider : null
}

/** The caller's access to a module scope (fail closed). */
export async function threadScopeAccess(
  provider: ThreadScopeProvider,
  ctx: ThreadScopeContext,
  caller: ThreadScopeCaller,
): Promise<ThreadScopeAccess> {
  return normalizeThreadScopeAccess(await provider.access(ctx, caller))
}

/**
 * The persons among `persons` whom the provider lets read the scope's threads now (#1997), asked one by one with their
 * user (null without an account). A provider that throws for a person, or answers anything but a literal `true`, has
 * not let them read: they are left out (fail closed), and the others are still asked.
 */
export async function threadScopeReaders(
  provider: ThreadScopeProvider,
  ctx: ThreadScopeContext,
  scopeId: string,
  persons: ReadonlyArray<{ personId: string; userId: string | null }>,
): Promise<Set<string>> {
  const readers = new Set<string>()
  for (const { personId, userId } of persons) {
    const access = await threadScopeAccess(provider, ctx, { scopeId, userId, personId }).catch(() => null)
    if (access?.read) readers.add(personId)
  }
  return readers
}

/** The participants of a module scope, checked (`normalizeThreadScopeParticipants`). */
export async function threadScopeParticipants(
  provider: ThreadScopeProvider,
  ctx: ThreadScopeContext,
  scopeId: string,
): Promise<ThreadScopeParticipant[]> {
  return normalizeThreadScopeParticipants(await provider.participants(ctx, scopeId))
}

/**
 * The notice link of a module scope's thread (#1949), or null for the core's own link. A link the provider gives but
 * the core drops (not a same-origin path, or the provider threw) is logged with the scope type and the reason only.
 */
export function threadScopeHref(provider: ThreadScopeProvider, threadId: string, scopeId: string): string | null {
  const { href, problem } = providerThreadHref(provider, threadId, scopeId)
  if (problem) {
    logger.warn('Thread scope link dropped; the core link is used', {
      scopeType: provider.type,
      problem,
      code: 'communication.thread_scope.href_dropped',
    })
  }
  return href
}

/** The section a new thread of a module scope is filed under, or null. */
export async function threadScopeSection(
  provider: ThreadScopeProvider,
  ctx: ThreadScopeContext,
  scopeId: string,
): Promise<string | null> {
  return normalizeSectionSnapshot(await provider.sectionSnapshot(ctx, scopeId))
}
