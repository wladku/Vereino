import { describe, expect, it } from '@jest/globals'
import {
  clubVocabularyOf,
  sectionVocabularyOf,
  vocabularyMap,
  vocabularyOfPerson,
  vocabularyOfSection,
  type VocabularySection,
} from '../vocabulary'

// TEST-SV01 (club part) of the section vocabulary spec (#1680): section, club and person words and the browser map.

const football: VocabularySection = { id: 'football', discipline: 'football', isPublic: true }
const swimming: VocabularySection = { id: 'swimming', discipline: 'swimming', isPublic: false }
const robotics: VocabularySection = { id: 'robotics', discipline: 'other', isPublic: false }
const legacy: VocabularySection = { id: 'legacy', discipline: null, isPublic: false }

describe('sectionVocabularyOf', () => {
  it("uses the discipline template's vocabulary; an unknown or missing discipline is football", () => {
    expect(sectionVocabularyOf(football)).toBe('sport')
    expect(sectionVocabularyOf(swimming)).toBe('instruction')
    expect(sectionVocabularyOf(robotics)).toBe('classes')
    expect(sectionVocabularyOf(legacy)).toBe('sport')
    expect(sectionVocabularyOf({ ...legacy, discipline: 'chess' })).toBe('sport')
  })
})

describe('clubVocabularyOf', () => {
  it('is the shared vocabulary, classes for a mixed club and sport without sections', () => {
    expect(clubVocabularyOf([football, legacy])).toBe('sport')
    expect(clubVocabularyOf([swimming])).toBe('instruction')
    expect(clubVocabularyOf([football, swimming])).toBe('classes')
    expect(clubVocabularyOf([])).toBe('sport')
  })
})

describe('vocabularyOfSection', () => {
  it("answers the section's vocabulary, else the club's for a section that is not live", () => {
    const sections = [football, swimming]
    expect(vocabularyOfSection(sections, 'swimming')).toBe('instruction')
    expect(vocabularyOfSection(sections, 'football')).toBe('sport')
    expect(vocabularyOfSection(sections, 'gone')).toBe('classes')
    expect(vocabularyOfSection(sections, null)).toBe('classes')
  })
})

describe('vocabularyOfPerson', () => {
  it("is the shared vocabulary of the person's live sections, else the club's", () => {
    const sections = [football, swimming, robotics]
    expect(vocabularyOfPerson(sections, ['swimming', 'swimming'])).toBe('instruction')
    expect(vocabularyOfPerson(sections, ['swimming', 'football'])).toBe('classes')
    expect(vocabularyOfPerson(sections, ['gone'])).toBe('classes')
    expect(vocabularyOfPerson([football], [])).toBe('sport')
  })
})

describe('vocabularyMap', () => {
  const sections = [football, swimming, robotics]

  it('lists every live section for a caller with club_core.view', () => {
    expect(
      vocabularyMap({
        sections,
        seesAllSections: true,
        ownSectionIds: [],
        coachSectionIds: [],
        participantSectionIds: [],
      }),
    ).toEqual({
      club: 'classes',
      sections: [
        { sectionId: 'football', vocabulary: 'sport' },
        { sectionId: 'swimming', vocabulary: 'instruction' },
        { sectionId: 'robotics', vocabulary: 'classes' },
      ],
      person: { coach: 'classes', participant: 'classes' },
    })
  })

  it("lists only public sections and the caller's own sections for anyone else, and names the person's words", () => {
    expect(
      vocabularyMap({
        sections,
        seesAllSections: false,
        ownSectionIds: ['swimming'],
        coachSectionIds: ['swimming'],
        participantSectionIds: [],
      }),
    ).toEqual({
      club: 'classes',
      sections: [
        { sectionId: 'football', vocabulary: 'sport' },
        { sectionId: 'swimming', vocabulary: 'instruction' },
      ],
      person: { coach: 'instruction', participant: 'classes' },
    })
  })

  it('answers sport everywhere in a football-only club', () => {
    expect(
      vocabularyMap({
        sections: [football],
        seesAllSections: false,
        ownSectionIds: [],
        coachSectionIds: ['football'],
        participantSectionIds: ['football'],
      }),
    ).toEqual({
      club: 'sport',
      sections: [{ sectionId: 'football', vocabulary: 'sport' }],
      person: { coach: 'sport', participant: 'sport' },
    })
  })
})
