// Bulk family invitation (family invitations after the import spec, phase 1: REQ-FI01, REQ-FI02, DD-FI02, DD-FI03;
// #1846). Pure: the service reads the guardians of the children in the selected groups, their accounts and the logins
// already taken, and decides here which category each guardian falls into, what the preview shows and which of the
// ids a send names are invited.
import { z } from 'zod'
import { accountAgePolicy, type AccountState, type CalendarDate, type Scope } from '@vereino/core'
import type { ShareReach } from './invitation-links'

/** At most this many person ids per send (DD-FI03): each one sends an e-mail synchronously. */
export const BULK_INVITATION_CHUNK = 50

/** Every guardian falls into exactly one of these, decided in this order (spec *Proposed Solution* 1). */
export const BULK_CATEGORIES = [
  'joined',
  'invited',
  'blocked',
  'no_email',
  'no_birth_date',
  'below_age',
  'shared_email',
  'to_invite',
] as const

export type BulkCategory = (typeof BULK_CATEGORIES)[number]

/** The key of a category in the answer's `counts` and `items`. */
export const BULK_CATEGORY_KEYS = {
  to_invite: 'toInvite',
  invited: 'invited',
  joined: 'joined',
  blocked: 'blocked',
  no_email: 'noEmail',
  no_birth_date: 'noBirthDate',
  below_age: 'belowAge',
  shared_email: 'sharedEmail',
} as const satisfies Record<BulkCategory, string>

export type BulkCategoryKey = (typeof BULK_CATEGORY_KEYS)[BulkCategory]

/** A child of a guardian as the preview names it: the first name and the group only. */
export type BulkChild = { firstName: string; groupName: string }

/** One guardian of the plan, as the service read it (the contact e-mail decrypted in memory, never answered). */
export type BulkGuardian = {
  personId: string
  displayName: string
  /** `people_persons.email`; null or invalid reads as no e-mail. */
  email: string | null
  birthDate: CalendarDate | null
  /** `none` when the person has no account (`user_id` null). */
  accountState: AccountState
  /** Whether `people_persons.user_id` is set: a linked user the club cannot read (deleted) can still not be invited. */
  linked: boolean
  children: readonly BulkChild[]
}

export type PlannedGuardian = BulkGuardian & { category: BulkCategory; login: string | null }

const loginSchema = z.email().max(320)

/** The login an e-mail would become: trimmed and lower-cased; null when it is no valid address. */
export function normalizedLogin(email: string | null | undefined): string | null {
  const trimmed = email?.trim().toLowerCase() ?? ''
  if (!trimmed) return null
  return loginSchema.safeParse(trimmed).success ? trimmed : null
}

/** Guardians by name, then by id, so a shared e-mail always goes to the same one (spec *Proposed Solution* 1.7). */
export function compareGuardians(a: Pick<BulkGuardian, 'displayName' | 'personId'>, b: typeof a): number {
  return a.displayName.localeCompare(b.displayName) || (a.personId < b.personId ? -1 : a.personId > b.personId ? 1 : 0)
}

function accountCategory(guardian: BulkGuardian): BulkCategory | null {
  if (guardian.accountState === 'active') return 'joined'
  if (guardian.accountState === 'invited') return 'invited'
  // A blocked account, or a link to a user the club no longer reads: never invited again from here.
  if (guardian.accountState === 'blocked' || guardian.linked) return 'blocked'
  return null
}

/**
 * The category of every guardian (spec *Proposed Solution* 1), by name: an account decides first (joined, invited,
 * blocked); without one, no valid e-mail, no birth date and an age below the club's threshold block the invitation; an
 * e-mail that a guardian sorting earlier also uses, or that is already a login in the club (`takenLogins`, lower-case),
 * is `shared_email`; everyone else is `to_invite`.
 */
export function bulkInvitationPlan(input: {
  guardians: readonly BulkGuardian[]
  takenLogins: ReadonlySet<string>
  threshold: number
  today: CalendarDate
}): PlannedGuardian[] {
  const claimed = new Set<string>()
  return [...input.guardians].sort(compareGuardians).map((guardian) => {
    const login = normalizedLogin(guardian.email)
    const category = ((): BulkCategory => {
      const byAccount = accountCategory(guardian)
      if (byAccount) return byAccount
      if (!login) return 'no_email'
      if (!guardian.birthDate) return 'no_birth_date'
      const age = accountAgePolicy({ birthDate: guardian.birthDate, threshold: input.threshold, today: input.today })
      if (age === 'below_threshold') return 'below_age'
      if (claimed.has(login) || input.takenLogins.has(login)) return 'shared_email'
      return 'to_invite'
    })()
    // An address is claimed by the first guardian who could use it, invited or not yet.
    if (login && (category === 'to_invite' || category === 'shared_email')) claimed.add(login)
    return { ...guardian, category, login }
  })
}

export type BulkPreviewItem = { personId: string; displayName: string; children: BulkChild[] }

export type BulkPreview = {
  counts: Record<BulkCategoryKey, number>
  /** The names per category; a blocked account is counted only (spec *Proposed Solution* 1.3). */
  items: Record<Exclude<BulkCategoryKey, 'blocked'>, BulkPreviewItem[]>
}

