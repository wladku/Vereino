import { describe, expect, it } from '@jest/globals'
import {
  GRACE_DAYS,
  LAPSED_PAGE_PATH,
  READ_ONLY_DAYS,
  DATA_SUBJECT_RIGHTS_COMMANDS,
  RIGHTS_PAGE_PATTERNS,
  apiPathAllowedWhileLapsed,
  deleteClubCommands,
  commandAllowedWhileReadOnly,
  dueLapseNotice,
  isLapseRuleEnabled,
  isLapseStage,
  lapseClearedBy,
  lapseDates,
  lapseMove,
  lapseNoticeField,
  lapseNoticeKey,
  lapseRestricts,
  lapseStageOn,
  noLapseNotices,
  pagePathAllowedWhileLapsed,
  type LapseNoticeState,
  type LapseRow,
} from '../lapse'

const SENT = new Date('2027-07-15T02:30:00Z')

function row(overrides: Partial<LapseRow> = {}): LapseRow {
  return {
    counted: true,
    status: 'no_decision',
    endDate: '2027-07-14',
    lapseStage: null,
    lapseStartedOn: null,
    clubDeleted: false,
    ...overrides,
  }
}

function notices(overrides: Partial<LapseNoticeState> = {}): LapseNoticeState {
  return { stage: 'grace', lapseStartedOn: '2027-07-15', sent: noLapseNotices(), ...overrides }
}

describe('isLapseRuleEnabled (#1027)', () => {
  it('is on only for "on" (trimmed, any case)', () => {
    expect(isLapseRuleEnabled({ VEREINO_PILOT_LAPSE_RULE: 'on' })).toBe(true)
    expect(isLapseRuleEnabled({ VEREINO_PILOT_LAPSE_RULE: ' ON ' })).toBe(true)
  })

  it('is off by default and for anything else', () => {
    expect(isLapseRuleEnabled({})).toBe(false)
    expect(isLapseRuleEnabled({ VEREINO_PILOT_LAPSE_RULE: '' })).toBe(false)
    expect(isLapseRuleEnabled({ VEREINO_PILOT_LAPSE_RULE: 'off' })).toBe(false)
    expect(isLapseRuleEnabled({ VEREINO_PILOT_LAPSE_RULE: '1' })).toBe(false)
    expect(isLapseRuleEnabled({ VEREINO_PILOT_LAPSE_RULE: 'true' })).toBe(false)
  })
})

describe('lapse stages and dates (#1027)', () => {
  it('knows the stages', () => {
    expect(isLapseStage('grace')).toBe(true)
    expect(isLapseStage('due_for_deletion')).toBe(true)
    expect(isLapseStage('deleted')).toBe(false)
    expect(isLapseStage(null)).toBe(false)
  })

  it('reads the journey J-PR05 dates: 14 days of grace, then 90 days read-only', () => {
    expect(GRACE_DAYS).toBe(14)
    expect(READ_ONLY_DAYS).toBe(90)
    expect(lapseDates('2027-07-15')).toEqual({ readOnlyFrom: '2027-07-29', deletionDate: '2027-10-27' })
  })

  it('gives the stage of each day', () => {
    expect(lapseStageOn('2027-07-15', '2027-07-15')).toBe('grace')
    expect(lapseStageOn('2027-07-15', '2027-07-28')).toBe('grace')
    expect(lapseStageOn('2027-07-15', '2027-07-29')).toBe('read_only')
    expect(lapseStageOn('2027-07-15', '2027-10-26')).toBe('read_only')
    expect(lapseStageOn('2027-07-15', '2027-10-27')).toBe('due_for_deletion')
    expect(lapseStageOn('2027-07-15', '2028-01-01')).toBe('due_for_deletion')
  })

  it('restricts the club only while read-only or due for deletion', () => {
    expect(lapseRestricts(null)).toBe(false)
    expect(lapseRestricts('grace')).toBe(false)
    expect(lapseRestricts('read_only')).toBe(true)
    expect(lapseRestricts('due_for_deletion')).toBe(true)
  })

  it('is cleared by every status but no_decision', () => {
    expect(lapseClearedBy('no_decision')).toBe(false)
    for (const status of ['paid', 'deciding', 'pilot', 'ended', 'awaiting_activation'] as const) {
      expect(lapseClearedBy(status)).toBe(true)
    }
  })
})

