// The public part of the sign-up block after acceptance (open tournaments spec P-OE1, REQ-OE14, REQ-OE15, BR-OE9,
// BR-OE10; #1114) and the accepted entries in the order of acceptance that the start list and the standings share. The
// public part reads plain columns only: `team_name` and `club_name` are published by design; a person's or a child's
// name and the contacts are never read here. Imports no other service, so `views.ts` and `day.ts` both may load it.
import type { EntityManager } from '@mikro-orm/postgresql'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { OpenEventCategory, OpenEventEntry, OpenEventStanding } from '../data/entities'
import { byAcceptance } from '../lib/start-list'
import { orderedStandings, type PlacedTeam } from '../lib/standings'
import type { OpenEventsScope } from './directory'

/** The accepted entries of the categories among `categoryIds`, in the order of acceptance. */
export async function acceptedEntries(
  em: EntityManager,
  scope: OpenEventsScope,
  categoryIds: readonly string[],
  decrypt: boolean,
): Promise<OpenEventEntry[]> {
  if (categoryIds.length === 0) return []
  const where = { ...scope, categoryId: { $in: [...categoryIds] }, state: 'accepted' as const, deletedAt: null }
  const rows = decrypt
    ? await findWithDecryption(em, OpenEventEntry, where, {}, scope)
    : await em.find(OpenEventEntry, where)
  return rows.sort((a, b) =>
    byAcceptance(
      { id: a.id, decidedAt: a.decidedAt ?? null, confirmedAt: a.confirmedAt ?? null, createdAt: a.createdAt },
      { id: b.id, decidedAt: b.decidedAt ?? null, confirmedAt: b.confirmedAt ?? null, createdAt: b.createdAt },
    ),
  )
}

export type PublicTeam = { teamName: string; clubName: string | null }

export type PublicCategoryResults = {
  /** Team categories: the accepted teams in the order of acceptance; null for an individual category. */
  teams: PublicTeam[] | null
  /** Individual categories: how many entries were accepted; null for a team category. */
  accepted: number | null
  /** The published standings of a team category, or null. */
  standings: PlacedTeam[] | null
}

/**
 * BR-OE9, BR-OE10: per category the public part of the block — never a person's or a child's name, never a contact.
 * Only plain columns are read (`team_name`, `club_name` are published by design); a standing of an entry that is no
 * longer accepted is left out.
 */
export async function publicResults(
  em: EntityManager,
  scope: OpenEventsScope,
  categories: readonly Pick<OpenEventCategory, 'id' | 'kind'>[],
): Promise<Map<string, PublicCategoryResults>> {
  const ids = categories.map((category) => category.id)
  const [accepted, standings] = await Promise.all([
    acceptedEntries(em, scope, ids, false),
    ids.length > 0
      ? em.find(OpenEventStanding, {
          ...scope,
          categoryId: { $in: ids },
          deletedAt: null,
          publishedAt: { $ne: null },
        })
      : Promise.resolve([]),
  ])
  const byId = new Map(accepted.map((row) => [row.id, row]))
  const results = new Map<string, PublicCategoryResults>()
  for (const category of categories) {
    const own = accepted.filter((row) => row.categoryId === category.id)
    if (category.kind !== 'team') {
      results.set(category.id, { teams: null, accepted: own.length, standings: null })
      continue
    }
    const placed = standings.flatMap((row): PlacedTeam[] => {
      const entry = row.categoryId === category.id ? byId.get(row.entryId) : undefined
      return entry ? [{ place: row.place, teamName: entry.teamName ?? '—', clubName: entry.clubName ?? null }] : []
    })
    results.set(category.id, {
      teams: own.map((row) => ({ teamName: row.teamName ?? '—', clubName: row.clubName ?? null })),
      accepted: null,
      standings: placed.length > 0 ? orderedStandings(placed) : null,
    })
  }
  return results
}

/** Whether any category of the open event has published standings (the block stays after sign-up is switched off). */
export async function hasPublishedStandings(
  em: EntityManager,
  scope: OpenEventsScope,
  openEventId: string,
): Promise<boolean> {
  const categories = await em.find(OpenEventCategory, { ...scope, openEventId, deletedAt: null }, { fields: ['id'] })
  if (categories.length === 0) return false
  const count = await em.count(OpenEventStanding, {
    ...scope,
    categoryId: { $in: categories.map((category) => category.id) },
    deletedAt: null,
    publishedAt: { $ne: null },
  })
  return count > 0
}
