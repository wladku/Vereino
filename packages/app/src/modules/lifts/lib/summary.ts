// The "Copy a summary for the group chat" text (parent lifts spec LF-D10, Q-LF08; #922), built in the browser from the
// session view: drivers' names, free seats per direction, pickup places and times, the number of open requests and a
// link to the session — never a child's name or a phone. The wording comes from the caller's dictionary.
import type { Direction } from './rules'

export type SummaryOffer = {
  direction: Direction
  driverName: string
  freeSeats: number
  seats: number
  pickupPlace: string
  pickupTime: string
}

export type SummaryLabels = {
  /** The first line, e.g. "Lifts — Training 2026-12-01 17:00". */
  title: string
  direction: (direction: Direction) => string
  offer: (offer: SummaryOffer) => string
  /** The line of a direction nobody offers seats in. */
  none: string
  footer: (openRequests: number, link: string) => string
}

export function chatSummary(
  input: { offers: readonly SummaryOffer[]; openRequests: number; link: string },
  labels: SummaryLabels,
): string {
  const lines = [labels.title]
  for (const direction of ['to', 'from'] as const) {
    const offers = input.offers.filter((offer) => offer.direction === direction)
    const body = offers.length > 0 ? offers.map((offer) => labels.offer(offer)).join('; ') : labels.none
    lines.push(`${labels.direction(direction)}: ${body}`)
  }
  lines.push(labels.footer(input.openRequests, input.link))
  return lines.join('\n')
}
