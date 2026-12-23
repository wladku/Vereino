import { describe, expect, it } from '@jest/globals'
import {
  contractCreateRedoInput,
  contractCreateRedoProjection,
  contractUpdateRedoInput,
  contractUpdateRedoProjection,
  type ContractRedoSnapshot,
} from '../contract-redo'

const SNAPSHOT: ContractRedoSnapshot = {
  id: '11111111-1111-4111-8111-111111111111',
  partyType: 'institution',
  partyId: '22222222-2222-4222-8222-222222222222',
  kind: 'facility_management',
  validFrom: '2026-09-01',
  validTo: null,
  terms: { paymentDeadlineDays: 5 },
  notes: 'Keys at the caretaker',
}

describe('contract redo inputs (#1879)', () => {
  it('stores no input field: nothing for a create, the id only for an update', () => {
    expect(contractCreateRedoProjection()).toEqual({})
    expect(contractUpdateRedoProjection(SNAPSHOT.id)).toEqual({ id: SNAPSHOT.id })
  })

  it('rebuilds the create input from the snapshot, notes included', () => {
    expect(contractCreateRedoInput(SNAPSHOT)).toEqual({
      partyType: 'institution',
      partyId: SNAPSHOT.partyId,
      kind: 'facility_management',
      validFrom: '2026-09-01',
      validTo: null,
      terms: { paymentDeadlineDays: 5 },
      notes: 'Keys at the caretaker',
    })
  })

  it('rebuilds the update input from the snapshot, cleared notes included', () => {
    expect(contractUpdateRedoInput({ ...SNAPSHOT, notes: null })).toEqual({
      id: SNAPSHOT.id,
      validFrom: '2026-09-01',
      validTo: null,
      terms: { paymentDeadlineDays: 5 },
      notes: null,
    })
  })

  it('leaves the notes out of a snapshot written before notes existed', () => {
    const old: ContractRedoSnapshot = { ...SNAPSHOT }
    delete old.notes
    expect(contractCreateRedoInput(old)).not.toHaveProperty('notes')
    expect(contractUpdateRedoInput(old)).not.toHaveProperty('notes')
  })

  it('answers null without a snapshot', () => {
    expect(contractCreateRedoInput(null)).toBeNull()
    expect(contractCreateRedoInput(undefined)).toBeNull()
    expect(contractUpdateRedoInput(null)).toBeNull()
    expect(contractUpdateRedoInput({ ...SNAPSHOT, id: '' })).toBeNull()
  })
})