describe('lapseMove (#1027)', () => {
  it('starts the grace on the first run after the end, never on or before the end', () => {
    expect(lapseMove(row(), '2027-07-14')).toBeNull()
    expect(lapseMove(row(), '2027-07-15')).toEqual({ stage: 'grace', startedOn: '2027-07-15' })
    // Turned on long after the end: the grace starts that day, the notice is not shortened.
    expect(lapseMove(row(), '2027-12-01')).toEqual({ stage: 'grace', startedOn: '2027-12-01' })
  })

  it('advances a started lapse by its dates and stays put within a stage', () => {
    const started = row({ lapseStage: 'grace', lapseStartedOn: '2027-07-15' })
    expect(lapseMove(started, '2027-07-20')).toBeNull()
    expect(lapseMove(started, '2027-07-29')).toEqual({ stage: 'read_only', startedOn: '2027-07-15' })
    // A missed month catches up to the stage of the day.
    expect(lapseMove(started, '2027-11-01')).toEqual({ stage: 'due_for_deletion', startedOn: '2027-07-15' })
    expect(lapseMove(row({ lapseStage: 'due_for_deletion', lapseStartedOn: '2027-07-15' }), '2028-01-01')).toBeNull()
  })

  it('leaves every row that cannot lapse alone', () => {
    expect(lapseMove(row({ counted: false }), '2027-08-01')).toBeNull()
    expect(lapseMove(row({ clubDeleted: true }), '2027-08-01')).toBeNull()
    expect(lapseMove(row({ status: 'deciding' }), '2027-08-01')).toBeNull()
    expect(lapseMove(row({ status: 'paid' }), '2027-08-01')).toBeNull()
    expect(lapseMove(row({ endDate: null }), '2027-08-01')).toBeNull()
  })
})

describe('dueLapseNotice (#1027)', () => {
  it('sends nothing without a lapse', () => {
    expect(dueLapseNotice(notices({ stage: null }), '2027-07-15')).toBeNull()
    expect(dueLapseNotice(notices({ lapseStartedOn: null }), '2027-07-15')).toBeNull()
  })

  it('sends the grace notice once', () => {
    expect(dueLapseNotice(notices(), '2027-07-15')).toBe('grace')
    expect(dueLapseNotice(notices({ sent: { ...noLapseNotices(), lapseGraceNoticeSentAt: SENT } }), '2027-07-16')).toBe(
      null,
    )
  })

  it('sends the read-only notice first, then 30 and 7 days before the deletion date, each once', () => {
    const readOnly = notices({ stage: 'read_only' })
    // The read-only start, even when the grace notice was never sent (a late switch, a missed day).
    expect(dueLapseNotice(readOnly, '2027-07-29')).toBe('read_only')
    const afterStart = { ...noLapseNotices(), lapseReadOnlyNoticeSentAt: SENT }
    expect(dueLapseNotice({ ...readOnly, sent: afterStart }, '2027-08-15')).toBeNull()
    // Deletion date 2027-10-27: 30 days before is 2027-09-27.
    expect(dueLapseNotice({ ...readOnly, sent: afterStart }, '2027-09-26')).toBeNull()
    expect(dueLapseNotice({ ...readOnly, sent: afterStart }, '2027-09-27')).toBe('del30')
    const after30 = { ...afterStart, lapseDeletion30SentAt: SENT }
    expect(dueLapseNotice({ ...readOnly, sent: after30 }, '2027-10-19')).toBeNull()
    expect(dueLapseNotice({ ...readOnly, sent: after30 }, '2027-10-20')).toBe('del7')
    const after7 = { ...after30, lapseDeletion7SentAt: SENT }
    expect(dueLapseNotice({ ...readOnly, sent: after7 }, '2027-10-26')).toBeNull()
  })

  it('sends only the notice that still fits after a missed run', () => {
    const late = notices({ stage: 'read_only', sent: { ...noLapseNotices(), lapseReadOnlyNoticeSentAt: SENT } })
    expect(dueLapseNotice(late, '2027-10-22')).toBe('del7')
  })

  it('sends nothing once the club is due for deletion', () => {
    expect(dueLapseNotice(notices({ stage: 'due_for_deletion' }), '2027-10-27')).toBeNull()
  })
})

describe('lapse notice fields and keys (#1027)', () => {
  it('names the row field of each notice', () => {
    expect(lapseNoticeField('grace')).toBe('lapseGraceNoticeSentAt')
    expect(lapseNoticeField('read_only')).toBe('lapseReadOnlyNoticeSentAt')
    expect(lapseNoticeField('del30')).toBe('lapseDeletion30SentAt')
    expect(lapseNoticeField('del7')).toBe('lapseDeletion7SentAt')
  })

  it('keys each dispatch by club, lapse start and step', () => {
    expect(lapseNoticeKey('org-1', '2027-07-15', 'grace', 'club')).toBe('pilot-lapse:org-1:2027-07-15:grace')
    expect(lapseNoticeKey('org-1', '2027-07-15', 'del7', 'operator')).toBe('pilot-lapse:org-1:2027-07-15:del7:operator')
  })
})

