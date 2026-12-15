// The pure shapes of the `groups.directory` read contract (`services/group-directory.ts`): a group as another module
// reads it (with its level name and age category, #1632, #1648), and the club's age categories with their upper age bound (#1632). Nothing here reads the database.
import type { GroupKind } from './groups-rules'

export type GroupDirectoryEntry = {
  id: string
  sectionId: string
  name: string
  kind: GroupKind
  isActive: boolean
  /** The `dictionaries` entry of the group's age category (a team's field), null without one (#1632). */
  ageCategoryEntryId: string | null
  /** The group's free-text level name (`level_label`) as stored, null without one (#1648). */
  levelLabel: string | null
}

/** One age category as `groups.directory.ageCategories` returns it (#1632). */
export type AgeCategoryFact = {
  /** The entry's label in the club's age category dictionary. */
  name: string
  /** The upper age bound: the category's `u_to` ("Wiek do", Q-L26); null for an open range or a category without one. */
  maxAge: number | null
}

/** The group fields the directory selects. */
export const GROUP_DIRECTORY_FIELDS = [
  'id',
  'sectionId',
  'name',
  'kind',
  'isActive',
  'ageCategoryEntryId',
  'levelLabel',
] as const

/** A group row as the directory returns it. */
export function groupDirectoryEntry(row: {
  readonly id: string
  readonly sectionId: string
  readonly name: string
  readonly kind: GroupKind
  readonly isActive: boolean
  readonly ageCategoryEntryId?: string | null
  readonly levelLabel?: string | null
}): GroupDirectoryEntry {
  return {
    id: row.id,
    sectionId: row.sectionId,
    name: row.name,
    kind: row.kind,
    isActive: row.isActive,
    ageCategoryEntryId: row.ageCategoryEntryId ?? null,
    levelLabel: row.levelLabel ?? null,
  }
}

/**
 * The age categories by entry id: every entry found in the club's age category dictionaries, with the upper bound of
 * its live "U" range (null without a range or for an open one). An entry without a dictionary row is left out.
 */
export function ageCategoryFacts(
  entries: readonly { readonly id: string; readonly label: string }[],
  ranges: readonly { readonly entryId: string; readonly uTo?: number | null }[],
): Map<string, AgeCategoryFact> {
  const upper = new Map(ranges.map((range) => [range.entryId, range.uTo ?? null]))
  return new Map(entries.map((entry) => [entry.id, { name: entry.label, maxAge: upper.get(entry.id) ?? null }]))
}
