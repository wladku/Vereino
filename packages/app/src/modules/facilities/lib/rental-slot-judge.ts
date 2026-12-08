// The per-slot judgement of a rental check (facilities spec glossary *Booking (external rental)*, *Slot occupancy*;
// season rentals spec DD-SR09; #1243): `services/rental-slot.ts` reads everything a window of slots needs once —
// occupancy, held requests, opening hours, zone rules, rates, the renter's entry bans and the management agreement —
// and this pure function judges each slot against it. One rule set for a single rental (quote, entry, move) and for
// every date of a season series. In order: the start (not in the past, when asked), the units, the rate of the place for the
// renter category on the date, a closure or the opening hours (`place_closed`), a planned maintenance window
// (`maintenance_scheduled`), the zone (`zone_not_reservable`), the other occupancy (`rental_conflict`) and the
// renter's entry ban (`entry_ban_active`); an overlapping online request still on hold is a warning
// (`pending_request`), never an issue: it does not occupy. Nothing here reads the database or the clock (S3.5).
import type { OpeningHours } from '@vereino/core'
import { quoteRate, type RenterCategory, type RentalRateShape } from './rates'
import {
  banActiveOn,
  localSlotOf,
  occupancyConflictCode,
  overlappingEntries,
  paymentDeadlineDays,
  quoteRental,
  rentalEnd,
  slotReservable,
  slotWithinOpeningHours,
  startAllowed,
  unitsAllowed,
  type EntryBanShape,
  type OccupancyEntry,
  type RentalAgreementTerms,
} from './rentals'
import { dayZoneSegments, type ZoneRuleShape } from './zones'

export type RentalIssueCode =
  | 'rental_start_past'
  | 'rental_units_invalid'
  | 'rental_rate_missing'
  | 'place_closed'
  | 'maintenance_scheduled'
  | 'zone_not_reservable'
  | 'rental_conflict'
  | 'entry_ban_active'

/** A non-blocking note on a slot: an online request still on hold overlaps it (DD-R04, REQ-SR01). */
export type RentalWarningCode = 'pending_request'

/** A conflicting entry as staff see it (ids and times; names stay on the calendar). */
export type ConflictView = { kind: OccupancyEntry['kind']; id: string; start: string; end: string }

export type RentalIssue = { code: RentalIssueCode; conflicts?: ConflictView[] }

/** One slot to judge: the start, the units and the renter category; `ignoreIds` leaves a moved rental out. */
export type JudgedSlot = {
  startsAt: Date
  units: number
  renterCategory: RenterCategory
  ignoreIds?: readonly string[]
  /**
   * Judge the start against `now` (`rental_start_past`): a season series lists it per date (REQ-SR01); a single entry
   * or move throws it before the check, and an online request has its own window rule.
   */
  checkStart?: boolean
}

/** An online request still waiting for a decision, as the warning reads it. */
export type HeldRequest = { readonly id: string; readonly start: Date; readonly end: Date }

/** What the window read found, for one place and renter. */
export type SlotWindowFacts = {
  readonly placeId: string
  readonly timeZone: string
  /** Every occupying entry on the place family in the window. */
  readonly entries: readonly OccupancyEntry[]
  readonly heldRequests: readonly HeldRequest[]
  readonly hours: OpeningHours | null
  readonly zoneRules: readonly ZoneRuleShape[]
  readonly rates: readonly RentalRateShape[]
  /** The renter's entry bans on the place family (none for an unregistered renter). */
  readonly bans: readonly EntryBanShape[]
  /** The management agreement in force on the day of the check (DD-R10). */
  readonly agreement: RentalAgreementTerms | null
}

export type SlotJudgement = {
  endsAt: Date
  amount: number | null
  rateId: string | null
  appliedCategory: RenterCategory | null
  cancellationDeadline: Date
  paymentDeadline: Date
  issues: RentalIssue[]
  warnings: RentalWarningCode[]
}

function conflictView(entry: OccupancyEntry): ConflictView {
  return { kind: entry.kind, id: entry.id, start: entry.start.toISOString(), end: entry.end.toISOString() }
}

