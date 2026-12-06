import { describe, expect, it } from '@jest/globals'
import {
  SZSP_CODE_PATTERN,
  SZSP_DEFAULT_DICTIONARY,
  SZSP_DICTIONARY_VERSION,
  SZSP_KIND_DEFAULTS,
  effectiveSzspSelection,
  isAllowedSzspSelection,
  isKnownSzspSelection,
  nextSzspSelection,
  sortedSzspEntries,
  szspBillable,
  szspEntryError,
  szspIndex,
  szspKindDefault,
  szspProposedTopic,
  szspSubtypeChoices,
  szspTypeChoices,
  szspWarnings,
  type SzspEntry,
} from '../szsp-dictionary'

// TEST-SZ08 (SZSP copy view spec, phase-2 functions; #1021): the dictionary, the effective type, the proposed topic, the
// billable flag and the rejection warnings.
const index = szspIndex(SZSP_DEFAULT_DICTIONARY)
const none = { type: null, subtype: null }

function deactivated(...codes: string[]): SzspEntry[] {
  return SZSP_DEFAULT_DICTIONARY.map((item) => (codes.includes(item.code) ? { ...item, isActive: false } : item))
}

describe('the provisional default dictionary', () => {
  it('is versioned, uses valid unique codes and parents that are types', () => {
    expect(SZSP_DICTIONARY_VERSION).toMatch(/provisional/)
    const codes = SZSP_DEFAULT_DICTIONARY.map((item) => item.code)
    expect(new Set(codes).size).toBe(codes.length)
    for (const item of SZSP_DEFAULT_DICTIONARY) {
      expect(SZSP_CODE_PATTERN.test(item.code)).toBe(true)
      if (item.parentCode) expect(index.get(item.parentCode)?.parentCode).toBeNull()
    }
  })

  it('proposes an active type for every session kind', () => {
    for (const kind of Object.keys(SZSP_KIND_DEFAULTS)) expect(szspKindDefault(index, kind)?.type).toBeTruthy()
  })

  it('holds the event types of the SZSP calendar legend, in its order (#1016)', () => {
    const types = sortedSzspEntries(SZSP_DEFAULT_DICTIONARY).filter((item) => item.parentCode === null)
    expect(types.map((item) => item.label)).toEqual([
      'Trening',
      'Trening na pełnym obszarze (Junior C)',
      'Mecz',
      'Obóz sportowy',
      'Wydarzenie zagraniczne',
    ])
  })
})

describe('sortedSzspEntries', () => {
  it('lists each type followed by its subtypes, orphans last', () => {
    const orphan: SzspEntry = { ...SZSP_DEFAULT_DICTIONARY[1], code: 'sierota', parentCode: 'brak', position: 1 }
    const shuffled = [orphan, ...[...SZSP_DEFAULT_DICTIONARY].reverse()]
    const sorted = sortedSzspEntries(shuffled).map((item) => item.code)
    expect(sorted.slice(0, 5)).toEqual(['trening', 'trening_regularny', 'trening_mecz', 'trening_pelny_obszar', 'mecz'])
    expect(sorted.at(-1)).toBe('sierota')
  })

  it('orders equal positions by code', () => {
    const a: SzspEntry = { ...SZSP_DEFAULT_DICTIONARY[0], code: 'b', position: 5 }
    const b: SzspEntry = { ...SZSP_DEFAULT_DICTIONARY[0], code: 'a', position: 5 }
    expect(sortedSzspEntries([a, b]).map((item) => item.code)).toEqual(['a', 'b'])
  })
})

