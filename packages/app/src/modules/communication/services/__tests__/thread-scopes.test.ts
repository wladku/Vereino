// The thread scope seam (#1860, D-067 PC-8) on a real Awilix container: a module registers a provider from its
// `di.ts`; the core resolves only a valid provider of a module type and applies its answers fail closed.
import { asValue, createContainer } from 'awilix'
import { describe, expect, it } from '@jest/globals'
import type { EntityManager } from '@mikro-orm/postgresql'
import { threadScopeToken } from '../../lib/thread-scopes'
import {
  type ThreadScopeProvider,
  registerThreadScope,
  resolveThreadScope,
  threadScopeAccess,
  threadScopeHref,
  threadScopeParticipants,
  threadScopeReaders,
  threadScopeSection,
} from '../thread-scopes'

const PERSON = '00000000-0000-4000-8000-00000000000a'
const SECTION = '00000000-0000-4000-8000-0000000000aa'
const CTX = { tenantId: 't', organizationId: 'o', em: {} as unknown as EntityManager }

function provider(overrides: Partial<ThreadScopeProvider> = {}): ThreadScopeProvider {
  return {
    type: 'some_scope',
    participants: () => Promise.resolve([{ personId: PERSON, reasons: ['participant'] }]),
    access: () => Promise.resolve({ read: true, post: false }),
    sectionSnapshot: () => Promise.resolve(SECTION),
    ...overrides,
  }
}

describe('thread scope registration (#1860)', () => {
  it('resolves a registered provider by its type', () => {
    const container = createContainer()
    const registered = provider()
    registerThreadScope(container, registered)
    expect(resolveThreadScope(container, 'some_scope')).toBe(registered)
  })

  it('resolves nothing for a built-in type or an unregistered one', () => {
    const container = createContainer()
    container.register({ [threadScopeToken('group')]: asValue(provider({ type: 'group' })) })
    expect(resolveThreadScope(container, 'group')).toBeNull()
    expect(resolveThreadScope(container, 'other_scope')).toBeNull()
  })

  it('refuses an invalid provider at registration and ignores one registered by hand', () => {
    const container = createContainer()
    expect(() => {
      registerThreadScope(container, provider({ type: 'club' }))
    }).toThrow('[internal] thread scope club: type must match')
    expect(() => {
      registerThreadScope(container, { ...provider(), access: undefined } as unknown as ThreadScopeProvider)
    }).toThrow('access must be a function')
    container.register({ [threadScopeToken('some_scope')]: asValue({ type: 'some_scope' }) })
    expect(resolveThreadScope(container, 'some_scope')).toBeNull()
  })

  it('ignores a provider registered under another type', () => {
    const container = createContainer()
    container.register({ [threadScopeToken('some_scope')]: asValue(provider({ type: 'other_scope' })) })
    expect(resolveThreadScope(container, 'some_scope')).toBeNull()
  })

  it('applies the provider answers fail closed', async () => {
    const caller = { scopeId: SECTION, userId: 'u', personId: PERSON }
    expect(await threadScopeAccess(provider(), CTX, caller)).toEqual({ read: true, post: false })
    const loose = provider({
      access: () => Promise.resolve({ read: 'yes', post: true } as never),
      participants: () => Promise.resolve([{ personId: 'nobody', reasons: ['participant'] as const }]),
      sectionSnapshot: () => Promise.resolve('not-a-section'),
    })
    expect(await threadScopeAccess(loose, CTX, caller)).toEqual({ read: false, post: false })
    expect(await threadScopeParticipants(loose, CTX, SECTION)).toEqual([])
    expect(await threadScopeSection(loose, CTX, SECTION)).toBeNull()
    expect(await threadScopeParticipants(provider(), CTX, SECTION)).toEqual([
      { personId: PERSON, reasons: ['participant'] },
    ])
    expect(await threadScopeSection(provider(), CTX, SECTION)).toBe(SECTION)
  })
})

describe('threadScopeHref (#1949)', () => {
  it('gives the provider link of a thread, or null for the core link', () => {
    expect(
      threadScopeHref(provider({ threadHref: (id, scopeId) => `/club/x/${scopeId}/${id}` }), PERSON, SECTION),
    ).toBe(`/club/x/${SECTION}/${PERSON}`)
    expect(threadScopeHref(provider(), PERSON, SECTION)).toBeNull()
    expect(threadScopeHref(provider({ threadHref: () => null }), PERSON, SECTION)).toBeNull()
  })

  it('drops an invalid or throwing link', () => {
    expect(threadScopeHref(provider({ threadHref: () => 'https://evil.example' }), PERSON, SECTION)).toBeNull()
    const threw = provider({
      threadHref: () => {
        throw new Error('boom')
      },
    })
    expect(threadScopeHref(threw, PERSON, SECTION)).toBeNull()
  })
})

describe('threadScopeReaders (#1997)', () => {
  const OTHER = '00000000-0000-4000-8000-00000000000b'
  const THIRD = '00000000-0000-4000-8000-00000000000c'

  it('asks the access of each person and keeps only a literal read, failing closed on a throw', async () => {
    const asked: Array<{ scopeId: string; userId: string | null; personId: string | null }> = []
    const answers: Record<string, unknown> = {
      [PERSON]: { read: true, post: false },
      [OTHER]: { read: 'yes' },
    }
    const reader = provider({
      access: (_ctx, caller) => {
        asked.push(caller)
        if (caller.personId === THIRD) return Promise.reject(new Error('provider down'))
        return Promise.resolve(answers[caller.personId ?? ''] as never)
      },
    })
    const readers = await threadScopeReaders(reader, CTX, SECTION, [
      { personId: THIRD, userId: null },
      { personId: PERSON, userId: 'u' },
      { personId: OTHER, userId: 'v' },
    ])
    expect([...readers]).toEqual([PERSON])
    expect(asked).toEqual([
      { scopeId: SECTION, userId: null, personId: THIRD },
      { scopeId: SECTION, userId: 'u', personId: PERSON },
      { scopeId: SECTION, userId: 'v', personId: OTHER },
    ])
  })

  it('fails closed on a provider that throws synchronously', async () => {
    const broken = provider({
      access: () => {
        throw new Error('boom')
      },
    })
    expect([...(await threadScopeReaders(broken, CTX, SECTION, [{ personId: PERSON, userId: 'u' }]))]).toEqual([])
    expect([...(await threadScopeReaders(broken, CTX, SECTION, []))]).toEqual([])
  })
})
