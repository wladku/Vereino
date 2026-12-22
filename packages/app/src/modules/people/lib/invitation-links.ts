// Personal invitation links (personal invitation link spec REQ-IL02…REQ-IL05, IL-D03, IL-D04; #868): who may take a
// guardian's link (the share scope), which families a staff member's list shows, and when a link still works. Pure:
// the service reads the grants, the guardianships, the children's and the guardian's groups and the account, and
// decides here.
import type { AccountState, ActingRole, Scope } from '@vereino/core'

/** A link lives 7 days (Q-IL02, owner decision of 2026-11-26): a WhatsApp message is often read days later. */
export const INVITATION_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The lifetime of a link in whole days, as an e-mail names it ("valid for 7 days", #1872): taken from the TTL so the
 * text cannot drift from it; a part of a day counts as none (never promise more than the link lives), at least 1.
 */
export function invitationLinkValidDays(ttlMs: number = INVITATION_LINK_TTL_MS): number {
  return Math.max(1, Math.floor(ttlMs / DAY_MS))
}

/** The guardian's page of a link, on the club's address (`/club/i/[token]`). */
export function invitationLinkPath(rawToken: string): string {
  return `/club/i/${encodeURIComponent(rawToken)}`
}

/** Which persons a staff member may take links for: the whole club, or the families of these groups and sections. */
export type ShareReach =
  { kind: 'club' } | { kind: 'families'; groupIds: readonly string[]; sectionIds: readonly string[] } | { kind: 'none' }

function idsOf(scope: Scope, kind: 'coach' | 'coordinator'): string[] {
  return [...new Set(scope.filter((grant) => grant.kind === kind).flatMap((grant) => grant.ids ?? []))].sort()
}

/**
 * The reach of a staff member's grants (IL-D03): the club administrator reaches the whole club; a coach the families
 * of the groups they coach; a coordinator those of the sections they coordinate; anyone else nobody (fail closed).
 */
export function shareReach(scope: Scope): ShareReach {
  if (scope.some((grant) => grant.kind === 'club_admin')) return { kind: 'club' }
  const groupIds = idsOf(scope, 'coach')
  const sectionIds = idsOf(scope, 'coordinator')
  if (groupIds.length === 0 && sectionIds.length === 0) return { kind: 'none' }
  return { kind: 'families', groupIds, sectionIds }
}

/** A child's live group on the day, as the share scope sees it. */
export type WardGroup = { readonly groupId: string; readonly sectionId: string }

/**
 * Everything the guardian's account reaches once activated, as the share scope weighs it: each active ward of the
 * guardian's active guardianships with that ward's live participant groups on the day (empty when the ward is in no
 * group), the guardian's own live participant groups, and whether the guardian holds a staff role (current or future).
 */
export type ShareSubject = {
  readonly wards: readonly { readonly personId: string; readonly groups: readonly WardGroup[] }[]
  readonly ownGroups: readonly WardGroup[]
  readonly hasStaffRole: boolean
}

/**
 * The acting role under which the reach covers a guardian, or null (404, as an unknown id: IL-D04, D-034). The
 * administrator covers any person of the club. A coach or coordinator covers a guardian only when the guardian holds
 * no staff role and no participant membership of their own, has at least one active ward, and **every** active ward is
 * in at least one live group and all of that ward's groups are coached groups or groups of coordinated sections — the
 * link activates the whole account, so everything it reaches must lie in the caller's own reach. The coach's grant is
 * named when any ward group is covered through a coached group, as the narrower one.
 */
export function shareActingRole(reach: ShareReach, subject: ShareSubject): ActingRole | null {
  if (reach.kind === 'club') return 'club_admin'
  if (reach.kind === 'none' || subject.hasStaffRole || subject.ownGroups.length > 0) return null
  const { wards } = subject
  if (wards.length === 0 || wards.some((ward) => ward.groups.length === 0)) return null
  const groups = wards.flatMap((ward) => ward.groups)
  const byGroup = (group: WardGroup) => reach.groupIds.includes(group.groupId)
  const bySection = (group: WardGroup) => reach.sectionIds.includes(group.sectionId)
  if (!groups.every((group) => byGroup(group) || bySection(group))) return null
  return groups.some(byGroup) ? 'coach' : 'coordinator'
}

/**
 * The participant-group reads behind a caller's list (their rows are unioned, then kept by `groupInReach`): the club
 * administrator reads the requested group or section, or the whole club; a coach or coordinator reads the requested
 * group or section, or else their coached groups and their coordinated sections. Nothing for no reach.
 */
export function pendingListReads(
  reach: ShareReach,
  requested: { groupId?: string | null; sectionId?: string | null },
): { groupIds?: string[]; sectionIds?: string[] }[] {
  if (reach.kind === 'none') return []
  const narrowed = {
    ...(requested.groupId ? { groupIds: [requested.groupId] } : {}),
    ...(requested.sectionId ? { sectionIds: [requested.sectionId] } : {}),
  }
  if (reach.kind === 'club' || requested.groupId || requested.sectionId) return [narrowed]
  return [
    ...(reach.groupIds.length > 0 ? [{ groupIds: [...reach.groupIds] }] : []),
    ...(reach.sectionIds.length > 0 ? [{ sectionIds: [...reach.sectionIds] }] : []),
  ]
}

/** Whether a participant group row lies in the reach (the list's union of coached groups and coordinated sections). */
export function groupInReach(reach: ShareReach, group: WardGroup): boolean {
  if (reach.kind === 'club') return true
  if (reach.kind === 'none') return false
  return reach.groupIds.includes(group.groupId) || reach.sectionIds.includes(group.sectionId)
}

/** Why a link does not work; the page and the start route answer the same for each (REQ-IL04). */
export type InvitationLinkProblem = 'unknown' | 'expired' | 'revoked' | 'used' | 'person_gone'

/**
 * Whether a link still activates the account, or why not: unknown (no such token), revoked by a newer link or a
 * departure, expired, the account no longer invited (already activated, blocked or closed: `used`), or the person gone
 * (deleted, departed or anonymized).
 */
export function invitationLinkProblem(input: {
  found: boolean
  expired: boolean
  revoked: boolean
  personActive: boolean
  accountState: AccountState
}): InvitationLinkProblem | null {
  if (!input.found) return 'unknown'
  if (input.revoked) return 'revoked'
  if (input.expired) return 'expired'
  if (!input.personActive) return 'person_gone'
  if (input.accountState !== 'invited') return 'used'
  return null
}