describe('szspKindDefault', () => {
  it('proposes a regular training for a training and a training in the form of a match for a sparring', () => {
    expect(szspKindDefault(index, 'training')).toEqual({ type: 'trening', subtype: 'trening_regularny' })
    expect(szspKindDefault(index, 'sparring')).toEqual({ type: 'trening', subtype: 'trening_mecz' })
    expect(szspKindDefault(index, 'match')).toEqual({ type: 'mecz', subtype: null })
  })

  it('files a tournament as a match and proposes nothing for the kind other (SZSP has no such types)', () => {
    expect(szspKindDefault(index, 'tournament')).toEqual({ type: 'mecz', subtype: null })
    expect(szspKindDefault(index, 'other')).toBeNull()
  })

  it('proposes nothing for an unknown kind or a deactivated type, and drops a deactivated subtype', () => {
    expect(szspKindDefault(index, 'yoga')).toBeNull()
    expect(szspKindDefault(szspIndex(deactivated('trening')), 'training')).toBeNull()
    expect(szspKindDefault(szspIndex(deactivated('trening_regularny')), 'training')).toEqual({
      type: 'trening',
      subtype: null,
    })
  })

  it('proposes nothing when the default code is a subtype in the club, and no foreign subtype', () => {
    const moved = SZSP_DEFAULT_DICTIONARY.map((item) =>
      item.code === 'mecz' ? { ...item, parentCode: 'trening' } : item,
    )
    expect(szspKindDefault(szspIndex(moved), 'match')).toBeNull()
    const foreign = SZSP_DEFAULT_DICTIONARY.map((item) =>
      item.code === 'trening_regularny' ? { ...item, parentCode: 'mecz' } : item,
    )
    expect(szspKindDefault(szspIndex(foreign), 'training')).toEqual({ type: 'trening', subtype: null })
  })
})

describe('effectiveSzspSelection', () => {
  it('takes the session, else the series, else the kind default, the pair together', () => {
    expect(
      effectiveSzspSelection(index, {
        session: { type: 'mecz', subtype: 'mecz_ligowy' },
        series: { type: 'trening', subtype: 'trening_regularny' },
        kind: 'training',
      }),
    ).toEqual({ type: 'mecz', subtype: 'mecz_ligowy', source: 'session', proposedTopic: null })
    expect(
      effectiveSzspSelection(index, {
        session: { type: null, subtype: 'mecz_ligowy' },
        series: { type: 'trening', subtype: null },
        kind: 'match',
      }),
    ).toEqual({ type: 'trening', subtype: null, source: 'series', proposedTopic: null })
    expect(effectiveSzspSelection(index, { session: none, series: none, kind: 'sparring' })).toEqual({
      type: 'trening',
      subtype: 'trening_mecz',
      source: 'default',
      proposedTopic: 'sparing',
    })
  })

  it('has no source without any type', () => {
    expect(effectiveSzspSelection(index, { session: none, series: none, kind: 'yoga' })).toEqual({
      type: null,
      subtype: null,
      source: null,
      proposedTopic: null,
    })
  })
})

describe('szspProposedTopic', () => {
  it('proposes the entry topic, replaced by the kind topic (J-SZ03)', () => {
    const formOfMatch = { type: 'trening', subtype: 'trening_mecz' }
    expect(szspProposedTopic(index, formOfMatch, 'training')).toBe('gra wewnętrzna')
    expect(szspProposedTopic(index, formOfMatch, 'match')).toBe('mecz kontrolny')
    expect(szspProposedTopic(index, formOfMatch, 'sparring')).toBe('sparing')
  })

  it('falls back to the type topic and proposes nothing without one', () => {
    const typed = szspIndex(
      SZSP_DEFAULT_DICTIONARY.map((item) => (item.code === 'oboz' ? { ...item, topic: 'Obóz' } : item)),
    )
    expect(szspProposedTopic(typed, { type: 'oboz', subtype: null }, 'camp')).toBe('Obóz')
    expect(szspProposedTopic(index, { type: 'trening', subtype: 'trening_regularny' }, 'match')).toBeNull()
    expect(szspProposedTopic(index, { type: 'brak', subtype: 'brak2' }, 'match')).toBeNull()
    expect(szspProposedTopic(index, none, 'match')).toBeNull()
  })
})

