// How the families of a club activated their accounts (gap analysis round 3, P27; owner decision 2026-12-27 on #2050):
// the reads behind the shell-only `people invitations status`. The contacts are those of the joined counter (DD-FI06):
// for every current participant of a group in the club, the active guardians, or the participant without one. Each
// contact counts once (a guardian of two children too), by `invitationStatusCounts`. Reads ids, account facts and link
// columns only, in the one club's scope; nothing is decrypted and no name, e-mail or id leaves this service.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { accountStates, usersWithLiveSetupLink } from '@/modules/foundation'
import { Guardianship, InvitationLink, Person } from '../data/entities'
import { invitationStatusCounts, type InvitationStatusCounts, type StatusContact } from '../lib/invitation-status'
import { selectedRows } from './bulk-invitations'
import { clubToday, type ClubScope } from './club-clock'
import { personActive } from './invitation-links'

/** The counts of the club `scope` at `now`, read on a fresh EntityManager. */
export async function invitationStatusOfClub(
  container: AwilixContainer,
  scope: ClubScope,
  now: Date = new Date(),
): Promise<InvitationStatusCounts> {
  const em = container.resolve<EntityManager>('em').fork()
  const today = await clubToday(container, scope, now, em)
  const rows = await selectedRows(container, em, scope, { kind: 'club' }, {}, today)
  const participantIds = [...new Set(rows.map((row) => row.personId))]
  if (participantIds.length === 0) return invitationStatusCounts([], now)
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
  const persons = await em.find(
    Person,
    {
      ...scope,
      id: { $in: [...new Set([...participantIds, ...guardianships.map((row) => row.guardianPersonId)])] },
      deletedAt: null,
    },
    { fields: ['id', 'userId', 'deletedAt', 'anonymizedAt', 'leftOn'] },
  )
  type ContactPerson = (typeof persons)[number]
  const byId = new Map(persons.map((person) => [person.id, person]))
  const active = (id: string): ContactPerson | null => {
    const person = byId.get(id) ?? null
    return personActive(person, today) ? person : null
  }
  const contacts = new Map<string, ContactPerson>()
  for (const participantId of participantIds) {
    const participant = active(participantId)
    if (!participant) continue
    const guardians = guardianships
      .filter((row) => row.wardPersonId === participantId)
      .flatMap((row) => active(row.guardianPersonId) ?? [])
    // A participant without an active guardian (an adult) counts by the own account (DD-FI06).
    for (const person of guardians.length > 0 ? guardians : [participant]) contacts.set(person.id, person)
  }
  const withAccount = [...contacts.values()].filter(
    (person): person is ContactPerson & { userId: string } => !!person.userId,
  )
  if (withAccount.length === 0) return invitationStatusCounts([], now)
  const userIds = withAccount.map((person) => person.userId)
  const [states, liveSetup, links] = await Promise.all([
    accountStates(container, scope, userIds, em),
    usersWithLiveSetupLink(em, scope, userIds, now),
    em.find(
      InvitationLink,
      { ...scope, personId: { $in: withAccount.map((person) => person.id) }, deletedAt: null },
      { fields: ['id', 'personId', 'createdByUserId', 'usedCount', 'lastUsedAt', 'expiresAt', 'revokedAt'] },
    ),
  ])
  const statusContacts: StatusContact[] = withAccount.map((person) => ({
    // A link to a user the club no longer reads counts like a blocked account: not followed.
    accountState: states.get(person.userId)?.state ?? 'blocked',
    links: links
      .filter((link) => link.personId === person.id)
      .map((link) => ({
        createdByUserId: link.createdByUserId ?? null,
        usedCount: link.usedCount,
        lastUsedAt: link.lastUsedAt ?? null,
        expiresAt: link.expiresAt,
        revokedAt: link.revokedAt ?? null,
      })),
    liveSetupLink: liveSetup.has(person.userId),
  }))
  return invitationStatusCounts(statusContacts, now)
}
