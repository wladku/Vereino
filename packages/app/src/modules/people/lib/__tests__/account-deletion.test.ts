import { describe, expect, it } from '@jest/globals'
import {
  ACCOUNT_DELETE_PHRASES,
  accountDeleteBlockers,
  accountDeletionView,
  erasureRequested,
  isAccountDeletePhrase,
} from '../account-deletion'

describe('isAccountDeletePhrase (#1192)', () => {
  it('accepts the Polish and the English phrase, ignoring surrounding spaces', () => {
    expect(ACCOUNT_DELETE_PHRASES).toEqual(['USUŃ', 'DELETE'])
    expect(isAccountDeletePhrase('USUŃ')).toBe(true)
    expect(isAccountDeletePhrase('  DELETE ')).toBe(true)
  })

  it('refuses another text, another letter case and a value that is not a string', () => {
    expect(isAccountDeletePhrase('usuń')).toBe(false)
    expect(isAccountDeletePhrase('USUN')).toBe(false)
    expect(isAccountDeletePhrase('')).toBe(false)
    expect(isAccountDeletePhrase(undefined)).toBe(false)
    expect(isAccountDeletePhrase(1)).toBe(false)
  })
})

describe('accountDeleteBlockers (#1192)', () => {
  it('lists the last administrator before the cash held', () => {
    expect(accountDeleteBlockers({ lastClubAdmin: true, cashHeld: true })).toEqual(['last_club_admin', 'cash_held'])
    expect(accountDeleteBlockers({ lastClubAdmin: false, cashHeld: true })).toEqual(['cash_held'])
    expect(accountDeleteBlockers({ lastClubAdmin: true, cashHeld: false })).toEqual(['last_club_admin'])
    expect(accountDeleteBlockers({ lastClubAdmin: false, cashHeld: false })).toEqual([])
  })
})

describe('accountDeletionView (#1192)', () => {
  it('lets an adult without blockers delete and offers the erasure request', () => {
    expect(accountDeletionView({ blockers: [], adult: true, socialLinkCount: 2 })).toEqual({
      canDelete: true,
      blockers: [],
      isMinor: false,
      canRequestErasure: true,
      hasSocialLinks: true,
    })
  })

  it('lets a minor delete without the erasure request and refuses with a blocker', () => {
    expect(accountDeletionView({ blockers: [], adult: false, socialLinkCount: 0 })).toEqual({
      canDelete: true,
      blockers: [],
      isMinor: true,
      canRequestErasure: false,
      hasSocialLinks: false,
    })
    expect(accountDeletionView({ blockers: ['cash_held'], adult: true, socialLinkCount: 0 }).canDelete).toBe(false)
  })
})

describe('erasureRequested (#1192)', () => {
  it('files the erasure request only when an adult ticked it', () => {
    expect(erasureRequested(true, true)).toBe(true)
    expect(erasureRequested(true, false)).toBe(false)
    expect(erasureRequested(false, true)).toBe(false)
  })
})
