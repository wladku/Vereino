// Bulk family invitation (family invitations after the import spec phase 1: REQ-FI01, REQ-FI02, Q-FI02, Q-FI03;
// #1846): the plan of a selection — every active guardian, holding an active guardianship today, of an active child who
// is a participant of a selected group — read in a few queries (participant groups, guardianships, persons, users,
// taken logins) and decided by the pure `bulkInvitationPlan`. The club administrator's reach is the whole club; a
// coordinator's (`bulkReach`, Q-FI01, phase 2, #1847) the coordinated sections, keeping only the guardians IL-D03 lets
// the coordinator invite (`shareActingRole`: every active ward in the own sections, no staff role, no own membership).
// No reach reads an empty plan. The preview also counts the guardians IL-D03 left to the administrator who have no
// account yet (`heldForAdministrator`, #1902): a number only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { accountStates, memberInvitationPreview, takenLogins, type MemberInvitationPreview } from '@/modules/foundation'
import { Guardianship, Person } from '../data/entities'
import {
  bulkInvitationPlan,
  childrenOf,
  heldForAdministratorCount,
  normalizedLogin,
  type BulkGuardian,
  type BulkSelection,
  type PlannedGuardian,
} from '../lib/bulk-invitations'
import {
  groupInReach,
  invitationLinkValidDays,
  pendingListReads,
  shareActingRole,
  type ShareReach,
} from '../lib/invitation-links'
import { calendarDateInZone } from '../lib/people-rules'
import { clubSettings, type ClubScope } from './club-clock'
import { clubOfScope, personActive, shareSubjectOf } from './invitation-links'
import { membershipContribution, type ParticipantGroup } from './membership-contribution'

/** The live participant groups of the selection in the reach, each (person, group) once (also the joined counter). */
export async function selectedRows(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  reach: ShareReach,
  selection: BulkSelection,
  today: string,
): Promise<ParticipantGroup[]> {
  const contribution = membershipContribution(container)
  if (!contribution) return []
  const seen = new Set<string>()
  const rows: ParticipantGroup[] = []
  for (const filter of pendingListReads(reach, selection)) {
    for (const row of await contribution.participantGroups(em, scope, filter, today)) {
      const key = `${row.personId}:${row.groupId}`
      if (seen.has(key) || !groupInReach(reach, row)) continue
      seen.add(key)
      rows.push(row)
    }
  }
  return rows
}

/** A plan and the number of guardians of the selection IL-D03 left to the administrator without an account. */
export type BulkInvitationPlanResult = { plan: PlannedGuardian[]; heldForAdministrator: number }

/**
 * The plan of a selection for the caller's reach, read in `em` (the club's scope only). A section or group of another
 * club, or outside the reach, reads no rows and so an empty plan, as the pending list does.
 */
export async function bulkInvitationPlanFor(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  reach: ShareReach,
  selection: BulkSelection,
  now: Date = new Date(),
): Promise<PlannedGuardian[]> {
  return (await bulkInvitationPlanWithHeld(container, em, scope, reach, selection, now)).plan
}

/**
 * The plan of a selection, plus how many guardians of the same selection IL-D03 refused the caller and who have no
 * account yet (#1902). Only the selection's rows in the caller's reach are read, so the count never covers another
 * section or club; for the club administrator it is always 0.
 */
