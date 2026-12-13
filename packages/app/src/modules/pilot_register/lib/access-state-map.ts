// The pilot register as the first writer of the club access state (club access state spec *Proposed Solution* 5,
// DD-AS03, REQ-AS07; #1529): how a register row maps to the state `club_core.access_state.set` stores in the club's
// scope, and back to the old `GET /api/pilot_register/club-status` shape for its deprecated alias. The register
// computes every date (the first paid month, the price guarantee, the lapse stage dates); the core only shows and
// enforces them. A row that is not counted, or whose club is deleted, maps to no state: such a row showed and restricted
// nothing before either. Pure.
import type { CalendarDate } from '@vereino/core'
import type { AccessStatus, ClubAccessStateView, RestrictionStage } from '../../club_core/lib/access-state'
import { lapseDates, type LapseStage } from './lapse'
import { effectiveFirstPaidMonth, priceGuaranteedUntil } from './pilot-dates'
import type { PilotStatus } from './status'

/** The writer's module id, recorded with the state. */
export const ACCESS_STATE_SOURCE = 'pilot_register'

const TO_ACCESS: Record<PilotStatus, AccessStatus> = {
  awaiting_activation: 'awaiting_start',
  pilot: 'trial',
  deciding: 'deciding',
  paid: 'paid',
  ended: 'ended',
  no_decision: 'no_decision',
}

const TO_PILOT = Object.fromEntries(Object.entries(TO_ACCESS).map(([pilot, access]) => [access, pilot])) as Record<
  AccessStatus,
  PilotStatus
>

export function accessStatusOf(status: PilotStatus): AccessStatus {
  return TO_ACCESS[status]
}

export function pilotStatusOf(status: AccessStatus): PilotStatus {
  return TO_PILOT[status]
}

export type AccessMapRow = {
  counted: boolean
  clubDeleted: boolean
  status: PilotStatus
  endDate: CalendarDate | null
  firstPaidMonth: CalendarDate | null
  firstPaidMonthOverridden: boolean
  lapseStage: LapseStage | null
  lapseStartedOn: CalendarDate | null
}

/** The state the command receives (`club_core` validators, `accessStateInputSchema`). */
export type AccessStateWrite = {
  status: AccessStatus
  termEndsOn: CalendarDate | null
  firstPaidMonth: CalendarDate | null
  priceGuaranteedUntil: CalendarDate | null
  contactEmail: string | null
  restriction: {
    stage: RestrictionStage
    startedOn: CalendarDate
    readOnlyFrom: CalendarDate
    deletionDate: CalendarDate
  } | null
}

/** The state of a register row, or null (no state) for a row not counted or of a deleted club. */
export function accessStateOf(row: AccessMapRow, contactEmail: string | null): AccessStateWrite | null {
  if (!row.counted || row.clubDeleted) return null
  const firstPaidMonth = effectiveFirstPaidMonth(row.endDate, row.firstPaidMonth, row.firstPaidMonthOverridden)
  const restriction =
    row.lapseStage && row.lapseStartedOn
      ? { stage: row.lapseStage, startedOn: row.lapseStartedOn, ...lapseDates(row.lapseStartedOn) }
      : null
  return {
    status: accessStatusOf(row.status),
    termEndsOn: row.endDate,
    firstPaidMonth,
    priceGuaranteedUntil: firstPaidMonth ? priceGuaranteedUntil(firstPaidMonth) : null,
    contactEmail,
    restriction,
  }
}

/** The old club status shape (`{ pilot }` of `GET /api/pilot_register/club-status`, deprecated alias). */
export type LegacyClubStatus = {
  status: PilotStatus
  endDate: CalendarDate | null
  daysLeft: number | null
  firstPaidMonth: CalendarDate | null
  priceGuaranteedUntil: CalendarDate | null
  contactEmail: string | null
  banner: 'ending' | 'ended' | null
  lapseStage: LapseStage | null
  readOnlyFrom: CalendarDate | null
  deletionDate: CalendarDate | null
}

export function legacyClubStatusOf(view: ClubAccessStateView): LegacyClubStatus {
  return {
    status: pilotStatusOf(view.status),
    endDate: view.termEndsOn,
    daysLeft: view.daysLeft,
    firstPaidMonth: view.firstPaidMonth,
    priceGuaranteedUntil: view.priceGuaranteedUntil,
    contactEmail: view.contactEmail,
    banner: view.banner,
    lapseStage: view.restrictionStage,
    readOnlyFrom: view.readOnlyFrom,
    deletionDate: view.deletionDate,
  }
}
