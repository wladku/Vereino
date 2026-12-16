// The club's age category dictionaries (club spec REQ-019, phase 2 step 1, #92; any-discipline spec DD-AD02, #1501):
// dictionaries of the platform `dictionaries` module, one per discipline the club uses — football keeps
// `groups.age_categories` (seeded with the PZPN defaults for every club), another discipline gets
// `groups.age_categories.<discipline>`, seeded from its template the first time a section of the club takes it
// (`groups.disciplineSeeder`). The club administrator edits them on the platform dictionaries page. `groups` stores
// only the entry id (`age_category_entry_id`, scalar, no cross-module relation) and reads the entries here, always
// within the trusted tenant and organization. Entries are hard-deleted by the platform; a group whose entry was removed
// shows no category.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Dictionary, DictionaryEntry } from '@open-mercato/core/modules/dictionaries/data/entities'
import {
  resolveDictionaryEntrySortMode,
  sortDictionaryEntries,
} from '@open-mercato/core/modules/dictionaries/lib/entrySort'
import { normalizeDictionaryValue } from '@open-mercato/core/modules/dictionaries/lib/utils'
import {
  DISCIPLINE_IDS,
  DISCIPLINE_TEMPLATES,
  ageCategoryDictionaryKey,
  ageCategoryDictionaryKeys,
  disciplineOfAgeCategoryKey,
  type CalendarDate,
  type DisciplineId,
} from '@vereino/core'
import { AgeCategoryRange, Season } from '../data/entities'
import { birthYearsOf, referenceYear, type BirthYears } from '../lib/groups-rules'
import type { GroupsScope } from './directory'

export type AgeCategoryOption = { id: string; value: string; label: string }

/** The club's age category dictionary (live) of a discipline (football by default), read in the caller's EntityManager. */
export function findAgeCategoryDictionary(
  em: EntityManager,
  scope: GroupsScope,
  discipline: DisciplineId = 'football',
): Promise<Dictionary | null> {
  return em.findOne(Dictionary, { ...scope, key: ageCategoryDictionaryKey(discipline), deletedAt: null })
}

/** Every live age category dictionary of the club, of any discipline. */
function findAgeCategoryDictionaries(em: EntityManager, scope: GroupsScope): Promise<Dictionary[]> {
  return em.find(Dictionary, { ...scope, key: { $in: ageCategoryDictionaryKeys() }, deletedAt: null })
}

/**
 * The entries of the club's age category dictionary of a discipline (football by default) in the dictionary's own
 * sort order (empty without one or while it is inactive).
 */
export async function listAgeCategories(
  container: AwilixContainer,
  scope: GroupsScope,
  discipline: DisciplineId = 'football',
): Promise<AgeCategoryOption[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const dictionary = await findAgeCategoryDictionary(em, scope, discipline)
  if (!dictionary || !dictionary.isActive) return []
  const entries = await em.find(DictionaryEntry, { ...scope, dictionary })
  return sortDictionaryEntries(entries, resolveDictionaryEntrySortMode(dictionary.entrySortMode)).map((entry) => ({
    id: entry.id,
    value: entry.value,
    label: entry.label,
  }))
}

/**
 * Whether `entryId` is an entry of an active age category dictionary of the club — of `discipline` when given (what
 * the group form's picker offers for the section), of any discipline otherwise — read in the caller's transaction.
 */
export async function isAgeCategoryEntry(
  em: EntityManager,
  scope: GroupsScope,
  entryId: string,
  discipline?: DisciplineId,
): Promise<boolean> {
  const dictionaries = (
    discipline ? [await findAgeCategoryDictionary(em, scope, discipline)] : await findAgeCategoryDictionaries(em, scope)
  ).filter((dictionary): dictionary is Dictionary => dictionary !== null && dictionary.isActive)
  if (dictionaries.length === 0) return false
  const entry = await em.findOne(
    DictionaryEntry,
    { id: entryId, ...scope, dictionary: { $in: dictionaries } },
    { fields: ['id'] },
  )
  return entry !== null
}

/** Age category labels by entry id (any discipline), for the groups a list or a detail already authorized. */
export async function ageCategoryNames(
  container: AwilixContainer,
  scope: GroupsScope,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const entries = await ageCategoryEntries(container.resolve<EntityManager>('em').fork(), scope, ids)
  return new Map(entries.map((entry) => [entry.id, entry.label]))
}

