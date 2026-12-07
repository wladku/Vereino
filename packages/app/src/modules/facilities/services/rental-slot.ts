// The checks of a rental slot (facilities spec glossary *Booking (external rental)*, *Slot occupancy*; REQ-013, B-24
// validation; #122), shared by the quote (`POST /api/facilities/rentals/quote`, nothing saved), the staff entry, the
// move and every date of a season series (season rentals spec DD-SR09; #1243). `assessRentalSlots` reads what a window
// of slots on one place needs once — the occupancy of the place family, the online requests on hold, the opening
// hours, the zone rules, the rates, the renter's entry bans and the management agreement — and the pure
// `judgeRentalSlot` (`lib/rental-slot-judge.ts`) judges each slot; `assessRentalSlot` is its one-slot case. The
// commands throw the first issue; the quotes list them all next to the amount and the deadlines. The payment deadline
// follows the management agreement with the place's owner in force on the day of entry (facilities parity spec DD-R10,
// REQ-R07; #284), else the 3-day default. Every read uses the caller's EntityManager, so under the occupancy lock
// (DD-43) the result stands until the commit.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import { EntryBan, Rental, RentalRate, ZoneRule } from '../data/entities'
import { rentalRateShapeOf, zoneRuleShapeOf } from '../data/shapes'
import type { RenterCategory } from '../lib/rates'
import {
  distinctEntries,
  judgeRentalSlot,
  slotsWindow,
  windowChunks,
  type JudgedSlot,
  type SlotJudgement,
  type SlotWindowFacts,
} from '../lib/rental-slot-judge'
import { banActiveOn, type OccupancyEntry, type RentalAgreementTerms, type RenterType } from '../lib/rentals'
import { clubTimeZone, facilityAgreement, openingHours, placePayee, type FacilitiesScope } from './directory'
import { occupancyEntries, placeFamilyIds } from './occupancy'

export type { ConflictView, RentalIssue, RentalIssueCode, RentalWarningCode } from '../lib/rental-slot-judge'

export type SlotInput = {
  placeId: string
  startsAt: Date
  units: number
  renterCategory: RenterCategory
  renterType?: RenterType | null
  renterId?: string | null
  /** The rental being moved, left out of the occupancy check. */
  ignoreIds?: readonly string[]
}

export type SlotAssessment = SlotJudgement

/** The renter of a window read: a registered one is checked against its entry bans. */
export type SlotRenter = Pick<SlotInput, 'renterType' | 'renterId'>

/** The renter's entry bans on the place, its ancestors and its descendants; none for an unregistered renter. */
async function renterBans(
  em: EntityManager,
  scope: FacilitiesScope,
  placeIds: readonly string[],
  renter: SlotRenter,
): Promise<EntryBan[]> {
  if (!renter.renterId || (renter.renterType !== 'institution' && renter.renterType !== 'person')) return []
  return em.find(EntryBan, {
    ...scope,
    deletedAt: null,
    subjectType: renter.renterType,
    subjectId: renter.renterId,
    placeId: { $in: [...placeIds] },
    revokedAt: null,
  })
}

/**
 * True when the registered renter has an entry ban in force on `date` (the club calendar date of the slot) on the
 * place, its ancestors or its descendants; an unregistered renter is never banned by record. Also read by the rental
 * correction that assigns a renter record (#279).
 */
export async function renterBanned(
  container: AwilixContainer,
  em: EntityManager,
  scope: FacilitiesScope,
  input: Pick<SlotInput, 'placeId' | 'renterType' | 'renterId'>,
  date: string,
): Promise<boolean> {
  if (!input.renterId || (input.renterType !== 'institution' && input.renterType !== 'person')) return false
  const placeIds = await placeFamilyIds(container, scope, input.placeId, em)
  const bans = await renterBans(em, scope, placeIds, input)
  return bans.some((ban) =>
    banActiveOn({ startsOn: ban.startsOn, endsOn: ban.endsOn ?? null, revokedAt: ban.revokedAt ?? null }, date),
  )
}

/**
 * The rental terms a rental of the place follows (DD-R10): those of the management agreement in force on `on` with the
 * place's payee institution (the nearest owner up the place tree); null when the place has no owner or the club no
 * agreement with it in force that day.
 */
