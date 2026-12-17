import { describe, expect, it } from '@jest/globals'
import {
  FORBIDDEN_PUSH_PARAMS,
  pushAllowListToken,
  registeredAllowListEntry,
  registeredEntryProblem,
  type RegisteredAllowListEntry,
} from '../categories'
import { renderPushCopy, shortDate, type Translate } from '../push-copy'

function entry(overrides: Partial<Record<keyof RegisteredAllowListEntry, unknown>> = {}): Record<string, unknown> {
  return {
    type: 'some_module.session_soon',
    category: 'reminders',
    template: { key: 'some_module.push.sessionSoon', title: 'Session soon', body: '{activity} · {date} {time}' },
    params: ['activity', 'date', 'time'],
    sessionChange: false,
    topic: 'session',
    ...overrides,
  }
}

const identity: Translate = (_key, fallback, params) =>
  fallback.replace(/\{(\w+)\}/g, (whole: string, name: string) => params?.[name] ?? whole)

describe('registered allow-list entries (#1700, D-067 PC-3)', () => {
  it('accepts a well-formed entry and names its DI token', () => {
    expect(registeredEntryProblem(entry())).toBeNull()
    expect(registeredEntryProblem(entry({ params: [], template: { key: 'm.k', title: 'T', body: 'B' } }))).toBeNull()
    expect(pushAllowListToken('some_module.session_soon')).toBe('web_push.allowList.some_module.session_soon')
  })

  it('refuses a malformed entry, a built-in type and a category outside the closed list', () => {
    expect(registeredEntryProblem(null)).toBe('entry')
    expect(registeredEntryProblem([])).toBe('entry')
    expect(registeredEntryProblem(entry({ type: 'NoDot' }))).toBe('type')
    expect(registeredEntryProblem(entry({ type: 42 }))).toBe('type')
    expect(registeredEntryProblem(entry({ type: 'activities.occurrence_cancelled' }))).toBe('type_built_in')
    expect(registeredEntryProblem(entry({ category: 'venues' }))).toBe('category')
    expect(registeredEntryProblem(entry({ category: 1 }))).toBe('category')
    expect(registeredEntryProblem(entry({ sessionChange: 'yes' }))).toBe('session_change')
    expect(registeredEntryProblem(entry({ topic: 'thread' }))).toBe('topic')
    expect(registeredEntryProblem(entry({ topic: null }))).toBe('topic')
  })

  it('keeps the parameter list closed, short and free of free-text or person variables', () => {
    expect(registeredEntryProblem(entry({ params: 'activity' }))).toBe('params')
    expect(registeredEntryProblem(entry({ params: ['a', 'b', 'c', 'd', 'e', 'f'] }))).toBe('params')
    expect(registeredEntryProblem(entry({ params: ['date', 'date'] }))).toBe('params')
    expect(registeredEntryProblem(entry({ params: ['bad-name'] }))).toBe('params')
    expect(registeredEntryProblem(entry({ params: [7] }))).toBe('params')
    for (const forbidden of FORBIDDEN_PUSH_PARAMS) {
      expect(registeredEntryProblem(entry({ params: [forbidden] }))).toBe('param_forbidden')
    }
  })

  it('needs the template in the module’s own catalogue, with texts that read only its parameters', () => {
    expect(registeredEntryProblem(entry({ template: 'key' }))).toBe('template')
    const text = { title: 'T', body: 'B' }
    expect(registeredEntryProblem(entry({ template: { ...text, key: 'web_push.push.lift' } }))).toBe('template_key')
    expect(registeredEntryProblem(entry({ template: { ...text, key: 'nodot' } }))).toBe('template_key')
    expect(registeredEntryProblem(entry({ template: { ...text, key: 3 } }))).toBe('template_key')
    const key = 'm.push.k'
    expect(registeredEntryProblem(entry({ template: { key, title: ' ', body: 'B' } }))).toBe('template_text')
    expect(registeredEntryProblem(entry({ template: { key, title: 'T', body: 'x'.repeat(161) } }))).toBe(
      'template_text',
    )
    expect(registeredEntryProblem(entry({ template: { key, title: 'T' } }))).toBe('template_text')
    expect(registeredEntryProblem(entry({ template: { key, title: 'Hi {name}', body: 'B' } }))).toBe(
      'template_placeholder',
    )
    expect(registeredEntryProblem(entry({ params: [], template: { key, title: 'T', body: '{date}' } }))).toBe(
      'template_placeholder',
    )
  })

  it('renders its own catalogue key and fallbacks, and the generic text when a parameter is missing', () => {
    const allowed = registeredAllowListEntry(entry() as RegisteredAllowListEntry)
    expect(allowed).toMatchObject({ category: 'reminders', template: 'some_module.push.sessionSoon', topic: 'session' })
    const keys: string[] = []
    const t: Translate = (key, fallback, params) => {
      keys.push(key)
      return identity(key, fallback, params)
    }
    const copy = renderPushCopy(t, allowed, { activity: 'Żaki', date: '2026-12-17', time: '17:00', name: 'X' }, 'en')
    expect(copy.title).toBe('Session soon')
    expect(copy.body).toBe(`Żaki · ${shortDate('2026-12-17', 'en')} 17:00`)
    expect(keys).toEqual(['some_module.push.sessionSoon.title', 'some_module.push.sessionSoon.body'])
    expect(renderPushCopy(identity, allowed, { activity: 'Żaki' }, 'en')).toEqual({
      title: 'Vereino',
      body: 'You have a new notification in Vereino',
    })
  })
})