export async function bulkInvitationPlanWithHeld(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  reach: ShareReach,
  selection: BulkSelection,
  now: Date = new Date(),
): Promise<BulkInvitationPlanResult> {
  const empty: BulkInvitationPlanResult = { plan: [], heldForAdministrator: 0 }
  if (reach.kind === 'none') return empty
  const settings = await clubSettings(container, scope, em)
  const today = calendarDateInZone(now, settings.timezone)
  const rows = await selectedRows(container, em, scope, reach, selection, today)
  const wardIds = [...new Set(rows.map((row) => row.personId))]
  if (wardIds.length === 0) return empty
  const guardianships = await em.find(
    Guardianship,
    {
      ...scope,
      wardPersonId: { $in: wardIds },
      deletedAt: null,
      validFrom: { $lte: today },
      $or: [{ validTo: null }, { validTo: { $gte: today } }],
    },
    { fields: ['id', 'guardianPersonId', 'wardPersonId'] },
  )
  const guardianIds = [...new Set(guardianships.map((row) => row.guardianPersonId))]
  if (guardianIds.length === 0) return empty
  // Names and e-mails are encrypted at rest (`encryption.ts`): read them decrypted, in memory only.
  const persons = await findWithDecryption(
    em,
    Person,
    { ...scope, id: { $in: [...new Set([...guardianIds, ...wardIds])] }, deletedAt: null },
    {},
    scope,
  )
  const byId = new Map(persons.map((person) => [person.id, person]))
  const activeFirstName = (personId: string): string | null => {
    const person = byId.get(personId) ?? null
    return personActive(person, today) ? (person?.firstName ?? '') : null
  }

  const candidates: { guardian: Person; children: BulkGuardian['children'] }[] = []
  const heldBack: Person[] = []
  for (const guardianId of guardianIds) {
    const guardian = byId.get(guardianId) ?? null
    if (!guardian || !personActive(guardian, today)) continue
    const wards = new Set(guardianships.filter((row) => row.guardianPersonId === guardianId).map((r) => r.wardPersonId))
    const children = childrenOf(wards, rows, activeFirstName)
    if (children.length === 0) continue
    // A coordinator's plan holds only the guardians the coordinator may invite (IL-D03, AC-FI04).
    if (reach.kind !== 'club') {
      if (!shareActingRole(reach, await shareSubjectOf(container, em, scope, guardian.id, today))) {
        heldBack.push(guardian)
        continue
      }
    }
    candidates.push({ guardian, children })
  }
  const userIds = candidates.flatMap(({ guardian }) => (guardian.userId ? [guardian.userId] : []))
  const states = await accountStates(container, scope, userIds, em)
  const unlinkedLogins = candidates.flatMap(({ guardian }) => {
    const login = guardian.userId ? null : normalizedLogin(guardian.email)
    return login ? [login] : []
  })
  const taken = await takenLogins(container, scope, unlinkedLogins, em)

  const guardians: BulkGuardian[] = candidates.map(({ guardian, children }) => ({
    personId: guardian.id,
    displayName: `${guardian.firstName} ${guardian.lastName}`.trim(),
    email: guardian.email ?? null,
    birthDate: guardian.birthDate ?? null,
    accountState: guardian.userId ? (states.get(guardian.userId)?.state ?? 'none') : 'none',
    linked: Boolean(guardian.userId),
    children,
  }))
  return {
    plan: bulkInvitationPlan({ guardians, takenLogins: taken, threshold: settings.ownAccountMinAge, today }),
    heldForAdministrator: heldForAdministratorCount(heldBack),
  }
}

/** The plan of a selection, with the held-back count, read on a fresh EntityManager (the preview route). */
export function previewBulkInvitationPlan(
  container: AwilixContainer,
  scope: ClubScope,
  reach: ShareReach,
  selection: BulkSelection,
): Promise<BulkInvitationPlanResult> {
  return bulkInvitationPlanWithHeld(container, container.resolve<EntityManager>('em').fork(), scope, reach, selection)
}

/**
 * The invitation e-mail a bulk send delivers (#1899), as the preview before **Send**: the first member invitation
 * (with its 7-day personal link, #2049) in the club's language, from the same copy and sender. A guardian with another preferred language receives
 * it in that language (`localeForPerson`). Reads the club's name and language only; creates no account, link or delivery.
 */
export async function bulkInvitationEmailPreview(
  container: AwilixContainer,
  scope: ClubScope,
): Promise<MemberInvitationPreview> {
  const em = container.resolve<EntityManager>('em').fork()
  const [club, settings] = await Promise.all([clubOfScope(container, scope, em), clubSettings(container, scope, em)])
  return memberInvitationPreview(club.name, settings.defaultLocale, invitationLinkValidDays())
}
