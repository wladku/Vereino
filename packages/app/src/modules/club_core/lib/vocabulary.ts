// Pure rules behind `club_core.vocabulary` and `GET /api/club_core/vocabulary` (section vocabulary spec REQ-SV02…SV04,
// DD-SV03, DD-SV05; #1680): a section's words are its own override (REQ-SV11, #1740), else its discipline's template;
// the club's words are the club-wide override, else the vocabulary all live sections share (`classes` when they
// differ, `sport` without a section); a person's words for a role are the vocabulary of the sections where the person
// holds it, else the club's. The browser map lists only the sections the caller may know of. A stored override that
// is not a known id counts as no override.
import {
  clubVocabulary,
  disciplineTemplate,
  isVocabularyId,
  personVocabulary,
  type VocabularyId,
} from '@vereino/core'

/** A live section as the vocabulary reads it; `vocabulary` is the section's override (null or absent = none). */
export type VocabularySection = {
  readonly id: string
  readonly discipline: string | null
  readonly isPublic: boolean
  readonly vocabulary?: string | null
}

/** The club-wide override of `club_core_club_settings.club_vocabulary` (null or absent = the derived rule). */
export type ClubVocabularyOverride = string | null | undefined

export type SectionVocabulary = { sectionId: string; vocabulary: VocabularyId }

/** The answer of `GET /api/club_core/vocabulary`. */
export type VocabularyMap = {
  club: VocabularyId
  sections: SectionVocabulary[]
  person: { coach: VocabularyId; participant: VocabularyId }
}

/** The vocabulary of one section: its override (REQ-SV11), else its discipline's default (REQ-SV02). */
export function sectionVocabularyOf(section: VocabularySection): VocabularyId {
  return isVocabularyId(section.vocabulary) ? section.vocabulary : disciplineTemplate(section.discipline).vocabulary
}

/** The club's vocabulary: the club-wide override (REQ-SV11), else the rule over its live sections (REQ-SV03). */
export function clubVocabularyOf(
  sections: readonly VocabularySection[],
  override: ClubVocabularyOverride = null,
): VocabularyId {
  return isVocabularyId(override) ? override : clubVocabulary(sections.map(sectionVocabularyOf))
}

/** The vocabulary of `sectionId`, or the club's for a section that is not live (deleted, inactive or unknown). */
export function vocabularyOfSection(
  sections: readonly VocabularySection[],
  sectionId: string | null,
  clubOverride: ClubVocabularyOverride = null,
): VocabularyId {
  const section = sectionId ? sections.find((row) => row.id === sectionId) : undefined
  return section ? sectionVocabularyOf(section) : clubVocabularyOf(sections, clubOverride)
}

/** A person's vocabulary for one role from the ids of the sections where the person holds it (REQ-SV04). */
export function vocabularyOfPerson(
  sections: readonly VocabularySection[],
  roleSectionIds: Iterable<string>,
  clubOverride: ClubVocabularyOverride = null,
): VocabularyId {
  const live = new Map(sections.map((section) => [section.id, section]))
  const vocabularies = [...new Set(roleSectionIds)].flatMap((id) => {
    const section = live.get(id)
    return section ? [sectionVocabularyOf(section)] : []
  })
  return personVocabulary(vocabularies, clubVocabularyOf(sections, clubOverride))
}

export type VocabularyMapInput = {
  sections: readonly VocabularySection[]
  /** The club-wide override (REQ-SV11); null or absent = the derived rule. */
  clubVocabulary?: ClubVocabularyOverride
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
    club: clubVocabularyOf(input.sections, input.clubVocabulary),
    sections: visible.map((section) => ({ sectionId: section.id, vocabulary: sectionVocabularyOf(section) })),
    person: {
      coach: vocabularyOfPerson(input.sections, input.coachSectionIds, input.clubVocabulary),
      participant: vocabularyOfPerson(input.sections, input.participantSectionIds, input.clubVocabulary),
    },
  }
}
