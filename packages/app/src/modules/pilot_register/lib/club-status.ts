// What a club administrator reads of the own club's pilot (pilot register spec *API* → `GET
// /api/pilot_register/club-status`, REQ-PR09, REQ-PR10, REQ-PR11; #995): the status, the end date, the first paid
// month, the price guarantee and the operator's contact, plus which banner the panel shows. Pure; the caller passes the
// club's "today". Nothing here restricts anything (DD-PR09).
import type { CalendarDate } from '@vereino/core'
import { daysLeft, effectiveFirstPaidMonth, priceGuaranteedUntil } from './pilot-dates'
import type { PilotStatus } from './status'

/** The banner on `backend:layout:top`: the pilot ends soon (`deciding`), or ended without a decision (`no_decision`). */
export type PilotBanner = 'ending' | 'ended' | null

export type ClubStatusView = {
  status: PilotStatus
  endDate: CalendarDate | null
  daysLeft: number | null
  firstPaidMonth: CalendarDate | null
  priceGuaranteedUntil: CalendarDate | null
  contactEmail: string | null
  banner: PilotBanner
}

export type ClubStatusRow = {
  status: PilotStatus
  endDate: CalendarDate | null
  firstPaidMonth: CalendarDate | null
  firstPaidMonthOverridden: boolean
}

export function bannerOf(status: PilotStatus): PilotBanner {
  if (status === 'deciding') return 'ending'
  if (status === 'no_decision') return 'ended'
  return null
}

export function clubStatusView(row: ClubStatusRow, today: CalendarDate, contactEmail: string | null): ClubStatusView {
  const firstPaidMonth = effectiveFirstPaidMonth(row.endDate, row.firstPaidMonth, row.firstPaidMonthOverridden)
  return {
    status: row.status,
    endDate: row.endDate,
    daysLeft: daysLeft(row.endDate, today),
    firstPaidMonth,
    priceGuaranteedUntil: firstPaidMonth ? priceGuaranteedUntil(firstPaidMonth) : null,
    contactEmail,
    banner: bannerOf(row.status),
  }
}