export async function rentalAgreement(
  container: AwilixContainer,
  em: EntityManager,
  scope: FacilitiesScope,
  placeId: string,
  on: CalendarDate,
): Promise<RentalAgreementTerms | null> {
  const payee = await placePayee(container, scope, placeId, em)
  return payee ? facilityAgreement(container, scope, payee.institutionId, on, em) : null
}

/**
 * Everything the slots of one place and renter are judged against, read once for the window they span: the
 * occupancy of the place family, the online requests on hold there, the opening hours, the zone rules and rates of
 * the place, the renter's bans and the agreement in force today.
 */
async function windowFacts(
  container: AwilixContainer,
  em: EntityManager,
  scope: FacilitiesScope,
  placeId: string,
  renter: SlotRenter,
  window: { start: Date; end: Date },
  now: Date,
): Promise<SlotWindowFacts> {
  const timeZone = await clubTimeZone(container, scope, em)
  // One query after the other: a transactional EntityManager runs on one connection.
  const placeIds = await placeFamilyIds(container, scope, placeId, em)
  // Read in four-week parts: the session read of `activities` returns at most 2000 rows per call.
  const parts: OccupancyEntry[] = []
  for (const chunk of windowChunks(window)) {
    parts.push(...(await occupancyEntries(container, em, scope, placeId, chunk)))
  }
  const entries = distinctEntries(parts)
  const held = await em.find(
    Rental,
    {
      ...scope,
      deletedAt: null,
      placeId: { $in: placeIds },
      status: 'pending_approval',
      startsAt: { $lt: window.end },
      endsAt: { $gt: window.start },
    },
    { fields: ['id', 'startsAt', 'endsAt'] },
  )
  const hours = (await openingHours(container, scope, [placeId], em)).get(placeId) ?? null
  const rules = await em.find(ZoneRule, { ...scope, deletedAt: null, placeId })
  const rates = await em.find(RentalRate, { ...scope, deletedAt: null, placeId })
  const bans = await renterBans(em, scope, placeIds, renter)
  const agreement = await rentalAgreement(container, em, scope, placeId, calendarDateInZone(now, timeZone))
  return {
    placeId,
    timeZone,
    entries,
    heldRequests: held.map((row) => ({ id: row.id, start: row.startsAt, end: row.endsAt })),
    hours,
    zoneRules: rules.map(zoneRuleShapeOf),
    rates: rates.map(rentalRateShapeOf),
    bans: bans.map((ban) => ({ startsOn: ban.startsOn, endsOn: ban.endsOn ?? null, revokedAt: ban.revokedAt ?? null })),
    agreement,
  }
}

/**
 * The batched check (DD-SR09): every slot of one place and renter judged against one window read, in the order
 * given. About ten queries for any number of slots, instead of about seven per slot.
 */
export async function assessRentalSlots(
  container: AwilixContainer,
  em: EntityManager,
  scope: FacilitiesScope,
  place: { placeId: string } & SlotRenter,
  slots: readonly JudgedSlot[],
  now: Date,
): Promise<SlotAssessment[]> {
  const window = slotsWindow(slots)
  if (!window) return []
  const facts = await windowFacts(container, em, scope, place.placeId, place, window, now)
  return slots.map((slot) => judgeRentalSlot(facts, slot, now))
}

/** Every issue of the slot plus the quote (amount and deadlines): the one-slot case of `assessRentalSlots`. */
export async function assessRentalSlot(
  container: AwilixContainer,
  em: EntityManager,
  scope: FacilitiesScope,
  input: SlotInput,
  now: Date,
): Promise<SlotAssessment> {
  const [assessment] = await assessRentalSlots(container, em, scope, input, [input], now)
  return assessment
}

/** The quote route's read: the same assessment on a fresh EntityManager, outside any transaction and lock. */
export function quoteRentalSlot(
  container: AwilixContainer,
  scope: FacilitiesScope,
  input: SlotInput,
  now: Date,
): Promise<SlotAssessment> {
  return assessRentalSlot(container, container.resolve<EntityManager>('em').fork(), scope, input, now)
}
