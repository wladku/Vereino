// Size tiers and the monthly count (pilot register spec *Domain Vocabulary* → Active players of a month, Snapshot, Size
// tier; REQ-PR06, REQ-PR07; #994). Pure: the caller passes the club's "today" (S3.5). No price is stored anywhere: a
// tier is a label and the smallest count it starts at.
import { isCalendarDate, type CalendarDate } from '@vereino/core'

export type TierThreshold = { label: string; minActivePlayers: number }

/** Bounds of a tier: a label of 1–40 characters, a threshold of 0 or more players. */
export const TIER_LABEL_MAX = 40
export const TIER_MIN_PLAYERS_MAX = 1_000_000

/**
 * The tier of `count`: the one with the highest `minActivePlayers` that is not above the count; null when no tier
 * reaches it (no tiers, or every threshold above the count).
 */
export function tierFor(count: number, tiers: readonly TierThreshold[]): string | null {
  let best: TierThreshold | null = null
  for (const tier of tiers) {
    if (tier.minActivePlayers > count) continue
    if (!best || tier.minActivePlayers > best.minActivePlayers) best = tier
  }
  return best ? best.label : null
}

/** Tiers with the lowest threshold first, then by label (the list and page order). */
export function sortTiers<T extends TierThreshold>(tiers: readonly T[]): T[] {
  return [...tiers].sort((a, b) => a.minActivePlayers - b.minActivePlayers || a.label.localeCompare(b.label))
}

/** Label comparison for duplicates: trimmed, case-insensitive ("M" and " m" are the same tier). */
export function sameTierLabel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** Which field of a tier another live tier already uses (`tier_duplicate`), or null. */
export function tierConflict(
  candidate: TierThreshold & { id?: string },
  others: readonly (TierThreshold & { id: string })[],
): 'label' | 'minActivePlayers' | null {
  for (const other of others) {
    if (candidate.id && other.id === candidate.id) continue
    if (sameTierLabel(other.label, candidate.label)) return 'label'
    if (other.minActivePlayers === candidate.minActivePlayers) return 'minActivePlayers'
  }
  return null
}

export type CountedMonth = { month: CalendarDate; from: CalendarDate; to: CalendarDate }

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * The calendar month before the month of `today` — the month the daily job counts (J-PR03): its first day (the
 * snapshot's `month`) and its first and last days (the window of a membership that counts).
 */
export function previousMonth(today: CalendarDate): CountedMonth {
  if (!isCalendarDate(today)) throw new RangeError(`[internal] not a calendar date: ${String(today)}`)
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  const mm = String(prevMonth).padStart(2, '0')
  const first = `${String(prevYear)}-${mm}-01`
  const last = `${String(prevYear)}-${mm}-${String(lastDayOfMonth(prevYear, prevMonth)).padStart(2, '0')}`
  return { month: first, from: first, to: last }
}
