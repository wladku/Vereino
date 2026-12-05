import { describe, expect, it } from '@jest/globals'
import {
  BACKEND_ENTRIES_HREF,
  clubEntriesHref,
  clubEntryHref,
  entryConfirmPath,
  entryStatusPath,
  publicEntriesApi,
  publicEventApi,
  publicEventPath,
  signupPath,
} from '../paths'

describe('open_events paths (P-OE2…P-OE4, M-OE3)', () => {
  it('builds the public paths with encoded segments', () => {
    expect(publicEventPath('ks-wola', 'turniej 1')).toBe('/p/ks-wola/events/turniej%201')
    expect(signupPath('ks', 'ev')).toBe('/p/ks/events/ev/signup')
    expect(entryConfirmPath('ks', 'a/b')).toBe('/p/ks/entries/confirm/a%2Fb')
    expect(entryStatusPath('ks', 'tok')).toBe('/p/ks/entries/status/tok')
    expect(publicEventApi('ks', 'ev')).toBe('/api/open_events/public/ks/events/ev')
    expect(publicEntriesApi('ks')).toBe('/api/open_events/public/ks/entries')
  })

  it('builds the member paths', () => {
    expect(clubEntriesHref('e1')).toBe('/club/open-events/e1/entries')
    expect(clubEntriesHref('e1', 'waiting')).toBe('/club/open-events/e1/entries?tab=waiting')
    expect(clubEntryHref('x')).toBe('/club/open-events/entries/x')
    expect(BACKEND_ENTRIES_HREF).toBe('/backend/open_events/entries')
  })
})
