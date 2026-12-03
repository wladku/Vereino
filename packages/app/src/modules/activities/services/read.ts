// Reads behind the `activities` routes: one activity or session of the trusted tenant and organization (the detail
// routes check it with `assertInScope`) and the names a list shows next to the rows the scope filter already admitted
// (groups, sections, places, coaches — from the required modules' directories, never their entities).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Activity, Occurrence } from '../data/entities'
import { findExternalTeams, findGroups, findPersons, findPlaces, findSections, type ActivitiesScope } from './directory'

export async function findActivity(
  container: AwilixContainer,
  scope: ActivitiesScope,
  id: string,
): Promise<Activity | null> {
  const em = container.resolve<EntityManager>('em').fork()
  return em.findOne(Activity, { id, ...scope, deletedAt: null })
}

export async function findOccurrence(
  container: AwilixContainer,
  scope: ActivitiesScope,
  id: string,
): Promise<Occurrence | null> {
  const em = container.resolve<EntityManager>('em').fork()
  return em.findOne(Occurrence, { id, ...scope, deletedAt: null })
}

/** Activity names and types by id, and whether each is a weekly series. */
/** An activity as session reads name it; the SZSP pair is the series default (#1021). */
export type ActivityLabel = {
  name: string
  type: string
  recurring: boolean
  isAway: boolean
  szspEventType: string | null
  szspEventSubtype: string | null
}

export async function activityLabels(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
): Promise<Map<string, ActivityLabel>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await em.find(
    Activity,
    { id: { $in: unique }, ...scope },
    { fields: ['id', 'name', 'type', 'recurrenceRule', 'isAway', 'szspEventType', 'szspEventSubtype'] },
  )
  return new Map(
    rows.map((row) => [
      row.id,
      {
        name: row.name,
        type: row.type,
        recurring: Boolean(row.recurrenceRule),
        isAway: row.isAway,
        szspEventType: row.szspEventType ?? null,
        szspEventSubtype: row.szspEventSubtype ?? null,
      },
    ]),
  )
}

/** The opponent of a match or sparring and the invited teams of a tournament, by name (README M-04, B-15; #93). */
export type ActivityTeams = { opponentName: string | null; invitedTeamNames: string[] }

/** The external teams of the activities among `ids`, by activity id; a team removed since keeps no name and is left out. */
export async function activityTeams(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: readonly string[],
): Promise<Map<string, ActivityTeams>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await em.find(
    Activity,
    { id: { $in: unique }, ...scope },
    { fields: ['id', 'opponentExternalTeamId', 'invitedExternalTeamIds'] },
  )
  const teams = await findExternalTeams(
    container,
    scope,
    rows.flatMap((row) => [
      ...(row.opponentExternalTeamId ? [row.opponentExternalTeamId] : []),
      ...row.invitedExternalTeamIds,
    ]),
  )
  return new Map(
    rows.map((row) => [
      row.id,
      {
        opponentName: row.opponentExternalTeamId ? (teams.get(row.opponentExternalTeamId)?.name ?? null) : null,
        invitedTeamNames: row.invitedExternalTeamIds.flatMap((id) => {
          const name = teams.get(id)?.name
          return name ? [name] : []
        }),
      },
    ]),
  )
}

export type NameMaps = {
  groups: Map<string, string>
  sections: Map<string, string>
  places: Map<string, string>
  persons: Map<string, string>
  /** The kind of each group (`team` / `class_group`), so a class group's training reads "Classes" (#268). */
  groupKinds: Map<string, string>
}

/** The display names of the referenced groups, sections, places and persons. */
export async function nameMaps(
  container: AwilixContainer,
  scope: ActivitiesScope,
  ids: { groupIds: string[]; sectionIds: string[]; placeIds: string[]; personIds: string[] },
): Promise<NameMaps> {
  const clean = (values: string[]) => values.filter((value) => typeof value === 'string' && value.length > 0)
  const [groups, sections, places, persons] = await Promise.all([
    findGroups(container, scope, clean(ids.groupIds)),
    findSections(container, scope, clean(ids.sectionIds)),
    findPlaces(container, scope, clean(ids.placeIds)),
    findPersons(container, scope, clean(ids.personIds)),
  ])
  return {
    groups: new Map([...groups.values()].map((entry) => [entry.id, entry.name])),
    groupKinds: new Map([...groups.values()].map((entry) => [entry.id, entry.kind])),
    sections: new Map([...sections.values()].map((entry) => [entry.id, entry.name])),
    places: new Map([...places.values()].map((entry) => [entry.id, entry.name])),
    persons: new Map([...persons.values()].map((entry) => [entry.id, `${entry.firstName} ${entry.lastName}`])),
  }
}
