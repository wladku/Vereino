// What a club administrator reads of the own club's pilot (pilot register spec *API* → `GET
// /api/pilot_register/club-status`, REQ-PR09, REQ-PR10, REQ-PR11; #995): the status, the end date, the first paid
// month, the price guarantee and the operator's contact, plus which banner the panel shows. Pure; the caller passes the
// club's "today". Nothing here restricts anything (DD-PR09). Phase 4 (#1027) adds the lapse stage and its dates, shown
// only while the operator's lapse switch is on (null otherwise: a stored stage is inert with the switch off).
import type { CalendarDate } from '@vereino/core'
import { lapseDates, type LapseStage } from './lapse'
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
  /** Phase 4: the lapse stage (switch on only) and its dates; the banner then shows the stage instead. */
  lapseStage: LapseStage | null
  readOnlyFrom: CalendarDate | null
  deletionDate: CalendarDate | null
}

export type ClubStatusRow = {
  status: PilotStatus
  endDate: CalendarDate | null
  firstPaidMonth: CalendarDate | null
  firstPaidMonthOverridden: boolean
  lapseStage?: LapseStage | null
  lapseStartedOn?: CalendarDate | null
}

export function bannerOf(status: PilotStatus): PilotBanner {
  if (status === 'deciding') return 'ending'
  if (status === 'no_decision') return 'ended'
  return null
}

export function clubStatusView(
  row: ClubStatusRow,
  today: CalendarDate,
  contactEmail: string | null,
  lapseRuleOn = false,
): ClubStatusView {
  const firstPaidMonth = effectiveFirstPaidMonth(row.endDate, row.firstPaidMonth, row.firstPaidMonthOverridden)
  const lapse = lapseRuleOn && row.lapseStage && row.lapseStartedOn ? row.lapseStage : null
  const dates = lapse && row.lapseStartedOn ? lapseDates(row.lapseStartedOn) : null
  return {
    status: row.status,
    endDate: row.endDate,
    daysLeft: daysLeft(row.endDate, today),
    firstPaidMonth,
    priceGuaranteedUntil: firstPaidMonth ? priceGuaranteedUntil(firstPaidMonth) : null,
    contactEmail,
    banner: bannerOf(row.status),
    lapseStage: lapse,
    readOnlyFrom: dates?.readOnlyFrom ?? null,
    deletionDate: dates?.deletionDate ?? null,
  }
}