/** Every issue of the slot plus the quote (amount and deadlines); the units issue stops the occupancy checks. */
export function judgeRentalSlot(facts: SlotWindowFacts, slot: JudgedSlot, now: Date): SlotJudgement {
  const issues: RentalIssue[] = []
  if (slot.checkStart && !startAllowed(slot.startsAt, now)) issues.push({ code: 'rental_start_past' })
  const unitsOk = unitsAllowed(slot.units)
  if (!unitsOk) issues.push({ code: 'rental_units_invalid' })
  const units = unitsOk ? slot.units : 1
  const endsAt = rentalEnd(slot.startsAt, units)
  const local = localSlotOf(slot.startsAt, endsAt, facts.timeZone)
  const rate = quoteRate(facts.rates, facts.placeId, slot.renterCategory, local.date)
  if (!rate) issues.push({ code: 'rental_rate_missing' })
  const quote = quoteRental(slot.startsAt, units, rate?.pricePer90 ?? 0, now, paymentDeadlineDays(facts.agreement))
  const window = { start: slot.startsAt, end: endsAt }
  const ignoreIds = slot.ignoreIds ?? []

  if (unitsOk) {
    const entries = overlappingEntries(facts.entries, window, ignoreIds)
    const closures = entries.filter((entry) => entry.kind === 'closure')
    if (closures.length > 0 || !slotWithinOpeningHours(facts.hours, local)) {
      issues.push({ code: 'place_closed', ...(closures.length > 0 ? { conflicts: closures.map(conflictView) } : {}) })
    } else {
      // A planned maintenance window blocks the slot like a closure (#128), ahead of the zone.
      const works = entries.filter((entry) => entry.kind === 'maintenance')
      if (works.length > 0) issues.push({ code: 'maintenance_scheduled', conflicts: works.map(conflictView) })
      if (!slotReservable(dayZoneSegments(facts.zoneRules, local.date), local)) {
        issues.push({ code: 'zone_not_reservable' })
      }
      const others = entries.filter((entry) => entry.kind !== 'closure' && entry.kind !== 'maintenance')
      if (occupancyConflictCode(others) === 'rental_conflict') {
        issues.push({ code: 'rental_conflict', conflicts: others.map(conflictView) })
      }
    }
  }
  if (facts.bans.some((ban) => banActiveOn(ban, local.date))) issues.push({ code: 'entry_ban_active' })
  const held = facts.heldRequests.filter(
    (request) => !ignoreIds.includes(request.id) && request.start < window.end && request.end > window.start,
  )

  return {
    endsAt,
    amount: rate ? quote.amount : null,
    rateId: rate?.id ?? null,
    appliedCategory: rate?.renterCategory ?? null,
    cancellationDeadline: quote.cancellationDeadline,
    paymentDeadline: quote.paymentDeadline,
    issues,
    warnings: held.length > 0 ? ['pending_request'] : [],
  }
}

/** The window a set of slots spans: from the earliest start to the latest end (null for no slots). */
export function slotsWindow(
  slots: readonly Pick<JudgedSlot, 'startsAt' | 'units'>[],
): { start: Date; end: Date } | null {
  if (slots.length === 0) return null
  const starts = slots.map((slot) => slot.startsAt.getTime())
  const ends = slots.map((slot) => rentalEnd(slot.startsAt, unitsAllowed(slot.units) ? slot.units : 1).getTime())
  return { start: new Date(Math.min(...starts)), end: new Date(Math.max(...ends)) }
}

/** The days one occupancy read covers: the session read stops at 2000 rows, so a season is read in four-week parts. */
export const OCCUPANCY_CHUNK_DAYS = 28

/** `window` split into consecutive parts of at most `days` days (one part for a short window). */
export function windowChunks(
  window: { start: Date; end: Date },
  days: number = OCCUPANCY_CHUNK_DAYS,
): Array<{ start: Date; end: Date }> {
  const step = days * 86_400_000
  const chunks: Array<{ start: Date; end: Date }> = []
  for (let at = window.start.getTime(); at < window.end.getTime(); at += step) {
    chunks.push({ start: new Date(at), end: new Date(Math.min(at + step, window.end.getTime())) })
  }
  return chunks
}

/** The entries of several reads, each once (an entry spanning two parts is read twice). */
export function distinctEntries<T extends { id: string; kind: string }>(entries: readonly T[]): T[] {
  const seen = new Set<string>()
  return entries.filter((entry) => {
    const key = `${entry.kind}:${entry.id}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
