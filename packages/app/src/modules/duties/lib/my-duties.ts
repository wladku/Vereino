// The caller's duties across the club (volunteer duty spec M-D2, M-D3, REQ-VD10, phase 2 deliverable `GET
// /api/duties/my`; #1127): the groups and sections of the caller and their wards come from their memberships over the
// next 30 days; a slot is the caller's to take when, on its session's date, the caller is an adult participant of the
// slot's audience or a ward of theirs is a minor participant of it (vocabulary *Eligible*). Each slot is checked once,
// so a guardian of two eligible groups sees it once. A slot on a club event as a whole is the caller's through any
// planned part whose group they (or a minor ward) participate in (REQ-VD16, #1164). Pure; the service reads the facts
// through the contracts.
import { isAdultOn, type CalendarDate } from '@vereino/core'
import type { Audience } from './rules'

/** The window of `/club/duties` and the Today tile: the next 30 days. */
export const MY_DUTIES_DAYS = 30
export const MY_PAGE_SIZE_DEFAULT = 20
export const MY_PAGE_SIZE_MAX = 50

export type Membership = {
  personId: string
  groupId: string
  role: string
  validFrom: CalendarDate
  validTo: CalendarDate | null
}

export type CircleFacts = {
  callerId: string
  /** The caller's wards (their active guardianships). */
  wardIds: readonly string[]
  memberships: readonly Membership[]
  /** Birth dates of the caller and the wards; an unknown one counts as an adult (as the session's audience does). */
  birthDates: ReadonlyMap<string, string | null>
  /** The section of each live group. */
  sectionOfGroup: ReadonlyMap<string, string>
}

export type SlotPlace = { audience: Audience; groupId: string; sectionId: string; date: CalendarDate }

function activeOn(membership: Membership, date: CalendarDate): boolean {
  return membership.validFrom <= date && (membership.validTo === null || membership.validTo >= date)
}

function adultOn(facts: CircleFacts, personId: string, date: CalendarDate): boolean {
  const birthDate = facts.birthDates.get(personId)
  return !birthDate || isAdultOn(birthDate, date)
}

/** The groups and sections the caller or a ward participates in somewhere in the window (the slots' prefilter). */
export function circleReach(facts: CircleFacts): { groupIds: string[]; sectionIds: string[] } {
  const groupIds = new Set<string>()
  for (const membership of facts.memberships) {
    if (membership.role === 'participant' && facts.sectionOfGroup.has(membership.groupId)) {
      groupIds.add(membership.groupId)
    }
  }
  const sectionIds = new Set([...groupIds].map((groupId) => facts.sectionOfGroup.get(groupId) as string))
  return { groupIds: [...groupIds], sectionIds: [...sectionIds] }
}

/** Whether the caller may take a slot on its session's date (adult participant, or guardian of a minor participant). */
export function eligibleFor(facts: CircleFacts, slot: SlotPlace): boolean {
  const inAudience = (groupId: string) =>
    slot.audience === 'group' ? groupId === slot.groupId : facts.sectionOfGroup.get(groupId) === slot.sectionId
  const wards = new Set(facts.wardIds)
  return facts.memberships.some((membership) => {
    if (membership.role !== 'participant' || !activeOn(membership, slot.date) || !inAudience(membership.groupId)) {
      return false
    }
    if (membership.personId === facts.callerId) return adultOn(facts, membership.personId, slot.date)
    return wards.has(membership.personId) && !adultOn(facts, membership.personId, slot.date)
  })
}

export type EventPart = { groupId: string; sectionId: string; status: string; occurrenceDate: CalendarDate }

/**
 * The part session a slot on a club event as a whole is the caller's through (REQ-VD16: the people of every planned
 * part's group on that part's date): the first planned part whose group the caller participates in as an adult or a
 * ward of theirs as a minor; null when none is. `/club/duties` links the slot to that part's session page (#1164).
 */
export function eventPartFor<T extends EventPart>(facts: CircleFacts, parts: readonly T[]): T | null {
  return (
    parts.find(
      (part) =>
        part.status === 'planned' &&
        eligibleFor(facts, {
          audience: 'group',
          groupId: part.groupId,
          sectionId: part.sectionId,
          date: part.occurrenceDate,
        }),
    ) ?? null
  )
}

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number; totalPages: number }

/** One page of `items` (engineering standards S6.4); a page past the end is empty. */
export function pageOf<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const start = (page - 1) * pageSize
  return { items: items.slice(start, start + pageSize), total, page, pageSize, totalPages }
}
