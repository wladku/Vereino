// The joined counter (family invitations after the import spec phase 2: REQ-FI04, DD-FI06; Ask First approved by the
// owner on #1756, 2026-12-21; #1847): for each group in the caller's reach — the club administrator's whole club, a
// coach's groups, a coordinator's sections, as the pending list — how many families (participants) have joined, are
// invited, were not invited yet or have no e-mail. Reads the participants, their active guardians, the persons
// (decrypted in memory only for the e-mail check) and the accounts in a few queries, and counts with the pure
// `familiesJoinedSummary`. Counts only: no name, e-mail or phone leaves this service.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { AccountState } from '@vereino/core'
import type { ClubCoreDirectory } from '../../club_core/services/directory'
import { accountStates } from '@/modules/foundation'
import { Guardianship, Person } from '../data/entities'
import type { BulkSelection } from '../lib/bulk-invitations'
import {
  familiesJoinedSummary,
  type FamiliesJoinedRow,
  type FamilyContact,
  type GroupFamily,
  type SummaryGroup,
} from '../lib/families-joined'
import type { ShareReach } from '../lib/invitation-links'
import { selectedRows } from './bulk-invitations'
import { clubToday, type ClubScope } from './club-clock'
import { personActive } from './invitation-links'

/** DI token of `club_core`'s directory (`CLUB_CORE_DIRECTORY` in `club_core/di.ts`), for the section names. */
const CLUB_CORE_DIRECTORY = 'clubCoreDirectory'

async function sectionNamesOf(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0 || !container.hasRegistration(CLUB_CORE_DIRECTORY)) return new Map()
  const sections = await container.resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY).findSections(scope, ids, em)
  return new Map([...sections.values()].map((section) => [section.id, section.name]))
}

/**
 * The counter rows of the selection (a group, a section, or the whole reach) for the caller's reach, read on a fresh
 * EntityManager in the club's scope. A group or section of another club or outside the reach reads no row (D-034).
 */
export async function familiesJoinedFor(
  container: AwilixContainer,
  scope: ClubScope,
  reach: ShareReach,
  selection: BulkSelection,
  now: Date = new Date(),
): Promise<FamiliesJoinedRow[]> {
  if (reach.kind === 'none') return []
  const em = container.resolve<EntityManager>('em').fork()
  const today = await clubToday(container, scope, now, em)
  const rows = await selectedRows(container, em, scope, reach, selection, today)
  if (rows.length === 0) return []
  const participantIds = [...new Set(rows.map((row) => row.personId))]
  const guardianships = await em.find(
    Guardianship,
    {
      ...scope,
      wardPersonId: { $in: participantIds },
      deletedAt: null,
      validFrom: { $lte: today },
      $or: [{ validTo: null }, { validTo: { $gte: today } }],
    },
    { fields: ['id', 'guardianPersonId', 'wardPersonId'] },
  )
  const guardianIds = [...new Set(guardianships.map((row) => row.guardianPersonId))]
  // E-mails are encrypted at rest (`encryption.ts`): read them decrypted, in memory only, to tell "no e-mail".
  const persons = await findWithDecryption(
    em,
    Person,
    { ...scope, id: { $in: [...new Set([...participantIds, ...guardianIds])] }, deletedAt: null },
    {},
    scope,
  )
  const byId = new Map(persons.map((person) => [person.id, person]))
  const states = await accountStates(
    container,
    scope,
    persons.flatMap((person) => (person.userId ? [person.userId] : [])),
    em,
  )
  const contactOf = (person: Person): FamilyContact => {
    // A link to a user the club no longer reads counts like a blocked account: never joined, never to invite.
    const state: AccountState = person.userId ? (states.get(person.userId)?.state ?? 'blocked') : 'none'
    return { email: person.email ?? null, accountState: state }
  }
  const contactsOf = (participantId: string): FamilyContact[] => {
    const guardians = guardianships
      .filter((row) => row.wardPersonId === participantId)
      .map((row) => byId.get(row.guardianPersonId) ?? null)
      .filter((person): person is Person => personActive(person, today))
    if (guardians.length > 0) return [...new Map(guardians.map((g) => [g.id, contactOf(g)])).values()]
    // A participant without an active guardian (an adult) counts by the own account (DD-FI06).
    const participant = byId.get(participantId)
    return participant ? [contactOf(participant)] : []
  }

  const families: GroupFamily[] = []
  for (const row of rows) {
    if (!personActive(byId.get(row.personId) ?? null, today)) continue
    families.push({ groupId: row.groupId, personId: row.personId, contacts: contactsOf(row.personId) })
  }
  const sections = await sectionNamesOf(container, em, scope, [...new Set(rows.map((row) => row.sectionId))])
  const groups = new Map<string, SummaryGroup>()
  for (const row of rows) {
    if (groups.has(row.groupId)) continue
    groups.set(row.groupId, {
      groupId: row.groupId,
      groupName: row.groupName,
      sectionId: row.sectionId,
      sectionName: sections.get(row.sectionId) ?? null,
    })
  }
  return familiesJoinedSummary([...groups.values()], families)
}
