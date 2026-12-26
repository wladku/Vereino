import { describe, expect, it } from '@jest/globals'
import {
  DATA_SUBJECT_RIGHTS_COMMANDS,
  RESTRICTED_PAGE_PATH,
  PAYMENT_OVERDUE_REFUSAL_KEYS,
  RIGHTS_PAGE_PATTERNS,
  apiPathAllowedWhileRestricted,
  commandAllowedWhileRestricted,
  pagePathAllowedWhileRestricted,
  restrictionRefusalMessageKey,
} from '../access-guards'

// The guards' allow-lists (club access state spec REQ-AS04, DD-AS11; #1529; moved from the pilot register, #1027,
// #1233).

describe('commandAllowedWhileRestricted', () => {
  it('lets the access state command, the export request and the own profile update through', () => {
    expect(commandAllowedWhileRestricted('club_core.access_state.set', {}, null)).toBe(true)
    expect(commandAllowedWhileRestricted('club_core.clubs.export_request', {}, 'u-1')).toBe(true)
    expect(commandAllowedWhileRestricted('auth.users.update', { id: 'u-1' }, 'u-1')).toBe(true)
  })

  it('refuses every other write', () => {
    expect(commandAllowedWhileRestricted('auth.users.update', { id: 'u-2' }, 'u-1')).toBe(false)
    expect(commandAllowedWhileRestricted('auth.users.update', { id: 'u-1' }, null)).toBe(false)
    expect(commandAllowedWhileRestricted('auth.users.update', null, 'u-1')).toBe(false)
    expect(commandAllowedWhileRestricted('club_core.settings.update', {}, 'u-1')).toBe(false)
    expect(commandAllowedWhileRestricted('club_core.access_statex', {}, 'u-1')).toBe(false)
    expect(commandAllowedWhileRestricted('people.persons.create', undefined, 'u-1')).toBe(false)
  })

  it('names no writer of the state (DD-AS11)', () => {
    expect(commandAllowedWhileRestricted('pilot_register.pilots.advance_lapse', {}, 'u-1')).toBe(false)
  })

  it('lets the data-subject rights through in every stage (#1233, M-1)', () => {
    for (const commandId of DATA_SUBJECT_RIGHTS_COMMANDS) {
      expect(commandAllowedWhileRestricted(commandId, {}, 'u-1')).toBe(true)
      expect(commandAllowedWhileRestricted(commandId, null, null)).toBe(true)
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
    expect(commandAllowedWhileRestricted('people.guardianships.create', {}, 'u-1')).toBe(false)
    expect(commandAllowedWhileRestricted('people.departure_requests.decline', {}, 'u-1')).toBe(false)
  })
})

describe('apiPathAllowedWhileRestricted', () => {
  it('lets sign-in, session and own-profile API paths through', () => {
    expect(apiPathAllowedWhileRestricted('/auth')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/auth/session/refresh')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/auth/logout')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/foundation/profile/email')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/authors')).toBe(false)
    expect(apiPathAllowedWhileRestricted('/people/persons')).toBe(false)
    expect(apiPathAllowedWhileRestricted('/club_core/settings')).toBe(false)
  })

  it('lets the member routes of the data-subject rights through, and nothing beside them (#1233, M-1)', () => {
    expect(apiPathAllowedWhileRestricted('/people/me')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/people/me/consents')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/people/me/consents/p-1/image-history')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/people/me/consents/p-1/other')).toBe(false)
    expect(apiPathAllowedWhileRestricted('/people/me/departure-requests')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/people/me/departure-requests/batch-1')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/people/guardianships/g-1/consents')).toBe(true)
    expect(apiPathAllowedWhileRestricted('/people/me/calendar')).toBe(false)
    expect(apiPathAllowedWhileRestricted('/people/me/departure-requests/batch-1/extra')).toBe(false)
    expect(apiPathAllowedWhileRestricted('/people/guardianships/g-1')).toBe(false)
    expect(apiPathAllowedWhileRestricted('/people/guardianships/g-1/consents/x')).toBe(false)
    expect(apiPathAllowedWhileRestricted('/people/meetings')).toBe(false)
  })
})

describe('pagePathAllowedWhileRestricted', () => {
  it('lets the message page and the pages of the data-subject rights through', () => {
    expect(RESTRICTED_PAGE_PATH).toBe('/club/lapsed')
    expect(RIGHTS_PAGE_PATTERNS).toHaveLength(3)
    expect(pagePathAllowedWhileRestricted('/club/lapsed')).toBe(true)
    expect(pagePathAllowedWhileRestricted('/club/profile')).toBe(true)
    expect(pagePathAllowedWhileRestricted('/club/profile/leave')).toBe(true)
    // A ward's page holds the guardian's consents for the ward (the review of #1255).
    expect(pagePathAllowedWhileRestricted('/club/wards/p-1')).toBe(true)
    expect(pagePathAllowedWhileRestricted('/club/wards')).toBe(false)
    expect(pagePathAllowedWhileRestricted('/club/wards/p-1/edit')).toBe(false)
    expect(pagePathAllowedWhileRestricted('/club/profile/leave/x')).toBe(false)
    expect(pagePathAllowedWhileRestricted('/club/profile/password')).toBe(false)
    expect(pagePathAllowedWhileRestricted('/club')).toBe(false)
    expect(pagePathAllowedWhileRestricted('/backend')).toBe(false)
  })
})

describe('restrictionRefusalMessageKey (#2019)', () => {
  it('names the overdue payment text of both refusals for payment_overdue', () => {
    expect(restrictionRefusalMessageKey('club_read_only', 'payment_overdue')).toBe(
      'club_core.errors.club_read_only_payment_overdue',
    )
    expect(restrictionRefusalMessageKey('club_access_lapsed', 'payment_overdue')).toBe(
      PAYMENT_OVERDUE_REFUSAL_KEYS.club_access_lapsed,
    )
  })

  it.each([['pilot_ended'], [null], [undefined], ['something_else']])(
    'keeps the table text for the cause %p',
    (cause) => {
      expect(restrictionRefusalMessageKey('club_read_only', cause)).toBeNull()
      expect(restrictionRefusalMessageKey('club_access_lapsed', cause)).toBeNull()
    },
  )
})
