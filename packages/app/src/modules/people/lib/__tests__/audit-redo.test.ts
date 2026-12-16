import { describe, expect, it } from '@jest/globals'
import {
  personCreateRedoProjection,
  personUpdateRedoInput,
  personUpdateRedoProjection,
  selfUpdateRedoInput,
  selfUpdateRedoProjection,
} from '../audit-redo'

const PERSON_ID = '00000000-0000-4000-8000-000000000001'

describe('redo projections (#1664)', () => {
  it('stores ids only, never a field of the input', () => {
    expect(personUpdateRedoProjection(PERSON_ID)).toEqual({ id: PERSON_ID })
    expect(selfUpdateRedoProjection()).toEqual({})
    expect(personCreateRedoProjection()).toEqual({})
  })
})

describe('personUpdateRedoInput (#1664)', () => {
  const snapshot = {
    id: PERSON_ID,
    tenantId: 't',
    organizationId: 'o',
    firstName: 'Ada',
    lastName: 'Nowak',
    preferredLocale: 'pl',
    birthDate: '2010-05-04',
    email: 'ada@example.com',
    phone: '+48 600 000 000',
    userId: null,
    hasPesel: true,
    hasNotes: false,
  }

  it('rebuilds the fields the undo restores, nothing else', () => {
    expect(personUpdateRedoInput(snapshot)).toEqual({
      id: PERSON_ID,
      firstName: 'Ada',
      lastName: 'Nowak',
      preferredLocale: 'pl',
      birthDate: '2010-05-04',
      email: 'ada@example.com',
      phone: '+48 600 000 000',
    })
  })

  it('leaves the phone out of a snapshot written before #26', () => {
    const old: Partial<typeof snapshot> = { ...snapshot }
    delete old.phone
    expect(personUpdateRedoInput(old as typeof snapshot)).not.toHaveProperty('phone')
  })

  it('answers null without a snapshot', () => {
    expect(personUpdateRedoInput(null)).toBeNull()
    expect(personUpdateRedoInput(undefined)).toBeNull()
  })
})

describe('selfUpdateRedoInput (#1664)', () => {
  const snapshot = {
    id: PERSON_ID,
    preferredLocale: null,
    email: 'ada@example.com',
    phone: null,
    shareContactWithCoachesAt: '2026-12-01T10:00:00.000Z',
    sharePresenceWithGuardiansAt: null,
    publishNameConsentAt: '2026-12-01T10:00:00.000Z',
    joinLiftsAt: null,
  }

  it('rebuilds contact details and the consents as given or withdrawn', () => {
    expect(selfUpdateRedoInput(snapshot)).toEqual({
      preferredLocale: null,
      email: 'ada@example.com',
      phone: null,
      shareContactWithCoaches: true,
      sharePresenceWithGuardians: false,
      publishNameConsent: true,
      joinLifts: false,
    })
  })

  it('leaves a consent an old snapshot does not carry as it is', () => {
    const old: Partial<typeof snapshot> = { ...snapshot }
    delete old.publishNameConsentAt
    delete old.joinLiftsAt
    const input = selfUpdateRedoInput(old as typeof snapshot)
    expect(input).not.toHaveProperty('publishNameConsent')
    expect(input).not.toHaveProperty('joinLifts')
  })

  it('answers null without a snapshot', () => {
    expect(selfUpdateRedoInput(null)).toBeNull()
  })
})
