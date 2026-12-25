import { describe, expect, it } from '@jest/globals'
import {
  ACCESS_STATE_SOURCE,
  accessStateOf,
  accessStatusOf,
  legacyClubStatusOf,
  pilotStatusOf,
  type AccessMapRow,
} from '../access-state-map'
import { PILOT_STATUSES } from '../status'

const ROW: AccessMapRow = {
  counted: true,
  clubDeleted: false,
  status: 'deciding',
  endDate: '2027-04-14',
  firstPaidMonth: null,
  firstPaidMonthOverridden: false,
  lapseStage: null,
  lapseStartedOn: null,
}

describe('the register row as the club access state (club access state spec DD-AS03, #1529)', () => {
  it('maps every status there and back', () => {
    expect(accessStatusOf('awaiting_activation')).toBe('awaiting_start')
    expect(accessStatusOf('pilot')).toBe('trial')
    for (const status of PILOT_STATUSES) expect(pilotStatusOf(accessStatusOf(status))).toBe(status)
    expect(ACCESS_STATE_SOURCE).toBe('pilot_register')
  })

  it('computes the dates the administrator reads', () => {
    expect(accessStateOf(ROW, 'hello@vereino.example')).toEqual({
      status: 'deciding',
      termEndsOn: '2027-04-14',
      firstPaidMonth: '2027-05-01',
      priceGuaranteedUntil: '2028-04-30',
      contactEmail: 'hello@vereino.example',
      restriction: null,
    })
  })

  it('keeps the operator’s first paid month and has no dates before the start', () => {
    expect(
      accessStateOf({ ...ROW, status: 'paid', firstPaidMonth: '2027-06-01', firstPaidMonthOverridden: true }, null),
    ).toMatchObject({ status: 'paid', firstPaidMonth: '2027-06-01', priceGuaranteedUntil: '2028-05-31' })
    expect(accessStateOf({ ...ROW, status: 'awaiting_activation', endDate: null }, null)).toMatchObject({
      status: 'awaiting_start',
      termEndsOn: null,
      firstPaidMonth: null,
      priceGuaranteedUntil: null,
    })
  })

  it('writes the lapse stage with its dates (#1027)', () => {
    const lapsed = {
      ...ROW,
      status: 'no_decision' as const,
      lapseStage: 'read_only' as const,
      lapseStartedOn: '2027-04-15',
    }
    expect(accessStateOf(lapsed, null)?.restriction).toEqual({
      stage: 'read_only',
      startedOn: '2027-04-15',
      readOnlyFrom: '2027-04-29',
      deletionDate: '2027-07-28',
    })
    expect(accessStateOf({ ...lapsed, lapseStartedOn: null }, null)?.restriction).toBeNull()
  })

  it('writes no state for a row not counted or of a deleted club', () => {
    expect(accessStateOf({ ...ROW, counted: false }, null)).toBeNull()
    expect(accessStateOf({ ...ROW, clubDeleted: true }, null)).toBeNull()
  })

  it('maps the core view back to the deprecated club status shape', () => {
    expect(
      legacyClubStatusOf({
        status: 'trial',
        termEndsOn: '2027-04-14',
        daysLeft: 12,
        firstPaidMonth: '2027-05-01',
        priceGuaranteedUntil: '2028-04-30',
        contactEmail: null,
        banner: null,
        restrictionStage: 'grace',
        restrictionCause: 'pilot_ended',
        readOnlyFrom: '2027-04-29',
        deletionDate: '2027-07-28',
      }),
    ).toEqual({
      status: 'pilot',
      endDate: '2027-04-14',
      daysLeft: 12,
      firstPaidMonth: '2027-05-01',
      priceGuaranteedUntil: '2028-04-30',
      contactEmail: null,
      banner: null,
      lapseStage: 'grace',
      readOnlyFrom: '2027-04-29',
      deletionDate: '2027-07-28',
    })
  })
})
