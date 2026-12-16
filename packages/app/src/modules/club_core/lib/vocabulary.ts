// Pure rules behind `club_core.vocabulary` and `GET /api/club_core/vocabulary` (section vocabulary spec REQ-SV02…SV04,
// DD-SV03, DD-SV05; #1680): a section's words come from its discipline's template (the override of phase 4 is not
// built yet), the club's words are the vocabulary all live sections share (`classes` when they differ, `sport`
// without a section), and a person's words for a role are the vocabulary of the sections where the person holds it,
// else the club's. The browser map lists only the sections the caller may know of.
import {
  clubVocabulary,
  disciplineTemplate,
  personVocabulary,
  type VocabularyId,
} from '@vereino/core'

/** A live section as the vocabulary reads it. */
export type VocabularySection = { readonly id: string; readonly discipline: string | null; readonly isPublic: boolean }

export type SectionVocabulary = { sectionId: string; vocabulary: VocabularyId }

/** The answer of `GET /api/club_core/vocabulary`. */
export type VocabularyMap = {
  club: VocabularyId
  sections: SectionVocabulary[]
  person: { coach: VocabularyId; participant: VocabularyId }
}

/** The vocabulary of one section: its discipline's default (phase 4 adds the override). */
export function sectionVocabularyOf(section: VocabularySection): VocabularyId {
  return disciplineTemplate(section.discipline).vocabulary
}

/** The club's vocabulary from its live sections (REQ-SV03). */
export function clubVocabularyOf(sections: readonly VocabularySection[]): VocabularyId {
  return clubVocabulary(sections.map(sectionVocabularyOf))
}

/** The vocabulary of `sectionId`, or the club's for a section that is not live (deleted, inactive or unknown). */
export function vocabularyOfSection(sections: readonly VocabularySection[], sectionId: string | null): VocabularyId {
  const section = sectionId ? sections.find((row) => row.id === sectionId) : undefined
  return section ? sectionVocabularyOf(section) : clubVocabularyOf(sections)
}

/** A person's vocabulary for one role from the ids of the sections where the person holds it (REQ-SV04). */
export function vocabularyOfPerson(sections: readonly VocabularySection[], roleSectionIds: Iterable<string>): VocabularyId {
  const live = new Map(sections.map((section) => [section.id, section]))
  const vocabularies = [...new Set(roleSectionIds)].flatMap((id) => {
    const section = live.get(id)
    return section ? [sectionVocabularyOf(section)] : []
  })
  return personVocabulary(vocabularies, clubVocabularyOf(sections))
}

export type VocabularyMapInput = {
  sections: readonly VocabularySection[]
  /** The caller may read every live section (holds `club_core.view`). */
  seesAllSections: boolean
  /** The sections of the groups the caller or the caller's wards coach or belong to. */
  ownSectionIds: Iterable<string>
  /** The sections where the caller's own person coaches (or assists) a group. */
  coachSectionIds: Iterable<string>
  /** The sections where the caller's own person is a participant of a group. */
  participantSectionIds: Iterable<string>
}

/**
 * The browser map (DD-SV05): every live section for a caller with `club_core.view`, else the public sections and the
 * sections of the caller's and the wards' groups, so a hidden section's id never reaches a member outside it.
 */
export function vocabularyMap(input: VocabularyMapInput): VocabularyMap {
  const own = new Set(input.ownSectionIds)
  const visible = input.seesAllSections
    ? input.sections
    : input.sections.filter((section) => section.isPublic || own.has(section.id))
  return {
    club: clubVocabularyOf(input.sections),
    sections: visible.map((section) => ({ sectionId: section.id, vocabulary: sectionVocabularyOf(section) })),
    person: {
      coach: vocabularyOfPerson(input.sections, input.coachSectionIds),
      participant: vocabularyOfPerson(input.sections, input.participantSectionIds),
    },
  }
}