describe('szspBillable', () => {
  it('reads the subtype flag, else the type flag, null without a known type', () => {
    expect(szspBillable(index, { type: 'trening', subtype: 'trening_mecz' })).toBe(true)
    expect(szspBillable(index, { type: 'mecz', subtype: null })).toBe(false)
    expect(szspBillable(index, { type: 'trening', subtype: 'brak' })).toBe(true)
    expect(szspBillable(index, { type: 'brak', subtype: null })).toBeNull()
    expect(szspBillable(index, none)).toBeNull()
  })
})

describe('szspWarnings (REQ-SZ06)', () => {
  const startAt = new Date('2026-12-12T09:00:00Z')
  const at = (minutes: number) => new Date(startAt.getTime() + minutes * 60_000)

  it('warns about a match or tournament filed as a training', () => {
    expect(
      szspWarnings(index, { type: 'trening', subtype: 'trening_mecz', kind: 'match', startAt, endAt: at(90) }),
    ).toEqual(['match_as_training'])
    expect(szspWarnings(index, { type: 'trening', subtype: null, kind: 'tournament', startAt, endAt: at(90) })).toEqual(
      ['match_as_training'],
    )
    expect(szspWarnings(index, { type: 'mecz', subtype: null, kind: 'match', startAt, endAt: at(90) })).toEqual([])
    expect(
      szspWarnings(index, { type: 'trening', subtype: 'trening_mecz', kind: 'sparring', startAt, endAt: at(90) }),
    ).toEqual([])
    expect(szspWarnings(index, { ...none, kind: 'match', startAt, endAt: at(90) })).toEqual([])
  })

  it('warns about sessions longer than two hours, not at exactly two', () => {
    expect(szspWarnings(index, { ...none, kind: 'training', startAt, endAt: at(120) })).toEqual([])
    expect(szspWarnings(index, { ...none, kind: 'training', startAt, endAt: at(150) })).toEqual(['over_two_hours'])
  })

  it('warns about codes the dictionary does not hold', () => {
    const warn = (pair: { type: string | null; subtype: string | null }) =>
      szspWarnings(index, { ...pair, kind: 'match', startAt, endAt: at(60) })
    expect(warn({ type: 'brak', subtype: null })).toEqual(['unknown_type'])
    expect(warn({ type: 'trening_mecz', subtype: null })).toEqual(['unknown_type'])
    expect(warn({ type: 'mecz', subtype: 'trening_mecz' })).toEqual(['unknown_type'])
    expect(warn({ type: 'mecz', subtype: 'brak' })).toEqual(['unknown_type'])
  })
})

describe('isKnownSzspSelection', () => {
  it('accepts an empty pair and a subtype without a type only when nothing is set', () => {
    expect(isKnownSzspSelection(index, none)).toBe(true)
    expect(isKnownSzspSelection(index, { type: null, subtype: 'trening_mecz' })).toBe(false)
  })
})

describe('isAllowedSzspSelection', () => {
  const current = { type: 'trening', subtype: 'trening_regularny' }

  it('accepts clearing, a type, and a subtype of it', () => {
    expect(isAllowedSzspSelection(index, none, current)).toBe(true)
    expect(isAllowedSzspSelection(index, { type: 'mecz', subtype: null }, current)).toBe(true)
    expect(isAllowedSzspSelection(index, { type: 'mecz', subtype: 'mecz_ligowy' }, current)).toBe(true)
  })

  it('refuses a subtype without a type, unknown codes, a subtype as type, a foreign subtype', () => {
    expect(isAllowedSzspSelection(index, { type: null, subtype: 'mecz_ligowy' }, current)).toBe(false)
    expect(isAllowedSzspSelection(index, { type: 'brak', subtype: null }, current)).toBe(false)
    expect(isAllowedSzspSelection(index, { type: 'mecz_ligowy', subtype: null }, current)).toBe(false)
    expect(isAllowedSzspSelection(index, { type: 'mecz', subtype: 'trening_mecz' }, current)).toBe(false)
    expect(isAllowedSzspSelection(index, { type: 'mecz', subtype: 'brak' }, current)).toBe(false)
  })

  it('accepts a deactivated entry only where it is already stored', () => {
    const club = szspIndex(deactivated('trening', 'trening_regularny', 'mecz_ligowy'))
    expect(isAllowedSzspSelection(club, current, current)).toBe(true)
    expect(isAllowedSzspSelection(club, { type: 'trening', subtype: null }, none)).toBe(false)
    expect(isAllowedSzspSelection(club, { type: 'mecz', subtype: 'mecz_ligowy' }, current)).toBe(false)
  })
})

