import { describe, expect, it } from '@jest/globals'
import { checkedClubListCaller, toClubListEntries } from '../club-list'

// The pure parts of the club list (#1537): who may ask, and the settings rows as entries.

describe('checkedClubListCaller', () => {
  it('accepts a shell caller', () => {
    expect(checkedClubListCaller({ kind: 'shell' })).toEqual({ kind: 'shell' })
  })

  it('accepts a tenant caller with its trimmed tenant id', () => {
    expect(checkedClubListCaller({ kind: 'tenant', tenantId: ' t-1 ' })).toEqual({ kind: 'tenant', tenantId: 't-1' })
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'shell'],
    ['no kind', {}],
    ['an unknown kind', { kind: 'system' }],
    ['a tenant without an id', { kind: 'tenant' }],
    ['a tenant with an empty id', { kind: 'tenant', tenantId: '  ' }],
    ['a tenant with a non-string id', { kind: 'tenant', tenantId: 42 }],
  ])('refuses %s (fails closed)', (_label, caller) => {
    expect(checkedClubListCaller(caller)).toBeNull()
  })
})

describe('toClubListEntries', () => {
  it('maps rows to ids and slugs, keeping the order and a missing slug', () => {
    expect(
      toClubListEntries([
        { id: 's-1', tenant_id: 't-1', organization_id: 'o-1', public_slug: 'lions' },
        { id: 's-2', tenant_id: 't-2', organization_id: 'o-2', public_slug: null },
      ]),
    ).toEqual([
      { tenantId: 't-1', organizationId: 'o-1', slug: 'lions', settingsId: 's-1' },
      { tenantId: 't-2', organizationId: 'o-2', slug: null, settingsId: 's-2' },
    ])
  })

  it('returns no entries for no rows', () => {
    expect(toClubListEntries([])).toEqual([])
  })
})
