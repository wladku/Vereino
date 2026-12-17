// The discipline catalogue (any-discipline spec DD-AD03, REQ-AD01…AD04; #1501): a section has a discipline, and each
// discipline has a template — the age categories (with their "U" ranges), the group kinds that may carry a category,
// the skill levels and the activity types its forms offer. A template is copied into the club's own dictionaries the
// first time a section of the club gets that discipline; the club's copy is the source of truth afterwards. Football
// is today's PZPN dictionary, unchanged (REQ-AD03). Template labels are Vereino's own Polish wording (REQ-AD12, Q-AD01).
// A new discipline is one entry here plus its i18n names; no migration.
import type { AgeCategoryRange } from '#src/age-fit'
import type { VocabularyId } from '#src/vocabulary'

export const DISCIPLINE_IDS = ['football', 'swimming', 'other'] as const
export type DisciplineId = (typeof DISCIPLINE_IDS)[number]

/** The discipline of every existing section and of a section created without one (REQ-AD01). */
export const DEFAULT_DISCIPLINE: DisciplineId = 'football'

/** The group kinds of the `groups` module, as a template names them. */
export type DisciplineGroupKind = 'team' | 'class_group'

export type DisciplineAgeCategory = {
  readonly value: string
  readonly label: string
  readonly range: AgeCategoryRange
}

export type DisciplineLevel = { readonly value: string; readonly label: string }

export type DisciplineTemplate = {
  readonly id: DisciplineId
  /** Seeded into the club's age category dictionary of the discipline, in this order (youngest first). */
  readonly ageCategories: readonly DisciplineAgeCategory[]
  /** The group kinds that may carry an age category of this discipline. */
  readonly categoryGroupKinds: readonly DisciplineGroupKind[]
  /** Seeded into the club's level dictionary of the discipline; empty when the discipline has none. */
  readonly levels: readonly DisciplineLevel[]
  /** The activity types the forms offer for a section of this discipline, in order (offered, not enforced; DD-AD06). */
  readonly eventTypes: readonly string[]
  /** PZPN reports, the SZSP view and other football-federation features apply (football only). */
  readonly pzpnFeatures: boolean
  /** The default words for people of a section of this discipline (section vocabulary spec REQ-SV01, D-065). */
  readonly vocabulary: VocabularyId
}

/**
 * The PZPN (Polish Football Association) age categories (club spec REQ-019, #92), youngest first, preceded by the
 * academy's youngest group "Kids" (ages 4–5; people life-cycle spec phase L3, #255), each with its "U" range
 * (REQ-L16, #384). Moved here from `groups/lib/groups-rules.ts`, which re-exports it; values, labels and ranges are
 * unchanged (REQ-AD03).
 */
export const PZPN_AGE_CATEGORIES: readonly DisciplineAgeCategory[] = [
  { value: 'kids', label: 'Kids (U4–U5)', range: { uFrom: 4, uTo: 5 } },
  { value: 'skrzat', label: 'Skrzat (U6–U7)', range: { uFrom: 6, uTo: 7 } },
  { value: 'zak', label: 'Żak (U8–U9)', range: { uFrom: 8, uTo: 9 } },
  { value: 'orlik', label: 'Orlik (U10–U11)', range: { uFrom: 10, uTo: 11 } },
  { value: 'mlodzik', label: 'Młodzik (U12–U13)', range: { uFrom: 12, uTo: 13 } },
  { value: 'trampkarz', label: 'Trampkarz (U14–U15)', range: { uFrom: 14, uTo: 15 } },
  { value: 'junior_mlodszy', label: 'Junior młodszy (U16–U17)', range: { uFrom: 16, uTo: 17 } },
  { value: 'junior_starszy', label: 'Junior starszy (U18–U19)', range: { uFrom: 18, uTo: 19 } },
  { value: 'senior', label: 'Senior', range: { uFrom: 20, uTo: null } },
]

const SWIMMING_AGE_CATEGORIES: readonly DisciplineAgeCategory[] = [
  { value: 'dzieci_do_8', label: 'Dzieci do 8 lat', range: { uFrom: 1, uTo: 8 } },
  { value: 'dzieci_9_10', label: 'Dzieci 9–10', range: { uFrom: 9, uTo: 10 } },
  { value: 'mlodzicy_11_12', label: 'Młodzicy 11–12', range: { uFrom: 11, uTo: 12 } },
  { value: 'juniorzy_mlodsi_13_14', label: 'Juniorzy młodsi 13–14', range: { uFrom: 13, uTo: 14 } },
  { value: 'juniorzy_15_18', label: 'Juniorzy 15–18', range: { uFrom: 15, uTo: 18 } },
  { value: 'dorosli', label: 'Dorośli', range: { uFrom: 19, uTo: null } },
]