/** The answer of the preview: counts per category and the names, never an e-mail or a phone. */
export function bulkPreview(plan: readonly PlannedGuardian[]): BulkPreview {
  const counts = Object.fromEntries(Object.values(BULK_CATEGORY_KEYS).map((key) => [key, 0])) as BulkPreview['counts']
  const items: BulkPreview['items'] = {
    toInvite: [],
    invited: [],
    joined: [],
    noEmail: [],
    noBirthDate: [],
    belowAge: [],
    sharedEmail: [],
  }
  for (const guardian of plan) {
    const key = BULK_CATEGORY_KEYS[guardian.category]
    counts[key] += 1
    if (key === 'blocked') continue
    items[key].push({
      personId: guardian.personId,
      displayName: guardian.displayName,
      children: guardian.children.map((child) => ({ firstName: child.firstName, groupName: child.groupName })),
    })
  }
  return { counts, items }
}

/** Why an id of a send was not invited: its category now, or `not_in_plan` (unknown, another club, out of reach). */
export const BULK_SKIP_REASONS = [
  'joined',
  'invited',
  'blocked',
  'no_email',
  'no_birth_date',
  'below_age',
  'shared_email',
  'not_in_plan',
] as const satisfies readonly (Exclude<BulkCategory, 'to_invite'> | 'not_in_plan')[]

export type BulkSkipReason = (typeof BULK_SKIP_REASONS)[number]

export type BulkSendSplit = {
  /** The guardians to invite, in the order of the send, each once. */
  invite: PlannedGuardian[]
  skipped: { personId: string; category: BulkSkipReason }[]
}

/**
 * Which of the ids of a send are invited (DD-FI02): only those the fresh plan holds as `to_invite`; any other id is
 * skipped with its category now, or `not_in_plan` when the plan does not hold it. A repeated id counts once.
 */
export function bulkSendSplit(plan: readonly PlannedGuardian[], personIds: readonly string[]): BulkSendSplit {
  const byId = new Map(plan.map((guardian) => [guardian.personId, guardian]))
  const split: BulkSendSplit = { invite: [], skipped: [] }
  for (const personId of new Set(personIds)) {
    const guardian = byId.get(personId)
    if (!guardian) split.skipped.push({ personId, category: 'not_in_plan' })
    else if (guardian.category === 'to_invite') split.invite.push(guardian)
    else split.skipped.push({ personId, category: guardian.category })
  }
  return split
}

/** The ids in sends of at most `size` (the client's loop, DD-FI03). */
export function chunkIds<T>(ids: readonly T[], size: number = BULK_INVITATION_CHUNK): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new RangeError('[internal] chunk size must be a positive integer')
  const chunks: T[][] = []
  for (let start = 0; start < ids.length; start += size) chunks.push(ids.slice(start, start + size))
  return chunks
}

/** The key of the club's bulk invitation lock (DD-FI04): one bulk send at a time per club. */
export function bulkInvitationLockKey(organizationId: string): string {
  return `people:bulk-invite:${organizationId}`
}

/** The children of a guardian among the participant rows, by first name then group. */
export function childrenOf(
  wardIds: ReadonlySet<string>,
  rows: readonly { personId: string; groupName: string }[],
  firstNameOf: (personId: string) => string | null,
): BulkChild[] {
  const children: BulkChild[] = []
  for (const row of rows) {
    if (!wardIds.has(row.personId)) continue
    const firstName = firstNameOf(row.personId)
    if (firstName === null) continue
    children.push({ firstName, groupName: row.groupName })
  }
  return children.sort((a, b) => a.firstName.localeCompare(b.firstName) || a.groupName.localeCompare(b.groupName))
}

/** What a bulk invitation covers: one group, one section, or (neither) the whole club. */
export type BulkSelection = { groupId?: string | null; sectionId?: string | null }

/** The kind of a selection, for the answer and the audit entry (never an id); a group wins over a section. */
export function selectionKind(selection: BulkSelection): 'club' | 'section' | 'group' {
  if (selection.groupId) return 'group'
  if (selection.sectionId) return 'section'
  return 'club'
}

/**
 * Who a caller may invite in bulk (Q-FI01, approved by the owner on #1756, 2026-12-21; #1847): the club administrator
 * the whole club; a coordinator the families of the coordinated sections only (never through a coach grant: a coach
 * does not send, even when the same person also coordinates); anyone else nobody. Each guardian is then checked
 * against IL-D03 (`shareActingRole`) by the service and again by `createPersonAccount`.
 */
export function bulkReach(scope: Scope): ShareReach {
  if (scope.some((grant) => grant.kind === 'club_admin')) return { kind: 'club' }
  const sectionIds = [
    ...new Set(scope.filter((grant) => grant.kind === 'coordinator').flatMap((grant) => grant.ids ?? [])),
  ].sort()
  return sectionIds.length === 0 ? { kind: 'none' } : { kind: 'families', groupIds: [], sectionIds }
}

/**
 * How many guardians of a coordinator's selection IL-D03 left to the club administrator and still wait for an
 * invitation (#1902, finding M6 of the E53/E54 walkthrough): those without an account (`userId` null), each once. A
 * number only — the coordinator never learns who or why. IL-D03 itself is unchanged: the caller passes exactly the
 * guardians `shareActingRole` refused.
 */
export function heldForAdministratorCount(heldBack: readonly { id: string; userId?: string | null }[]): number {
  return new Set(heldBack.filter((guardian) => !guardian.userId).map((guardian) => guardian.id)).size
}