describe('the guards’ allow-lists (#1027)', () => {
  it('lets the register, the export request and the own profile update through', () => {
    expect(commandAllowedWhileReadOnly('pilot_register.pilots.advance_lapse', {}, null)).toBe(true)
    expect(commandAllowedWhileReadOnly('club_core.clubs.export_request', {}, 'u-1')).toBe(true)
    expect(commandAllowedWhileReadOnly('auth.users.update', { id: 'u-1' }, 'u-1')).toBe(true)
  })

  it('refuses every other write', () => {
    expect(commandAllowedWhileReadOnly('auth.users.update', { id: 'u-2' }, 'u-1')).toBe(false)
    expect(commandAllowedWhileReadOnly('auth.users.update', { id: 'u-1' }, null)).toBe(false)
    expect(commandAllowedWhileReadOnly('auth.users.update', null, 'u-1')).toBe(false)
    expect(commandAllowedWhileReadOnly('club_core.settings.update', {}, 'u-1')).toBe(false)
    expect(commandAllowedWhileReadOnly('people.persons.create', undefined, 'u-1')).toBe(false)
  })

  it('lets sign-in, session and own-profile API paths through', () => {
    expect(apiPathAllowedWhileLapsed('/auth')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/auth/session/refresh')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/auth/logout')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/foundation/profile/email')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/authors')).toBe(false)
    expect(apiPathAllowedWhileLapsed('/people/persons')).toBe(false)
    expect(apiPathAllowedWhileLapsed('/club_core/settings')).toBe(false)
  })

  it('lets the data-subject rights through in every lapse stage (#1233, M-1)', () => {
    for (const commandId of DATA_SUBJECT_RIGHTS_COMMANDS) {
      expect(commandAllowedWhileReadOnly(commandId, {}, 'u-1')).toBe(true)
      expect(commandAllowedWhileReadOnly(commandId, null, null)).toBe(true)
    }
    expect(DATA_SUBJECT_RIGHTS_COMMANDS).toEqual(
      expect.arrayContaining([
        'people.persons.set_own_consents',
        'people.guardianships.set_consents',
        'people.persons.update_self',
        'people.departure_requests.file',
        'people.persons.anonymize',
      ]),
    )
    expect(commandAllowedWhileReadOnly('people.guardianships.create', {}, 'u-1')).toBe(false)
    expect(commandAllowedWhileReadOnly('people.departure_requests.decline', {}, 'u-1')).toBe(false)
  })

  it('lets the member routes of the data-subject rights through, and nothing beside them (#1233, M-1)', () => {
    expect(apiPathAllowedWhileLapsed('/people/me')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/people/me/consents')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/people/me/consents/p-1/image-history')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/people/me/consents/p-1/other')).toBe(false)
    expect(apiPathAllowedWhileLapsed('/people/me/departure-requests')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/people/me/departure-requests/batch-1')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/people/guardianships/g-1/consents')).toBe(true)
    expect(apiPathAllowedWhileLapsed('/people/me/calendar')).toBe(false)
    expect(apiPathAllowedWhileLapsed('/people/me/departure-requests/batch-1/extra')).toBe(false)
    expect(apiPathAllowedWhileLapsed('/people/guardianships/g-1')).toBe(false)
    expect(apiPathAllowedWhileLapsed('/people/guardianships/g-1/consents/x')).toBe(false)
    expect(apiPathAllowedWhileLapsed('/people/meetings')).toBe(false)
  })

  it('lets the message page and the pages of the data-subject rights through', () => {
    expect(LAPSED_PAGE_PATH).toBe('/club/lapsed')
    expect(RIGHTS_PAGE_PATTERNS).toHaveLength(3)
    expect(pagePathAllowedWhileLapsed('/club/lapsed')).toBe(true)
    expect(pagePathAllowedWhileLapsed('/club/profile')).toBe(true)
    expect(pagePathAllowedWhileLapsed('/club/profile/leave')).toBe(true)
    // A ward's page holds the guardian's consents for the ward (the review of #1255).
    expect(pagePathAllowedWhileLapsed('/club/wards/p-1')).toBe(true)
    expect(pagePathAllowedWhileLapsed('/club/wards')).toBe(false)
    expect(pagePathAllowedWhileLapsed('/club/wards/p-1/edit')).toBe(false)
    expect(pagePathAllowedWhileLapsed('/club/profile/leave/x')).toBe(false)
    expect(pagePathAllowedWhileLapsed('/club/profile/password')).toBe(false)
    expect(pagePathAllowedWhileLapsed('/club')).toBe(false)
    expect(pagePathAllowedWhileLapsed('/backend')).toBe(false)
  })
})

describe('deleteClubCommands (#1027)', () => {
  it('gives the dry run and the real run with the slug typed twice', () => {
    expect(deleteClubCommands('uks-orlik')).toEqual({
      dryRun: 'yarn mercato club_core delete-club --slug uks-orlik --confirm uks-orlik --dry-run',
      delete: 'yarn mercato club_core delete-club --slug uks-orlik --confirm uks-orlik',
    })
    expect(deleteClubCommands(null)).toBeNull()
  })
})