/** The entries among `ids` of the club's age category dictionaries (any discipline), read in the caller's EntityManager. */
export async function ageCategoryEntries(
  em: EntityManager,
  scope: GroupsScope,
  ids: readonly string[],
): Promise<{ id: string; label: string }[]> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return []
  const dictionaries = await findAgeCategoryDictionaries(em, scope)
  if (dictionaries.length === 0) return []
  const entries = await em.find(
    DictionaryEntry,
    { id: { $in: unique }, ...scope, dictionary: { $in: dictionaries } },
    { fields: ['id', 'label'] },
  )
  return entries.map((entry) => ({ id: entry.id, label: entry.label }))
}

/** The names of the seeded dictionaries; football keeps the name every club has had since #92. */
const AGE_CATEGORY_DICTIONARY_TEXTS: Record<DisciplineId, { name: string; description: string }> = {
  football: { name: 'PZPN age categories', description: 'Age categories of football teams (groups of kind team).' },
  swimming: { name: 'Kategorie wiekowe — pływanie', description: 'Kategorie wiekowe grup sekcji pływackich.' },
  other: { name: 'Kategorie wiekowe — inne', description: 'Kategorie wiekowe grup sekcji innych dyscyplin.' },
}

/**
 * Creates the club's age category dictionary of `discipline` with its template's categories and "U" ranges, in the
 * caller's EntityManager (and transaction), idempotently: a club that already has the dictionary keeps it as its
 * administrator left it, so a re-run never brings back a removed entry. The dictionary is a system one (the platform
 * refuses to delete it) and keeps the seeded order (`created_at_asc`). A template without categories ("other",
 * Q-AD04) creates an empty dictionary the club fills. Returns whether it created the dictionary.
 */
export async function seedDisciplineAgeCategories(
  em: EntityManager,
  scope: GroupsScope,
  discipline: DisciplineId,
): Promise<boolean> {
  if (await findAgeCategoryDictionary(em, scope, discipline)) return false
  const now = Date.now()
  const texts = AGE_CATEGORY_DICTIONARY_TEXTS[discipline]
  const dictionary = em.create(Dictionary, {
    ...scope,
    key: ageCategoryDictionaryKey(discipline),
    name: texts.name,
    description: texts.description,
    isSystem: true,
    isActive: true,
    managerVisibility: 'default',
    entrySortMode: 'created_at_asc',
    createdAt: new Date(now),
    updatedAt: new Date(now),
  })
  em.persist(dictionary)
  DISCIPLINE_TEMPLATES[discipline].ageCategories.forEach((category, position) => {
    // One millisecond apart, so `created_at_asc` keeps the template order (youngest first).
    const createdAt = new Date(now + position)
    // The id is set here, not by the database default, so the range can name its entry before the flush.
    const entry = em.create(DictionaryEntry, {
      id: randomUUID(),
      ...scope,
      dictionary,
      value: category.value,
      normalizedValue: normalizeDictionaryValue(category.value),
      label: category.label,
      color: null,
      icon: null,
      position,
      isDefault: false,
      createdAt,
      updatedAt: createdAt,
    })
    em.persist(entry)
    // Each seeded category starts with its template "U" range (REQ-L16, #384).
    em.persist(
      em.create(AgeCategoryRange, {
        ...scope,
        entryId: entry.id,
        uFrom: category.range.uFrom,
        uTo: category.range.uTo,
        createdAt,
        updatedAt: createdAt,
      }),
    )
  })
  await em.flush()
  return true
}

/**
 * Creates the club's football age category dictionary with the PZPN defaults in its own EntityManager (club set-up,
 * the CLI and the pilot seed; idempotent, see `seedDisciplineAgeCategories`). Returns whether it created it.
 */
export function seedAgeCategoryDictionary(container: AwilixContainer, scope: GroupsScope): Promise<boolean> {
  return seedDisciplineAgeCategories(container.resolve<EntityManager>('em').fork(), scope, 'football')
}

