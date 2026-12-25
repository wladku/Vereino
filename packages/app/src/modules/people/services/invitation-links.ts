// Personal invitation links (personal invitation link spec REQ-IL01…REQ-IL05, IL-D01…IL-D05; foundation P-10, DD-35;
// #868). A staff member takes a link for a person whose account is still invited (`people.persons.share_invitation`);
// the guardian opens `/club/i/[token]` on the club's address, sees only the club, and starts the platform's own
// password setup from it.
//
// System scope (Q-IL05, approved by the owner on 2026-11-26 on #868; recorded in `AGENTS.md`): `inspectInvitationLink`
// and `startInvitationLink` run the one read-only, index-backed lookup of `people_invitation_links.token_hash`
// (`TokenLinkService.inspect` / `redeem`) and narrow every further query at once to the tenant and organization of the
// found link. Nothing here logs, audits or stores the raw token.
import { raw } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { getSecurityEmailBaseUrl } from '@open-mercato/shared/lib/url'
import { clubOrigin, type CalendarDate, type VocabularyId } from '@vereino/core'
import {
  accountView,
  endPasswordSetupLinks,
  messageVocabulary,
  passwordSetupLink,
  type TokenLinkService,
} from '@/modules/foundation'
import { Guardianship, InvitationLink, Person, RoleAssignment } from '../data/entities'
import {
  groupInReach,
  invitationLinkPath,
  invitationLinkProblem,
  pendingListReads,
  shareActingRole,
  type InvitationLinkProblem,
  type ShareReach,
  type ShareSubject,
  type WardGroup,
} from '../lib/invitation-links'
import { createContactResolver } from './audience'
import { clubToday, type ClubScope } from './club-clock'
import { membershipContribution, type ParticipantGroup } from './membership-contribution'

/** DI token of the `people_invitation_links` link service (`di.ts`). */
export const PEOPLE_INVITATION_LINKS = 'people.invitationLinks'

export type InvitationLinkService = TokenLinkService<InvitationLink>

export function invitationLinkService(container: AwilixContainer): InvitationLinkService {
  return container.resolve<InvitationLinkService>(PEOPLE_INVITATION_LINKS)
}

/** The club's name and the base of its links: its address when it has one (many clubs spec REQ-M03), else `APP_URL`. */
export async function clubOfScope(
  container: AwilixContainer,
  scope: ClubScope,
  em?: EntityManager,
): Promise<{ name: string; baseUrl: string }> {
  const club = await createContactResolver().club({ container, ...scope, scope: [], em })
  return { name: club.name, baseUrl: clubOrigin(club.publicSlug, process.env) ?? getSecurityEmailBaseUrl(undefined) }
}

