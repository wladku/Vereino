// Who must confirm a document and who has (participation declarations spec *Domain Vocabulary* → In scope, Current,
// No confirmer; DD-PD03, DD-PD05; #1697), computed at read time from the roster: the participants with a membership
// active today in a group of the document's scope (any group of the club for a club document), each `confirmed`,
// `missing` or `no_confirmer`. The pure rules live in `lib/status.ts` and `lib/confirmers.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate } from '@vereino/core'
import { ClubDocumentConfirmation, ClubDocumentVersion, type ClubDocument } from '../data/entities'
import { confirmersOf } from '../lib/confirmers'
import { askingFloor, currentConfirmation, isAsking, subjectState, type SubjectState } from '../lib/status'
import { activeGuardians, displayName, findPersons, listGroups, participantsOf, type DocumentsScope } from './directory'

/** One subject in scope: the person and the groups that put them there (`id` and name). */
export type ScopeSubject = { personId: string; groups: Array<{ id: string; name: string }> }

/** The participants a document's scope covers today, by person id, with their groups in scope. */
export async function subjectsInScope(
  container: AwilixContainer,
  scope: DocumentsScope,
  document: Pick<ClubDocument, 'scopeKind' | 'sectionId' | 'groupId'>,
  today: CalendarDate,
  em?: EntityManager,
  onlyGroupIds: ReadonlySet<string> | null = null,
): Promise<Map<string, ScopeSubject>> {
  const filter =
    document.scopeKind === 'group'
      ? { groupIds: [document.groupId ?? ''] }
      : document.scopeKind === 'section'
        ? { sectionIds: [document.sectionId ?? ''] }
        : null
  // A staff member below the administrator sees only the participants of the groups they reach (phase 2, #1698).
  const groups = (await listGroups(container, scope, filter, em)).filter(
    (group) => onlyGroupIds === null || onlyGroupIds.has(group.id),
  )
  const subjects = new Map<string, ScopeSubject>()
  for (const group of groups) {
    for (const personId of await participantsOf(container, scope, group.id, today, em)) {
      const subject = subjects.get(personId) ?? { personId, groups: [] }
      subject.groups.push({ id: group.id, name: group.name })
      subjects.set(personId, subject)
    }
  }
  return subjects
}

/** The published versions of a document, oldest first. */
export function versionsOf(em: EntityManager, scope: DocumentsScope, documentId: string) {
  return em.find(ClubDocumentVersion, { ...scope, documentId }, { orderBy: { number: 'asc' } })
}

export type StatusRow = {
  personId: string
  displayName: string | null
  groups: Array<{ id: string; name: string }>
  state: SubjectState
  confirmationId: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  channel: string | null
  versionNumber: number | null
}

/**
 * The status of every subject in scope, by display name. A document that does not ask today (a draft, archived, or past
 * `valid_until`) still lists its subjects and who confirmed; nobody reads `no_confirmer` there. `onlyGroupIds` narrows
 * the subjects to the participants of those groups (a coordinator's or coach's reach, or one group's page).
 */
export async function documentStatus(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  document: ClubDocument,
  today: CalendarDate,
  onlyGroupIds: ReadonlySet<string> | null = null,
): Promise<StatusRow[]> {
  const subjects = await subjectsInScope(container, scope, document, today, em, onlyGroupIds)
  const personIds = [...subjects.keys()]
  if (personIds.length === 0) return []
  const versions = await versionsOf(em, scope, document.id)
  const floor = askingFloor(versions)
  const confirmations = await em.find(
    ClubDocumentConfirmation,
    { ...scope, documentId: document.id, subjectPersonId: { $in: personIds } },
    { orderBy: { confirmedAt: 'asc' } },
  )
  const bySubject = new Map<string, ClubDocumentConfirmation[]>()
  for (const row of confirmations)
    bySubject.set(row.subjectPersonId, [...(bySubject.get(row.subjectPersonId) ?? []), row])
  const persons = await findPersons(container, scope, personIds, em)
  const guardians = await activeGuardians(container, scope, personIds, today, em)
  const current = new Map(personIds.map((id) => [id, currentConfirmation(bySubject.get(id) ?? [], floor)]))
  const confirmerIds = [...new Set([...current.values()].flatMap((row) => (row?.byPersonId ? [row.byPersonId] : [])))]
  const confirmers = await findPersons(container, scope, confirmerIds, em)
  const asking = isAsking({ status: document.status, validUntil: document.validUntil ?? null }, today)
  const rows: StatusRow[] = personIds.map((personId) => {
    const person = persons.get(personId)
    const row = current.get(personId) ?? null
    const confirmerCount = confirmersOf(
      { personId, birthDate: person?.birthDate ?? null },
      guardians.get(personId) ?? [],
      today,
    ).length
    const state = subjectState(row !== null, asking ? confirmerCount : 1)
    return {
      personId,
      displayName: displayName(person),
      groups: subjects.get(personId)?.groups ?? [],
      state,
      confirmationId: row?.id ?? null,
      confirmedAt: row?.confirmedAt.toISOString() ?? null,
      confirmedByName: row?.byPersonId ? displayName(confirmers.get(row.byPersonId)) : null,
      channel: row?.channel ?? null,
      versionNumber: row?.versionNumber ?? null,
    }
  })
  return rows.sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? '', 'pl'))
}

/** The confirmers of the missing subjects (each person once), for the reminder at publish and the preview. */
export function missingConfirmers(
  rows: readonly StatusRow[],
  persons: ReadonlyMap<string, { birthDate: string | null }>,
  guardians: ReadonlyMap<string, readonly string[]>,
  today: CalendarDate,
): Map<string, string[]> {
  const byConfirmer = new Map<string, string[]>()
  for (const row of rows) {
    if (row.state !== 'missing') continue
    const confirmers = confirmersOf(
      { personId: row.personId, birthDate: persons.get(row.personId)?.birthDate ?? null },
      guardians.get(row.personId) ?? [],
      today,
    )
    for (const id of confirmers) byConfirmer.set(id, [...(byConfirmer.get(id) ?? []), row.personId])
  }
  return byConfirmer
}
