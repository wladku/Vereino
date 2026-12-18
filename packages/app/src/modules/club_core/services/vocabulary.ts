// `club_core.vocabulary` (section vocabulary spec REQ-SV02…SV04, *Architecture and Data Flow*; #1680): the words for
// people of a section, of the club and of a person's role, read in the caller's scope only. Producers of e-mails,
// notifications and push messages (phase 3) call it and pick the catalogue key with `pickVocabularyKey`; the browser
// reads the same rules through `GET /api/club_core/vocabulary`. The sections of a person's groups come from the
// optional `groups.personSections` contract, which `club_core` declares and reads with `hasRegistration` (`groups`
// requires `club_core`, never the reverse); without `groups` a person has no group, so the person's words are the
// club's. Never throws for an unknown section: it answers the club's words. The overrides of phase 4 (REQ-SV11, #1740):
// the section's `vocabulary` and the club settings' `club_vocabulary`, read in the same scope.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { VocabularyId } from '@vereino/core'
import { ClubSettings, Section } from '../data/entities'
import {
  clubVocabularyOf,
  vocabularyMap,
  vocabularyOfPerson,
  vocabularyOfSection,
  type ClubVocabularyOverride,
  type VocabularyMap,
  type VocabularySection,
} from '../lib/vocabulary'

/** DI token of the vocabulary service (`club_core/di.ts`). */
export const CLUB_CORE_VOCABULARY = 'club_core.vocabulary' as const

/** DI token under which `groups` registers its `PersonSectionsContract` (`groups/di.ts`). */
export const GROUPS_PERSON_SECTIONS = 'groups.personSections' as const

export type VocabularyScope = { tenantId: string; organizationId: string }

/** `coach` counts coaches and assistants; `any` every role. */
export type PersonSectionsRole = 'coach' | 'participant' | 'any'

export type PersonSectionsContract = {
  /**
   * The ids of the sections of the active groups in which any of `personIds` holds a membership of `role` that is
   * active on the club day, each once. Reads in `scope`, which must be the caller's trusted scope.
   */
  personSections(scope: VocabularyScope, personIds: readonly string[], role: PersonSectionsRole): Promise<string[]>
}

/** Who reads the browser map: whether the caller holds `club_core.view`, the caller's own person ids and wards. */
export type VocabularyViewer = { seesAllSections: boolean; selfIds: readonly string[]; wardIds: readonly string[] }

export type ClubCoreVocabulary = {
  ofSection(scope: VocabularyScope, sectionId: string | null): Promise<VocabularyId>
  ofClub(scope: VocabularyScope): Promise<VocabularyId>
  ofPerson(scope: VocabularyScope, personId: string, role: 'coach' | 'participant'): Promise<VocabularyId>
  mapFor(scope: VocabularyScope, viewer: VocabularyViewer): Promise<VocabularyMap>
}

export function createClubCoreVocabulary(getEm: () => EntityManager, container: AwilixContainer): ClubCoreVocabulary {
  const liveSections = async (scope: VocabularyScope): Promise<VocabularySection[]> => {
    const rows = await getEm()
      .fork()
      .find(
        Section,
        { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null, isActive: true },
        { fields: ['id', 'discipline', 'isPublic', 'vocabulary'], orderBy: { name: 'asc' } },
      )
    return rows.map((row) => ({
      id: row.id,
      discipline: row.discipline,
      isPublic: row.isPublic,
      vocabulary: row.vocabulary ?? null,
    }))
  }
  const clubOverride = async (scope: VocabularyScope): Promise<ClubVocabularyOverride> => {
    const row = await getEm()
      .fork()
      .findOne(
        ClubSettings,
        { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
        { fields: ['id', 'clubVocabulary'] },
      )
    return row?.clubVocabulary ?? null
  }
  const personSections = async (
    scope: VocabularyScope,
    personIds: readonly string[],
    role: PersonSectionsRole,
  ): Promise<string[]> => {
    if (personIds.length === 0 || !container.hasRegistration(GROUPS_PERSON_SECTIONS)) return []
    return container.resolve<PersonSectionsContract>(GROUPS_PERSON_SECTIONS).personSections(scope, personIds, role)
  }
  return {
    async ofSection(scope, sectionId) {
      const [sections, override] = await Promise.all([liveSections(scope), clubOverride(scope)])
      return vocabularyOfSection(sections, sectionId, override)
    },
    async ofClub(scope) {
      const [sections, override] = await Promise.all([liveSections(scope), clubOverride(scope)])
      return clubVocabularyOf(sections, override)
    },
    async ofPerson(scope, personId, role) {
      const [sections, override, ids] = await Promise.all([
        liveSections(scope),
        clubOverride(scope),
        personSections(scope, [personId], role),
      ])
      return vocabularyOfPerson(sections, ids, override)
    },
    async mapFor(scope, viewer) {
      const [sections, override, ownSectionIds, coachSectionIds, participantSectionIds] = await Promise.all([
        liveSections(scope),
        clubOverride(scope),
        viewer.seesAllSections
          ? Promise.resolve([])
          : personSections(scope, [...viewer.selfIds, ...viewer.wardIds], 'any'),
        personSections(scope, viewer.selfIds, 'coach'),
        personSections(scope, viewer.selfIds, 'participant'),
      ])
      return vocabularyMap({
        sections,
        clubVocabulary: override,
        seesAllSections: viewer.seesAllSections,
        ownSectionIds,
        coachSectionIds,
        participantSectionIds,
      })
    },
  }
}