/** The absolute URL of a link on the club's address. */
export function invitationLinkUrl(baseUrl: string, rawToken: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${invitationLinkPath(rawToken)}`
}

/**
 * Issues a new link of the person in `em`'s transaction and revokes every earlier unrevoked one (REQ-IL05: only the
 * newest works). When a revoked link had already been started, the password-setup link started from it ends too
 * (#1054), so the old link's activation does not outlive it. Returns the raw token once, for the issuing response only.
 */
export async function issueInvitationLink(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  subject: { personId: string; userId: string; createdByUserId: string | null },
  now: Date = new Date(),
): Promise<{ rawToken: string; expiresAt: Date }> {
  const earlier = { ...scope, personId: subject.personId, revokedAt: null, deletedAt: null }
  const started = await em.count(InvitationLink, { ...earlier, usedCount: { $gt: 0 } })
  await em.nativeUpdate(InvitationLink, earlier, { revokedAt: now, updatedAt: now })
  if (started > 0) await endPasswordSetupLinks(em, scope, subject.userId, now)
  const issued = await invitationLinkService(container).issue(em, subject, scope)
  return { rawToken: issued.rawToken, expiresAt: issued.link.expiresAt }
}

/**
 * What a guardian's account reaches from `today` on, for the share scope (IL-D03): the active wards read from the
 * guardian's guardianships not ended by `today` (current or starting later), each with the live participant groups of
 * its memberships not ended by `today` (none when the ward is in no group, or when `groups` is not enabled), the
 * guardian's own such groups, and whether the guardian holds a staff role (`hasStaffRole`, by the same rule). The
 * account reaches what starts later too, so it counts for the share scope from the start.
 */
export async function shareSubjectOf(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  guardianPersonId: string,
  today: CalendarDate,
): Promise<ShareSubject> {
  const guardianships = await em.find(
    Guardianship,
    {
      ...scope,
      guardianPersonId,
      deletedAt: null,
      $or: [{ validTo: null }, { validTo: { $gte: today } }],
    },
    { fields: ['id', 'wardPersonId'] },
  )
  const linkedIds = [...new Set(guardianships.map((row) => row.wardPersonId))]
  const wardPersons =
    linkedIds.length === 0
      ? []
      : await em.find(
          Person,
          { ...scope, id: { $in: linkedIds }, deletedAt: null },
          { fields: ['id', 'deletedAt', 'anonymizedAt', 'leftOn'] },
        )
  const wardIds = wardPersons.filter((ward) => personActive(ward, today)).map((ward) => ward.id)
  const contribution = membershipContribution(container)
  const rows = contribution
    ? await contribution.participantGroups(
        em,
        scope,
        { personIds: [...wardIds, guardianPersonId], includeLater: true },
        today,
      )
    : []
  const groupsOf = (personId: string): WardGroup[] =>
    rows.filter((row) => row.personId === personId).map((row) => ({ groupId: row.groupId, sectionId: row.sectionId }))
  return {
    wards: wardIds.map((personId) => ({ personId, groups: groupsOf(personId) })),
    ownGroups: groupsOf(guardianPersonId),
    hasStaffRole: await hasStaffRole(em, scope, guardianPersonId, today),
  }
}

/**
 * Whether the person holds a staff role (any role assignment: club administrator, coordinator, coach, facility
 * operator, treasurer) that has not ended by `today` — current or starting later. A coach or coordinator never takes a
 * link for such a person: activating the account would hand over that role (`shareActingRole`, `shareSubjectOf`).
 */
export async function hasStaffRole(
  em: EntityManager,
  scope: ClubScope,
  personId: string,
  today: CalendarDate,
): Promise<boolean> {
  const count = await em.count(RoleAssignment, {
    ...scope,
    personId,
    deletedAt: null,
    $or: [{ validTo: null }, { validTo: { $gte: today } }],
  })
  return count > 0
}

/** A person is reachable while not deleted, not anonymized and not past their last day. */
export function personActive(
  person: Pick<Person, 'deletedAt' | 'anonymizedAt' | 'leftOn'> | null,
  today: CalendarDate,
): boolean {
  if (!person || person.deletedAt || person.anonymizedAt) return false
  return !person.leftOn || person.leftOn > today
}

export type InvitationLinkPage =
  | { state: 'valid'; club: { name: string } }
  | { state: 'invalid'; problem: InvitationLinkProblem; club: { name: string } | null }

type InspectedLink = {
  page: InvitationLinkPage
  link: InvitationLink | null
}

async function inspect(container: AwilixContainer, rawToken: string, now: Date): Promise<InspectedLink> {
  const em = container.resolve<EntityManager>('em').fork()
  const inspected = await invitationLinkService(container).inspect(em, rawToken)
  if (!inspected) {
    return { page: { state: 'invalid', problem: 'unknown', club: null }, link: null }
  }
  const { link } = inspected.view
  const scope = { tenantId: inspected.view.tenantId, organizationId: inspected.view.organizationId }
  const [club, today, person, account] = await Promise.all([
    clubOfScope(container, scope, em),
    clubToday(container, scope, now, em),
    em.findOne(Person, { id: link.personId, ...scope }, { fields: ['id', 'deletedAt', 'anonymizedAt', 'leftOn'] }),
    accountView(container, scope, link.userId, em),
  ])
  const problem = invitationLinkProblem({
    found: true,
    expired: inspected.state !== 'active',
    revoked: Boolean(link.revokedAt),
    personActive: personActive(person, today) && person?.id === link.personId,
    accountState: account.state,
  })
  const clubName = { name: club.name }
  return {
    page: problem ? { state: 'invalid', problem, club: clubName } : { state: 'valid', club: clubName },
    link,
  }
}

/**
 * What the guardian's page shows (REQ-IL03, REQ-IL04): the club and the next step for a valid link; for any other the
 * club when the link is known and nothing else. Never anything about the person. Spends nothing (a chat app's link
 * preview opens it harmlessly).
 */
export async function inspectInvitationLink(
  container: AwilixContainer,
  rawToken: string,
  now: Date = new Date(),
): Promise<InvitationLinkPage & { vocabulary: VocabularyId | null }> {
  const { page, link } = await inspect(container, rawToken, now)
  // The page speaks the club's words once the link names its club (section vocabulary spec REQ-SV08, #1683); read in
  // the link's own scope, after the Q-IL05 lookup narrowed to it.
  const vocabulary = link
    ? await messageVocabulary(
        container,
        { tenantId: link.tenantId, organizationId: link.organizationId },
        { club: true },
      )
    : null
  return { ...page, vocabulary }
}

/**
 * Starts the activation from a valid link (REQ-IL03): counts the use, and returns the platform's password-setup URL on
 * the club's address. Null for any invalid link (the route answers 410 with one code for every cause).
 */
export async function startInvitationLink(
  container: AwilixContainer,
  rawToken: string,
  now: Date = new Date(),
): Promise<{ url: string } | null> {
  const { page, link } = await inspect(container, rawToken, now)
  if (page.state !== 'valid' || !link) return null
  const scope = { tenantId: link.tenantId, organizationId: link.organizationId }
  const em = container.resolve<EntityManager>('em').fork()
  try {
    await invitationLinkService(container).redeem(em, rawToken, { scope })
  } catch {
    // Expired between the read and the update: as invalid as any other cause.
    return null
  }
  const { baseUrl } = await clubOfScope(container, scope, em)
  const setup = await passwordSetupLink(container, scope, link.userId, baseUrl)
  return { url: setup.url }
}

// --- Account links (guardian account spec *Reuse and Ownership Map*, DD-GA09; phase 1, #1139) ---
// `account_links` reaches these through the DI service `people.accountLinkContribution` (`di.ts`), never by import.
// `peekInvitationForLink` is a new caller of the Q-IL05 lookup (Q-GA01, applied on #1082, 2026-12-02): it runs only
// on the invitation's own club address, inside `POST /api/account_links/link-requests`, and narrows at once.

/** A valid invitation for a link: its club, link and invited user; ids only. */
export type InvitationForLink = {
  tenantId: string
  organizationId: string
  invitationLinkId: string
  userId: string
  personId: string
}

/** The validity of a known link, as `inspect` reads it (REQ-IL04). */
async function linkValid(
  container: AwilixContainer,
  em: EntityManager,
  link: InvitationLink,
  now: Date,
): Promise<boolean> {
  const scope = { tenantId: link.tenantId, organizationId: link.organizationId }
  const [today, person, account] = await Promise.all([
    clubToday(container, scope, now, em),
    em.findOne(Person, { id: link.personId, ...scope }, { fields: ['id', 'deletedAt', 'anonymizedAt', 'leftOn'] }),
    accountView(container, scope, link.userId, em),
  ])
  const problem = invitationLinkProblem({
    found: true,
    expired: link.expiresAt.getTime() <= now.getTime() || Boolean(link.deletedAt),
    revoked: Boolean(link.revokedAt),
    personActive: personActive(person, today) && person?.id === link.personId,
    accountState: account.state,
  })
  return problem === null
}

/**
 * The invitation behind a raw token while it is valid, for "I already have an account in another club" on
 * `/club/i/[token]`: the Q-IL05 lookup, spending nothing. Null for any invalid or unknown link.
 */
export async function peekInvitationForLink(
  container: AwilixContainer,
  rawToken: string,
  now: Date = new Date(),
): Promise<InvitationForLink | null> {
  const em = container.resolve<EntityManager>('em').fork()
  const inspected = await invitationLinkService(container).inspect(em, rawToken)
  if (!inspected || inspected.state !== 'active') return null
  const { link } = inspected.view
  if (!(await linkValid(container, em, link, now))) return null
  return {
    tenantId: link.tenantId,
    organizationId: link.organizationId,
    invitationLinkId: link.id,
    userId: link.userId,
    personId: link.personId,
  }
}

/** The invitation by its id in its club's scope while it is valid (the link confirmation re-checks it), or null. */
export async function invitationForLink(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  invitationLinkId: string,
  now: Date = new Date(),
): Promise<InvitationForLink | null> {
  const link = await em.findOne(InvitationLink, { id: invitationLinkId, ...scope, deletedAt: null })
  if (!link || !(await linkValid(container, em, link, now))) return null
  return { ...scope, invitationLinkId: link.id, userId: link.userId, personId: link.personId }
}

/**
 * Activates the invited user of a still valid invitation with `passwordHash` (the person's own hash from their first
 * club, copied at the link with the person present; DD-GA06), in `em`'s transaction and the club's scope: the user gets
 * the password, earlier password-setup links stop working and the invitation counts the use. Returns the user id, or
 * null when the invitation is no longer valid or the user was activated meanwhile (nothing written then).
 */
export async function activateInvitedUserForLink(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  invitationLinkId: string,
  passwordHash: string,
  now: Date = new Date(),
): Promise<string | null> {
  const invitation = await invitationForLink(container, em, scope, invitationLinkId, now)
  if (!invitation) return null
  const updated = await em.nativeUpdate(
    User,
    { id: invitation.userId, ...scope, deletedAt: null, passwordHash: null },
    { passwordHash, updatedAt: now },
  )
  if (updated !== 1) return null
  await endPasswordSetupLinks(em, scope, invitation.userId, now)
  await em.nativeUpdate(
    InvitationLink,
    { id: invitationLinkId, ...scope },
    { usedCount: raw('used_count + 1'), lastUsedAt: now, updatedAt: now },
  )
  return invitation.userId
}

/** The first name of the person linked to `userId` in the club (decrypted in memory), for "Continue as …". */
export async function firstNameOfUser(em: EntityManager, scope: ClubScope, userId: string): Promise<string | null> {
  const person = await findOneWithDecryption(em, Person, { userId, ...scope, deletedAt: null }, {}, scope)
  return person?.firstName ?? null
}

/** DI token of the account-link contribution (`account_links` reads it with `hasRegistration`). */
export const PEOPLE_ACCOUNT_LINK_CONTRIBUTION = 'people.accountLinkContribution'

export type AccountLinkContribution = {
  peekInvitationForLink(rawToken: string): Promise<InvitationForLink | null>
  invitationForLink(em: EntityManager, scope: ClubScope, invitationLinkId: string): Promise<InvitationForLink | null>
  activateInvitedUserForLink(
    em: EntityManager,
    scope: ClubScope,
    invitationLinkId: string,
    passwordHash: string,
  ): Promise<string | null>
  firstNameOfUser(em: EntityManager, scope: ClubScope, userId: string): Promise<string | null>
}

export function createAccountLinkContribution(container: AwilixContainer): AccountLinkContribution {
  return {
    peekInvitationForLink: (rawToken) => peekInvitationForLink(container, rawToken),
    invitationForLink: (em, scope, id) => invitationForLink(container, em, scope, id),
    activateInvitedUserForLink: (em, scope, id, hash) => activateInvitedUserForLink(container, em, scope, id, hash),
    firstNameOfUser: (em, scope, userId) => firstNameOfUser(em, scope, userId),
  }
}

export type PendingFamily = {
  personId: string
  displayName: string
  invitedAt: string | null
  children: { firstName: string; groupName: string }[]
}

/**
 * The guardians with an invited account among the active guardians of the children in `rows` (participant groups
 * already narrowed to the caller's reach), with those children's first names and groups, by guardian name. Names
 * only: no address or phone (spec *Security*).
 */
export async function pendingFamilies(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  rows: readonly ParticipantGroup[],
  today: CalendarDate,
  reach: ShareReach = { kind: 'club' },
): Promise<PendingFamily[]> {
  const wardIds = [...new Set(rows.map((row) => row.personId))]
  if (wardIds.length === 0) return []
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
  if (guardianIds.length === 0) return []
  // Names are encrypted at rest (`encryption.ts`): read them decrypted, in memory only.
  const persons = await findWithDecryption(
    em,
    Person,
    { ...scope, id: { $in: [...new Set([...guardianIds, ...wardIds])] }, deletedAt: null },
    {},
    scope,
  )
  const byId = new Map(persons.map((person) => [person.id, person]))
  const families: PendingFamily[] = []
  for (const guardianId of guardianIds) {
    const guardian = byId.get(guardianId)
    if (!guardian?.userId || !personActive(guardian, today)) continue
    const account = await accountView(container, scope, guardian.userId, em)
    if (account.state !== 'invited') continue
    // Only the families the caller may take a link for (the same rule as `people.persons.share_invitation`).
    if (reach.kind !== 'club') {
      if (!shareActingRole(reach, await shareSubjectOf(container, em, scope, guardian.id, today))) continue
    }
    const wards = new Set(guardianships.filter((row) => row.guardianPersonId === guardianId).map((r) => r.wardPersonId))
    const children = rows
      .filter((row) => wards.has(row.personId) && personActive(byId.get(row.personId) ?? null, today))
      .map((row) => ({ firstName: byId.get(row.personId)?.firstName ?? '', groupName: row.groupName }))
      .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.groupName.localeCompare(b.groupName))
    if (children.length === 0) continue
    families.push({
      personId: guardian.id,
      displayName: `${guardian.firstName} ${guardian.lastName}`.trim(),
      invitedAt: account.invitedAt,
      children,
    })
  }
  return families.sort((a, b) => a.displayName.localeCompare(b.displayName))
}

/**
 * `GET /api/people/invitations/pending` (REQ-IL02): the families with a pending invitation in the caller's reach —
 * every participant group of the reads `pendingListReads` names, kept by `groupInReach`, then their invited guardians.
 * Without `groups` no child is in a group, so the list is empty.
 */
export async function listPendingFamilies(
  container: AwilixContainer,
  scope: ClubScope,
  reach: ShareReach,
  requested: { groupId?: string | null; sectionId?: string | null },
  now: Date = new Date(),
): Promise<PendingFamily[]> {
  const contribution = membershipContribution(container)
  const reads = pendingListReads(reach, requested)
  if (!contribution || reads.length === 0) return []
  const em = container.resolve<EntityManager>('em').fork()
  const today = await clubToday(container, scope, now, em)
  const seen = new Set<string>()
  const rows: ParticipantGroup[] = []
  for (const filter of reads) {
    for (const row of await contribution.participantGroups(em, scope, filter, today)) {
      const key = `${row.personId}:${row.groupId}`
      if (seen.has(key) || !groupInReach(reach, row)) continue
      seen.add(key)
      rows.push(row)
    }
  }
  return pendingFamilies(container, em, scope, rows, today, reach)
}
