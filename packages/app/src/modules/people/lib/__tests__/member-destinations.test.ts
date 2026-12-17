import { describe, expect, it } from '@jest/globals'
import {
  declaredFeatures,
  memberDestinationIds,
  memberDestinationProblem,
  memberDestinationToken,
  visibleMemberDestinations,
} from '../member-destinations'

function declaration(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'some_module.rooms',
    href: '/club/rooms',
    labelKey: 'some_module.nav.rooms',
    features: ['some_module.view'],
    ...overrides,
  }
}

describe('member destinations (#1700, D-067 PC-4)', () => {
  it('names the DI token and finds the declared ids among registrations', () => {
    expect(memberDestinationToken('some_module.rooms')).toBe('people.memberDestination.some_module.rooms')
    expect(memberDestinationIds(['em', 'people.memberDestination.a.b', 'people.directory'])).toEqual(['a.b'])
  })

  it('accepts a well-formed declaration and refuses a malformed one', () => {
    expect(memberDestinationProblem(declaration())).toBeNull()
    expect(memberDestinationProblem(declaration({ order: 5, features: ['m.*'], href: '/club/a/b-c' }))).toBeNull()
    expect(memberDestinationProblem(null)).toBe('declaration')
    expect(memberDestinationProblem([])).toBe('declaration')
    expect(memberDestinationProblem(declaration({ id: 'nodot' }))).toBe('id')
    expect(memberDestinationProblem(declaration({ id: 3 }))).toBe('id')
    for (const href of ['/backend/x', '/club', '//evil.example/club', '/club/x?y=1', 'https://x.example/club/a', 7]) {
      expect(memberDestinationProblem(declaration({ href }))).toBe('href')
    }
    expect(memberDestinationProblem(declaration({ labelKey: 'Label' }))).toBe('label_key')
    expect(memberDestinationProblem(declaration({ labelKey: null }))).toBe('label_key')
    expect(memberDestinationProblem(declaration({ features: [] }))).toBe('features')
    expect(memberDestinationProblem(declaration({ features: 'm.view' }))).toBe('features')
    expect(memberDestinationProblem(declaration({ features: ['M view'] }))).toBe('features')
    expect(memberDestinationProblem(declaration({ features: [1] }))).toBe('features')
    expect(memberDestinationProblem(declaration({ order: '1' }))).toBe('order')
    expect(memberDestinationProblem(declaration({ order: Number.NaN }))).toBe('order')
  })

  it('lists the valid declarations the caller holds a feature of, by order then id', () => {
    const declarations = [
      { id: 'b.second', value: declaration({ id: 'b.second', href: '/club/b', features: ['b.view', 'b.manage'] }) },
      { id: 'a.first', value: declaration({ id: 'a.first', href: '/club/a', features: ['a.view'], order: 10 }) },
      { id: 'a.later', value: declaration({ id: 'a.later', href: '/club/c', features: ['b.view'] }) },
      { id: 'c.hidden', value: declaration({ id: 'c.hidden', features: ['c.view'] }) },
      { id: 'd.bad', value: declaration({ id: 'd.bad', href: '/backend' }) },
      // Registered under another id: never listed.
      { id: 'e.other', value: declaration({ id: 'a.first', features: ['a.view'] }) },
    ]
    expect(visibleMemberDestinations(declarations, new Set(['a.view', 'b.manage', 'b.view']))).toEqual([
      { id: 'a.first', href: '/club/a', labelKey: 'some_module.nav.rooms' },
      { id: 'a.later', href: '/club/c', labelKey: 'some_module.nav.rooms' },
      { id: 'b.second', href: '/club/b', labelKey: 'some_module.nav.rooms' },
    ])
    expect(visibleMemberDestinations(declarations, new Set())).toEqual([])
    expect(declaredFeatures(declarations)).toEqual(['b.view', 'b.manage', 'a.view', 'c.view'])
  })
})