describe('pickers', () => {
  const club = deactivated('oboz', 'mecz_ligowy')

  it('offers active types and the current deactivated one', () => {
    expect(szspTypeChoices(club, null).map((item) => item.code)).not.toContain('oboz')
    expect(szspTypeChoices(club, 'oboz').map((item) => item.code)).toContain('oboz')
  })

  it('offers active subtypes of the type and the current deactivated one; none without a type', () => {
    expect(szspSubtypeChoices(club, 'mecz', null).map((item) => item.code)).toEqual(['mecz_mistrzowski'])
    expect(szspSubtypeChoices(club, 'mecz', 'mecz_ligowy').map((item) => item.code)).toEqual([
      'mecz_ligowy',
      'mecz_mistrzowski',
    ])
    expect(szspSubtypeChoices(club, null, null)).toEqual([])
  })
})

describe('szspEntryError', () => {
  const others = SZSP_DEFAULT_DICTIONARY

  it('accepts a new type and a new subtype of a type', () => {
    expect(szspEntryError(others, { code: 'trening_bramkarski', parentCode: 'trening' }, 'create')).toBeNull()
    expect(szspEntryError(others, { code: 'festyn', parentCode: null }, 'create')).toBeNull()
  })

  it('refuses invalid and duplicate codes on create only', () => {
    expect(szspEntryError(others, { code: 'Zły kod', parentCode: null }, 'create')).toBe('szsp_entry_code_invalid')
    expect(szspEntryError(others, { code: 'mecz', parentCode: null }, 'create')).toBe('szsp_entry_duplicate')
    const withoutMecz = others.filter((item) => item.code !== 'mecz_ligowy')
    expect(szspEntryError(withoutMecz, { code: 'mecz_ligowy', parentCode: 'mecz' }, 'update')).toBeNull()
  })

  it('refuses a parent that is unknown, a subtype or itself, and turning a type with subtypes into a subtype', () => {
    expect(szspEntryError(others, { code: 'x', parentCode: 'brak' }, 'create')).toBe('szsp_entry_parent_invalid')
    expect(szspEntryError(others, { code: 'x', parentCode: 'mecz_ligowy' }, 'create')).toBe('szsp_entry_parent_invalid')
    const withoutOboz = others.filter((item) => item.code !== 'oboz')
    expect(
      szspEntryError([...withoutOboz, { ...others[0], code: 'oboz' }], { code: 'oboz', parentCode: 'oboz' }, 'update'),
    ).toBe('szsp_entry_parent_invalid')
    const withoutMecz = others.filter((item) => item.code !== 'mecz')
    expect(szspEntryError(withoutMecz, { code: 'mecz', parentCode: 'trening' }, 'update')).toBe(
      'szsp_entry_parent_invalid',
    )
  })
})

describe('nextSzspSelection', () => {
  const current = { type: 'trening', subtype: 'trening_regularny' }

  it('keeps the pair without either field, sets it with a type, changes the subtype alone', () => {
    expect(nextSzspSelection(current, {})).toBe(current)
    expect(nextSzspSelection(current, { szspEventType: 'mecz' })).toEqual({ type: 'mecz', subtype: null })
    expect(nextSzspSelection(current, { szspEventType: 'mecz', szspEventSubtype: 'mecz_ligowy' })).toEqual({
      type: 'mecz',
      subtype: 'mecz_ligowy',
    })
    expect(nextSzspSelection(current, { szspEventType: null, szspEventSubtype: 'mecz_ligowy' })).toEqual(none)
    expect(nextSzspSelection(current, { szspEventSubtype: 'trening_mecz' })).toEqual({
      type: 'trening',
      subtype: 'trening_mecz',
    })
  })
})