const BASIC_LEVELS: readonly DisciplineLevel[] = [
  { value: 'poczatkujacy', label: 'Początkujący' },
  { value: 'sredniozaawansowany', label: 'Średniozaawansowany' },
  { value: 'zaawansowany', label: 'Zaawansowany' },
]

export const DISCIPLINE_TEMPLATES: Readonly<Record<DisciplineId, DisciplineTemplate>> = {
  football: {
    id: 'football',
    ageCategories: PZPN_AGE_CATEGORIES,
    categoryGroupKinds: ['team'],
    levels: [],
    eventTypes: ['training', 'match', 'sparring', 'tournament', 'camp', 'other'],
    pzpnFeatures: true,
    vocabulary: 'sport',
  },
  swimming: {
    id: 'swimming',
    ageCategories: SWIMMING_AGE_CATEGORIES,
    categoryGroupKinds: ['team', 'class_group'],
    levels: [
      { value: 'oswajanie_z_woda', label: 'Oswajanie z wodą' },
      ...BASIC_LEVELS,
      { value: 'grupa_sportowa', label: 'Grupa sportowa' },
    ],
    eventTypes: ['training', 'competition', 'camp', 'other'],
    pzpnFeatures: false,
    vocabulary: 'instruction',
  },
  other: {
    id: 'other',
    // The club adds its own categories (Q-AD04).
    ageCategories: [],
    categoryGroupKinds: ['team', 'class_group'],
    levels: BASIC_LEVELS,
    eventTypes: ['training', 'competition', 'match', 'tournament', 'camp', 'other'],
    pzpnFeatures: false,
    vocabulary: 'classes',
  },
}

/** Whether `value` is a discipline of the catalogue. */
export function isDisciplineId(value: unknown): value is DisciplineId {
  return typeof value === 'string' && (DISCIPLINE_IDS as readonly string[]).includes(value)
}

/** The template of a discipline; an unknown or missing id falls back to the default discipline (football). */
export function disciplineTemplate(id: string | null | undefined): DisciplineTemplate {
  return DISCIPLINE_TEMPLATES[isDisciplineId(id) ? id : DEFAULT_DISCIPLINE]
}

/** The key of the club's age category dictionary for a discipline; football keeps today's `groups.age_categories`. */
export const FOOTBALL_AGE_CATEGORY_DICTIONARY_KEY = 'groups.age_categories'

export function ageCategoryDictionaryKey(id: DisciplineId): string {
  return id === 'football' ? FOOTBALL_AGE_CATEGORY_DICTIONARY_KEY : `${FOOTBALL_AGE_CATEGORY_DICTIONARY_KEY}.${id}`
}

/** Every age category dictionary key, one per discipline of the catalogue. */
export function ageCategoryDictionaryKeys(): string[] {
  return DISCIPLINE_IDS.map(ageCategoryDictionaryKey)
}

/** The discipline whose age category dictionary has `key`, or null for any other key. */
export function disciplineOfAgeCategoryKey(key: string): DisciplineId | null {
  return DISCIPLINE_IDS.find((id) => ageCategoryDictionaryKey(id) === key) ?? null
}

/** The key of the club's level dictionary for a discipline (`groups.levels.<id>`; seeded only when it has levels). */
export function levelDictionaryKey(id: DisciplineId): string {
  return `groups.levels.${id}`
}

/** The disciplines whose template has levels, in catalogue order (football has none; phase 2, #1502). */
export function disciplinesWithLevels(): DisciplineId[] {
  return DISCIPLINE_IDS.filter((id) => DISCIPLINE_TEMPLATES[id].levels.length > 0)
}

/** Every level dictionary key, one per discipline with levels. */
export function levelDictionaryKeys(): string[] {
  return disciplinesWithLevels().map(levelDictionaryKey)
}

/** The discipline whose level dictionary has `key`, or null for any other key. */
export function disciplineOfLevelKey(key: string): DisciplineId | null {
  return disciplinesWithLevels().find((id) => levelDictionaryKey(id) === key) ?? null
}

/** Whether a group of `kind` may carry an age category of the discipline (REQ-AD04). */
export function disciplineAllowsCategory(id: DisciplineId, kind: DisciplineGroupKind): boolean {
  return DISCIPLINE_TEMPLATES[id].categoryGroupKinds.includes(kind)
}
