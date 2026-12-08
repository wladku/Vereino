import { describe, expect, it } from '@jest/globals'
import { missingSheetFields, refusalText } from '../sheet-fields'

const all = { place: true, time: true, returnTime: true }

describe('missingSheetFields', () => {
  it('names every empty or blank required field in form order', () => {
    expect(missingSheetFields({ place: '  ', time: '', returnTime: '' }, all)).toEqual(['place', 'time', 'returnTime'])
  })

  it('passes filled fields and ignores fields the sheet does not show', () => {
    expect(missingSheetFields({ place: 'Gate', time: '17:30', returnTime: '' }, { ...all, returnTime: false })).toEqual(
      [],
    )
    expect(
      missingSheetFields({ place: 'Gate', time: '', returnTime: '' }, { place: true, time: false, returnTime: false }),
    ).toEqual([])
  })

  it('names only the missing time of an offer', () => {
    expect(missingSheetFields({ place: 'Gate', time: '', returnTime: '19:00' }, all)).toEqual(['time'])
  })
})

describe('refusalText', () => {
  it('keeps the translated message of a coded refusal', () => {
    expect(refusalText({ status: 409, code: 'lifts_seats_full', message: 'Brak miejsc.' })).toEqual({
      message: 'Brak miejsc.',
    })
  })

  it('replaces an uncoded 400 with the catalog text for an invalid form', () => {
    expect(refusalText({ status: 400, code: null, message: 'Validation failed' })).toEqual({
      key: 'lifts.sheet.invalid',
    })
  })

  it('falls back to the generic write error for other uncoded or message-less refusals', () => {
    expect(refusalText({ status: 500, code: null, message: 'Internal error' })).toEqual({
      key: 'lifts.section.writeError',
    })
    expect(refusalText({ status: 409, code: 'lifts_seats_full', message: null })).toEqual({
      key: 'lifts.section.writeError',
    })
  })
})
