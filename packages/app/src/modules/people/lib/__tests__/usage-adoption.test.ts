// The guardian adoption counts of the usage statistics (#1951): each guardian once, by the account's state and day.
import { describe, expect, it } from '@jest/globals'
import { guardianAccountCounts } from '../usage-adoption'

describe('guardianAccountCounts (#1951)', () => {
  const personUsers = new Map([
    ['p-active', 'u-active'],
    ['p-new', 'u-new'],
    ['p-invited', 'u-invited'],
  ])

  it('counts each guardian once by the state and creation day of the account', () => {
    expect(
      guardianAccountCounts({
        guardianPersonIds: ['p-active', 'p-active', 'p-new', 'p-invited', 'p-no-account'],
        personUsers,
        activeUserIds: new Set(['u-active', 'u-new']),
        createdUserIds: new Set(['u-new', 'u-invited']),
      }),
    ).toEqual({ total: 2, added: 2 })
  })

  it('answers zero without guardians', () => {
    expect(
      guardianAccountCounts({
        guardianPersonIds: [],
        personUsers,
        activeUserIds: new Set(['u-active']),
        createdUserIds: new Set(),
      }),
    ).toEqual({ total: 0, added: 0 })
  })
})