/** The live ranges of the given entries, by entry id, read in the caller's EntityManager. */
export async function rangesByEntry(
  em: EntityManager,
  scope: GroupsScope,
  entryIds: readonly string[],
): Promise<Map<string, AgeCategoryRange>> {
  if (entryIds.length === 0) return new Map()
  const rows = await em.find(AgeCategoryRange, { ...scope, entryId: { $in: [...entryIds] }, deletedAt: null })
  return new Map(rows.map((row) => [row.entryId, row]))
}

/**
 * The "U" ranges of the teams' age categories among `groups`, by entry id: only entries that are live entries of the
 * club's dictionary and carry a range (the sign-up form's targets, the public catalog's youngest-first order; #1676).
 */
export async function categoryRanges(
  em: EntityManager,
  scope: GroupsScope,
  groups: readonly { readonly kind: string; readonly ageCategoryEntryId?: string | null }[],
): Promise<Map<string, AgeCategoryRange>> {
  const entryIds = [
    ...new Set(
      groups.flatMap((group) => (group.kind === 'team' && group.ageCategoryEntryId ? [group.ageCategoryEntryId] : [])),
    ),
  ]
  const live: string[] = []
  for (const entryId of entryIds) if (await isAgeCategoryEntry(em, scope, entryId)) live.push(entryId)
  return rangesByEntry(em, scope, live)
}

/** The season of `seasonId`, or else the live season that contains `today` (the latest start when several do). */
export async function seasonForReference(
  em: EntityManager,
  scope: GroupsScope,
  seasonId: string | null,
  today: CalendarDate,
): Promise<Season | null> {
  if (seasonId) return em.findOne(Season, { id: seasonId, ...scope, deletedAt: null })
  const found = await em.find(
    Season,
    { ...scope, deletedAt: null, startsOn: { $lte: today }, endsOn: { $gte: today } },
    { orderBy: { startsOn: 'desc' }, limit: 1 },
  )
  return found.at(0) ?? null
}

export type AgeCategoryWithRange = AgeCategoryOption & {
  uFrom: number | null
  uTo: number | null
  birthYears: BirthYears | null
  updatedAt: string | null
}

export type AgeCategoryRangeList = {
  items: AgeCategoryWithRange[]
  referenceYear: number
  season: { id: string; name: string; startsOn: string } | null
  /** The disciplines the club has an age category dictionary of, in catalogue order (football first; #1501). */
  disciplines: DisciplineId[]
}

/** The disciplines with a live age category dictionary in the club, in catalogue order; football always. */
async function disciplinesInUse(em: EntityManager, scope: GroupsScope): Promise<DisciplineId[]> {
  const found = new Set<DisciplineId>(['football'])
  for (const dictionary of await findAgeCategoryDictionaries(em, scope)) {
    const discipline = disciplineOfAgeCategoryKey(dictionary.key)
    if (discipline) found.add(discipline)
  }
  return DISCIPLINE_IDS.filter((id) => found.has(id))
}

/**
 * The club's categories of a discipline (football by default) in the dictionary's order with their "U" ranges and the birth years in the reference year of
 * `seasonId` — or of the season of `today`, or `today`'s year without one (Q-L25). An unknown `seasonId` answers null.
 */
export async function listAgeCategoryRanges(
  container: AwilixContainer,
  scope: GroupsScope,
  seasonId: string | null,
  today: CalendarDate,
  discipline: DisciplineId = 'football',
): Promise<AgeCategoryRangeList | null> {
  const em = container.resolve<EntityManager>('em').fork()
  const season = await seasonForReference(em, scope, seasonId, today)
  if (seasonId && !season) return null
  const year = referenceYear(season?.startsOn ?? null, today)
  const categories = await listAgeCategories(container, scope, discipline)
  const ranges = await rangesByEntry(
    em,
    scope,
    categories.map((category) => category.id),
  )
  return {
    referenceYear: year,
    season: season ? { id: season.id, name: season.name, startsOn: season.startsOn } : null,
    disciplines: await disciplinesInUse(em, scope),
    items: categories.map((category) => {
      const range = ranges.get(category.id)
      if (!range) return { ...category, uFrom: null, uTo: null, birthYears: null, updatedAt: null }
      const bounds = { uFrom: range.uFrom, uTo: range.uTo ?? null }
      return {
        ...category,
        ...bounds,
        birthYears: birthYearsOf(bounds, year),
        updatedAt: range.updatedAt.toISOString(),
      }
    }),
  }
}
