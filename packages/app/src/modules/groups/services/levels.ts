// The club's level dictionaries (any-discipline spec DD-AD05, REQ-AD05, REQ-AD06; #1502): dictionaries of the platform
// `dictionaries` module, one per discipline whose template has levels (`groups.levels.<discipline>`; football has none),
// seeded from the template the first time a section of the club takes the discipline (`groups.disciplineSeeder`), in
// the section command's transaction. The club administrator edits them on the platform dictionaries page. A group
// stores only the entry id (`level_entry_id`, scalar, no cross-module relation); every read here is narrowed to the
// trusted tenant and organization. Entries are hard-deleted by the platform; a group whose entry was removed shows no
// level.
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
  DISCIPLINE_TEMPLATES,
  disciplineOfLevelKey,
  levelDictionaryKey,
  levelDictionaryKeys,
  type DisciplineId,
} from '@vereino/core'
import type { GroupsScope } from './directory'

export type LevelOption = { id: string; value: string; label: string; discipline: DisciplineId }

/** The live level dictionaries of the club: of `discipline` when given, of every discipline with levels otherwise. */
function findLevelDictionaries(
  em: EntityManager,
  scope: GroupsScope,
  discipline?: DisciplineId,
): Promise<Dictionary[]> {
  const keys = discipline ? [levelDictionaryKey(discipline)] : levelDictionaryKeys()
  return em.find(Dictionary, { ...scope, key: { $in: keys }, deletedAt: null })
}

/**
 * The entries of the club's active level dictionaries — of `discipline` when given, of every discipline otherwise (the
 * group list's filter) — each dictionary in its own sort order, disciplines in catalogue order.
 */
export async function listLevels(
  container: AwilixContainer,
  scope: GroupsScope,
  discipline?: DisciplineId,
): Promise<LevelOption[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const dictionaries = (await findLevelDictionaries(em, scope, discipline)).filter((dictionary) => dictionary.isActive)
  if (dictionaries.length === 0) return []
  const entries = await em.find(DictionaryEntry, { ...scope, dictionary: { $in: dictionaries } })
  const order = levelDictionaryKeys()
  return [...dictionaries]
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    .flatMap((dictionary) => {
      const own = entries.filter((entry) => entry.dictionary.id === dictionary.id)
      const id = disciplineOfLevelKey(dictionary.key) as DisciplineId
      return sortDictionaryEntries(own, resolveDictionaryEntrySortMode(dictionary.entrySortMode)).map((entry) => ({
        id: entry.id,
        value: entry.value,
        label: entry.label,
        discipline: id,
      }))
    })
}

/**
 * Whether `entryId` is an entry of an active level dictionary of the club — of `discipline` when given (what the group
 * form's picker offers for the section), of any discipline otherwise — read in the caller's transaction.
 */
export async function isLevelEntry(
  em: EntityManager,
  scope: GroupsScope,
  entryId: string,
  discipline?: DisciplineId,
): Promise<boolean> {
  const dictionaries = (await findLevelDictionaries(em, scope, discipline)).filter((dictionary) => dictionary.isActive)
  if (dictionaries.length === 0) return false
  const entry = await em.findOne(
    DictionaryEntry,
    { id: entryId, ...scope, dictionary: { $in: dictionaries } },
    { fields: ['id'] },
  )
  return entry !== null
}

/** Level labels by entry id (any discipline), for the groups a list, a record or the public catalogue already admitted. */
export async function levelNames(
  container: AwilixContainer,
  scope: GroupsScope,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const em = container.resolve<EntityManager>('em').fork()
  const dictionaries = await findLevelDictionaries(em, scope)
  if (dictionaries.length === 0) return new Map()
  const entries = await em.find(
    DictionaryEntry,
    { id: { $in: unique }, ...scope, dictionary: { $in: dictionaries } },
    { fields: ['id', 'label'] },
  )
  return new Map(entries.map((entry) => [entry.id, entry.label]))
}

/** The names of the seeded level dictionaries (Polish, as the template labels; REQ-AD12). */
const LEVEL_DICTIONARY_TEXTS: Record<DisciplineId, { name: string; description: string }> = {
  football: { name: 'Poziomy — piłka nożna', description: 'Poziomy grup sekcji piłkarskich.' },
  swimming: { name: 'Poziomy — pływanie', description: 'Poziomy grup sekcji pływackich.' },
  other: { name: 'Poziomy — inne', description: 'Poziomy grup sekcji innych dyscyplin.' },
}

/**
 * Creates the club's level dictionary of `discipline` with its template's levels, in the caller's EntityManager (and
 * transaction), idempotently: a club that already has the dictionary keeps it as its administrator left it. A
 * discipline without levels (football) gets none. The dictionary is a system one and keeps the seeded order
 * (`created_at_asc`). Returns whether it created the dictionary.
 */
export async function seedDisciplineLevels(
  em: EntityManager,
  scope: GroupsScope,
  discipline: DisciplineId,
): Promise<boolean> {
  const levels = DISCIPLINE_TEMPLATES[discipline].levels
  if (levels.length === 0) return false
  if ((await findLevelDictionaries(em, scope, discipline)).length > 0) return false
  const now = Date.now()
  const texts = LEVEL_DICTIONARY_TEXTS[discipline]
  const dictionary = em.create(Dictionary, {
    ...scope,
    key: levelDictionaryKey(discipline),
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
  levels.forEach((level, position) => {
    // One millisecond apart, so `created_at_asc` keeps the template order (first level first).
    const createdAt = new Date(now + position)
    em.persist(
      em.create(DictionaryEntry, {
        id: randomUUID(),
        ...scope,
        dictionary,
        value: level.value,
        normalizedValue: normalizeDictionaryValue(level.value),
        label: level.label,
        color: null,
        icon: null,
        position,
        isDefault: false,
        createdAt,
        updatedAt: createdAt,
      }),
    )
  })
  await em.flush()
  return true
}
