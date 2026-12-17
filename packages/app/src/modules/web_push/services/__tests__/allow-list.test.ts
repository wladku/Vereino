// The registration seam of the push allow-list (#1700, D-067 PC-3) on a real Awilix container: a module registers an
// entry from its `di.ts`; the outbox resolves built-in entries first and never a registered entry that is invalid.
import { asValue, createContainer } from 'awilix'
import { describe, expect, it } from '@jest/globals'
import { PUSH_ALLOW_LIST, pushAllowListToken, type RegisteredAllowListEntry } from '../../lib/categories'
import { registerPushAllowListEntry, resolveAllowListEntry } from '../allow-list'

const ENTRY: RegisteredAllowListEntry = {
  type: 'some_module.session_soon',
  category: 'reminders',
  template: { key: 'some_module.push.sessionSoon', title: 'Session soon', body: '{activity} · {date}' },
  params: ['activity', 'date'],
  sessionChange: false,
  topic: 'session',
}

describe('push allow-list registration (#1700)', () => {
  it('resolves a registered entry with its own template copy', () => {
    const container = createContainer()
    registerPushAllowListEntry(container, ENTRY)
    expect(resolveAllowListEntry(container, ENTRY.type)).toEqual({
      category: 'reminders',
      template: 'some_module.push.sessionSoon',
      params: ['activity', 'date'],
      sessionChange: false,
      topic: 'session',
      copy: ENTRY.template,
    })
  })

  it('resolves the built-in entries and nothing for an unlisted type', () => {
    const container = createContainer()
    expect(resolveAllowListEntry(container, 'activities.occurrence_cancelled')).toBe(
      PUSH_ALLOW_LIST['activities.occurrence_cancelled'],
    )
    expect(resolveAllowListEntry(container, 'some_module.unknown')).toBeNull()
  })

  it('refuses an invalid entry at registration and ignores one registered by hand', () => {
    const container = createContainer()
    expect(() => {
      registerPushAllowListEntry(container, { ...ENTRY, category: 'venues' as never })
    }).toThrow('push allow-list entry some_module.session_soon: category')
    expect(() => {
      registerPushAllowListEntry(container, { ...ENTRY, type: 'activities.occurrence_cancelled' })
    }).toThrow('type_built_in')
    container.register({
      [pushAllowListToken('some_module.bad')]: asValue({ ...ENTRY, type: 'some_module.bad', params: ['reason'] }),
      // Registered under another type's token: never used.
      [pushAllowListToken('some_module.other')]: asValue(ENTRY),
    })
    expect(resolveAllowListEntry(container, 'some_module.bad')).toBeNull()
    expect(resolveAllowListEntry(container, 'some_module.other')).toBeNull()
  })
})
