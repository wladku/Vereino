import { describe, expect, it } from '@jest/globals'
import {
  importBirthDates,
  planBulkDecision,
  possibleMatchRowNos,
  type ImportMatchPerson,
} from '../import-bulk-decisions'
import type { ImportPersonValues, NormalizedImportRow } from '../import-rules'

function values(overrides: Partial<ImportPersonValues>): ImportPersonValues {
  return {
    firstName: null,
    lastName: null,
    birthDate: null,
    pesel: null,
    externalId: null,
    email: null,
    phone: null,
    ...overrides,
  }
}

function row(rowNo: number, persons: NormalizedImportRow['persons']): NormalizedImportRow {
  return { rowNo, persons, group: null, error: null }
}

const ZOFIA = values({ firstName: 'Zofia', lastName: 'Kowalska', birthDate: '2015-06-12' })

describe('importBirthDates (#1796)', () => {
  it('lists the birth dates of every slot once, sorted', () => {
    const rows = [
      row(2, { participant: ZOFIA, guardian1: values({ firstName: 'Anna', birthDate: '1985-01-02' }) }),
      row(3, { participant: values({ firstName: 'Ola', birthDate: '2015-06-12' }) }),
      row(4, { participant: values({ firstName: 'Jan' }) }),
    ]
    expect(importBirthDates(rows)).toEqual(['1985-01-02', '2015-06-12'])
  })

  it('is empty without rows', () => {
    expect(importBirthDates([])).toEqual([])
  })
})

describe('possibleMatchRowNos (#1796)', () => {
  const persons: ImportMatchPerson[] = [
    { firstName: 'zofia', lastName: ' KOWALSKA ', birthDate: '2015-06-12' },
    { firstName: 'Anna', lastName: 'Nowak', birthDate: '1985-01-02' },
    { firstName: 'Bez', lastName: 'Daty', birthDate: null },
    { firstName: 'Bez', lastName: null, birthDate: '2016-01-01' },
  ]

  it('finds a participant or a guardian with the same normalised names and birth date', () => {
    const rows = [
      row(2, { participant: ZOFIA }),
      row(3, {
        participant: values({ firstName: 'Ola', lastName: 'Nowak', birthDate: '2016-03-03' }),
        guardian1: values({ firstName: 'Ánna', lastName: 'nowak', birthDate: '1985-01-02' }),
      }),
    ]
    expect([...possibleMatchRowNos(rows, persons)]).toEqual([2, 3])
  })

  it('ignores a different birth date, a different first name and a person without a birth date or last name', () => {
    const rows = [
      row(2, { participant: values({ firstName: 'Zofia', lastName: 'Kowalska', birthDate: '2015-06-13' }) }),
      row(3, { participant: values({ firstName: 'Zuzanna', lastName: 'Kowalska', birthDate: '2015-06-12' }) }),
      row(4, { participant: values({ firstName: 'Bez', lastName: 'Daty' }) }),
      row(5, { participant: values({ firstName: 'Bez', birthDate: '2016-01-01' }) }),
    ]
    expect(possibleMatchRowNos(rows, persons).size).toBe(0)
  })
})

describe('planBulkDecision (#1796)', () => {
  const rows = [
    { id: 'c', rowNo: 4, possibleMatch: false },
    { id: 'a', rowNo: 2, possibleMatch: false },
    { id: 'b', rowNo: 3, possibleMatch: true },
  ]

  it('creates every row without a possible match and leaves the others, in row order', () => {
    expect(planBulkDecision(rows, 'create')).toEqual({ decide: ['a', 'c'], left: [3] })
  })

  it('skips every waiting row', () => {
    expect(planBulkDecision(rows, 'skip')).toEqual({ decide: ['a', 'b', 'c'], left: [] })
  })
})
