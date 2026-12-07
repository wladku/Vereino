import { describe, expect, it } from '@jest/globals'
import {
  changedAtOf,
  passwordFingerprint,
  sameLoginEmail,
  sourceStillOwn,
  sourceUnchangedSince,
  syncPending,
  syncSource,
} from '../password-sync'

const at = (iso: string) => new Date(iso)

describe('syncSource (the newest own change of an account)', () => {
  it('is null when nobody changed the password since linking', () => {
    expect(syncSource([])).toBeNull()
    expect(syncSource([{ id: 'a', passwordSyncedAt: null }])).toBeNull()
  })

  it('takes the row with the newest time and keeps the first of equal times', () => {
    const rows = [
      { id: 'a', passwordSyncedAt: at('2026-12-01T10:00:00Z') },
      { id: 'b', passwordSyncedAt: null },
      { id: 'c', passwordSyncedAt: at('2026-12-03T10:00:00Z') },
      { id: 'd', passwordSyncedAt: at('2026-12-03T10:00:00Z') },
      { id: 'e', passwordSyncedAt: at('2026-12-02T10:00:00Z') },
    ]
    expect(syncSource(rows)?.id).toBe('c')
  })
})

describe('syncPending (BR-GA8)', () => {
  const source = { id: 's', passwordSyncedAt: at('2026-12-03T10:00:00Z') }

  it('is false without a source, for the source itself, or when the target carries that change', () => {
    expect(syncPending({ id: 't', passwordSyncedAt: null }, null)).toBe(false)
    expect(syncPending({ id: 't', passwordSyncedAt: null }, { id: 's', passwordSyncedAt: null })).toBe(false)
    expect(syncPending(source, source)).toBe(false)
    expect(syncPending({ id: 't', passwordSyncedAt: at('2026-12-03T10:00:00Z') }, source)).toBe(false)
  })

  it('is true for a target with no or an older change', () => {
    expect(syncPending({ id: 't', passwordSyncedAt: null }, source)).toBe(true)
    expect(syncPending({ id: 't', passwordSyncedAt: at('2026-12-01T10:00:00Z') }, source)).toBe(true)
  })
})

describe('sourceUnchangedSince (DD-GA06: a later staff write is never copied)', () => {
  const changedAt = at('2026-12-03T10:00:00.500Z')

  it('accepts a user not written after the change', () => {
    expect(sourceUnchangedSince(null, changedAt)).toBe(true)
    expect(sourceUnchangedSince(undefined, changedAt)).toBe(true)
    expect(sourceUnchangedSince(at('2026-12-03T10:00:00.400Z'), changedAt)).toBe(true)
    expect(sourceUnchangedSince(changedAt, changedAt)).toBe(true)
  })

  it('refuses a user written later', () => {
    expect(sourceUnchangedSince(at('2026-12-03T10:00:00.501Z'), changedAt)).toBe(false)
  })
})

describe('changedAtOf', () => {
  it('reads an ISO time and refuses anything else', () => {
    expect(changedAtOf('2026-12-03T10:00:00.000Z')?.toISOString()).toBe('2026-12-03T10:00:00.000Z')
    expect(changedAtOf('')).toBeNull()
    expect(changedAtOf('not a time')).toBeNull()
    expect(changedAtOf(42)).toBeNull()
    expect(changedAtOf(undefined)).toBeNull()
  })
})

describe('passwordFingerprint and sourceStillOwn (DD-GA06)', () => {
  const own = '$2b$10$ownhashownhashownhashownhashownhashownhashownhashownha'
  const staff = '$2b$10$staffhashstaffhashstaffhashstaffhashstaffhashstaffhash'

  it('is a stable SHA-256 that never contains the hash', () => {
    expect(passwordFingerprint(own)).toMatch(/^[0-9a-f]{64}$/)
    expect(passwordFingerprint(own)).toBe(passwordFingerprint(own))
    expect(passwordFingerprint(own)).not.toBe(passwordFingerprint(staff))
    expect(passwordFingerprint(own)).not.toContain(own)
  })

  it('accepts only the hash of the own change', () => {
    expect(sourceStillOwn(own, passwordFingerprint(own))).toBe(true)
    expect(sourceStillOwn(staff, passwordFingerprint(own))).toBe(false)
    expect(sourceStillOwn(null, passwordFingerprint(own))).toBe(false)
    expect(sourceStillOwn(own, null)).toBe(false)
    expect(sourceStillOwn(undefined, undefined)).toBe(false)
  })
})

describe('sameLoginEmail (DD-GA06, #1222: a changed login e-mail ends the sync)', () => {
  it('is true only for two equal, present e-mail hashes', () => {
    expect(sameLoginEmail('hash-a', 'hash-a')).toBe(true)
    expect(sameLoginEmail('hash-a', 'hash-b')).toBe(false)
    expect(sameLoginEmail(null, 'hash-a')).toBe(false)
    expect(sameLoginEmail('hash-a', undefined)).toBe(false)
    expect(sameLoginEmail(null, null)).toBe(false)
  })
})
