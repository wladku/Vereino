import { describe, expect, it } from '@jest/globals'
import {
  ACTION_KINDS,
  ALL_CLUBS_MAX_ENTRIES,
  ALL_CLUBS_MODULES,
  actionOf,
  allClubsContributorToken,
  allClubsWindow,
  calendarEntryOf,
  checkedList,
  holdsCurrentGrant,
  mergeAgenda,
  pendingCount,
} from '../all-clubs'

const ACTION = { kind: 'charges_open', count: 2, detail: '120 zł', dueDate: '2026-12-10', path: '/club/payments' }
const ENTRY = {
  occurrenceId: 'occ-1',
  title: 'Trening U10',
  startsAt: '2026-12-07T16:00:00.000Z',
  endsAt: '2026-12-07T17:30:00.000Z',
  timezone: 'Europe/Warsaw',
  personFirstName: 'Ola',
  cancelled: false,
  path: '/club/occurrences/occ-1',
}

describe('all clubs — contributors', () => {
  it('names one optional DI token per module, people first', () => {
    expect(ALL_CLUBS_MODULES.map(allClubsContributorToken)).toEqual([
      'account_links.allClubs.people',
      'account_links.allClubs.activities',
      'account_links.allClubs.payments',
      'account_links.allClubs.communication',
      'account_links.allClubs.club_documents',
    ])
    expect(ACTION_KINDS).toContain('attendance_undeclared')
    expect(ACTION_KINDS).toContain('documents_unconfirmed')
  })
})

describe('allClubsWindow', () => {
  const today = '2026-12-04'

  it('defaults to today and the next 13 days', () => {
    expect(allClubsWindow({}, today)).toEqual({ from: '2026-12-04', to: '2026-12-17' })
    expect(allClubsWindow({ from: null, to: '' }, today)).toEqual({ from: '2026-12-04', to: '2026-12-17' })
    expect(allClubsWindow({ from: '2026-12-20' }, today)).toEqual({ from: '2026-12-20', to: '2027-01-02' })
  })

  it('accepts one day and at most 31 days', () => {
    expect(allClubsWindow({ from: '2026-12-04', to: '2026-12-04' }, today)).toEqual({
      from: '2026-12-04',
      to: '2026-12-04',
    })
    expect(allClubsWindow({ from: '2026-12-01', to: '2026-12-31' }, today)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    })
    expect(allClubsWindow({ from: '2026-12-01', to: '2027-01-01' }, today)).toBeNull()
  })

  it('refuses dates that are not dates and an inverted window', () => {
    expect(allClubsWindow({ from: '2026-02-30' }, today)).toBeNull()
    expect(allClubsWindow({ from: '2026-12-04', to: 'tomorrow' }, today)).toBeNull()
    expect(allClubsWindow({ from: '2026-12-10', to: '2026-12-09' }, today)).toBeNull()
  })
})

describe('actionOf', () => {
  it('keeps a well-formed action and normalizes its optional fields', () => {
    expect(actionOf(ACTION)).toEqual(ACTION)
    expect(actionOf({ ...ACTION, detail: '', dueDate: 'soon' })).toEqual({ ...ACTION, detail: null, dueDate: null })
    expect(actionOf({ ...ACTION, detail: 'x'.repeat(41) })?.detail).toBeNull()
    expect(actionOf({ kind: 'messages_unread', count: 1, path: '/club/messages' })).toEqual({
      kind: 'messages_unread',
      count: 1,
      detail: null,
      dueDate: null,
      path: '/club/messages',
    })
  })

  it('drops anything else: unknown kinds, counts, paths outside /club and non-objects', () => {
    expect(actionOf(null)).toBeNull()
    expect(actionOf([ACTION])).toBeNull()
    expect(actionOf({ ...ACTION, kind: 'other' })).toBeNull()
    expect(actionOf({ ...ACTION, count: 0 })).toBeNull()
    expect(actionOf({ ...ACTION, count: 1.5 })).toBeNull()
    expect(actionOf({ ...ACTION, count: '2' })).toBeNull()
    expect(actionOf({ ...ACTION, path: 'https://evil.example/club' })).toBeNull()
    expect(actionOf({ ...ACTION, path: '/club/../backend' })).toBeNull()
    expect(actionOf({ ...ACTION, path: undefined })).toBeNull()
  })
})

describe('calendarEntryOf', () => {
  it('keeps a well-formed session with its instants in ISO form', () => {
    expect(calendarEntryOf(ENTRY)).toEqual(ENTRY)
    expect(calendarEntryOf({ ...ENTRY, startsAt: '2026-12-07T17:00:00+01:00', cancelled: 'yes' })).toEqual({
      ...ENTRY,
      startsAt: '2026-12-07T16:00:00.000Z',
      cancelled: false,
    })
    expect(calendarEntryOf({ ...ENTRY, personFirstName: undefined, cancelled: true })).toEqual({
      ...ENTRY,
      personFirstName: null,
      cancelled: true,
    })
  })

  it('drops a session missing a field or with a foreign path', () => {
    expect(calendarEntryOf('x')).toBeNull()
    for (const field of ['occurrenceId', 'title', 'startsAt', 'endsAt', 'timezone', 'path'] as const) {
      expect(calendarEntryOf({ ...ENTRY, [field]: undefined })).toBeNull()
    }
    expect(calendarEntryOf({ ...ENTRY, startsAt: 'not a date' })).toBeNull()
    expect(calendarEntryOf({ ...ENTRY, endsAt: 5 })).toBeNull()
    expect(calendarEntryOf({ ...ENTRY, title: '   ' })).toBeNull()
    expect(calendarEntryOf({ ...ENTRY, path: '//evil.example' })).toBeNull()
  })
})

describe('checkedList', () => {
  it('keeps the checked items of an array and answers nothing for anything else', () => {
    expect(checkedList([ACTION, { kind: 'x' }, ACTION], actionOf)).toEqual([ACTION, ACTION])
    expect(checkedList(undefined, actionOf)).toEqual([])
    expect(checkedList({ items: [ACTION] }, actionOf)).toEqual([])
  })
})

describe('mergeAgenda', () => {
  const at = (startsAt: string, clubShortName: string, occurrenceId: string) => ({
    startsAt,
    clubShortName,
    occurrenceId,
  })

  it('orders by start, then club, then session', () => {
    const merged = mergeAgenda([
      at('2026-12-08T10:00:00.000Z', 'Orlik', 'b'),
      at('2026-12-07T10:00:00.000Z', 'Orlik', 'c'),
      at('2026-12-07T10:00:00.000Z', 'Arabeska', 'z'),
      at('2026-12-07T10:00:00.000Z', 'Arabeska', 'a'),
    ])
    expect(merged.map((item) => `${item.clubShortName}:${item.occurrenceId}`)).toEqual([
      'Arabeska:a',
      'Arabeska:z',
      'Orlik:c',
      'Orlik:b',
    ])
  })

  it('caps a runaway answer', () => {
    const many = Array.from({ length: ALL_CLUBS_MAX_ENTRIES + 5 }, (_, index) =>
      at(`2026-12-07T10:00:00.000Z`, 'A', String(index).padStart(4, '0')),
    )
    expect(mergeAgenda(many)).toHaveLength(ALL_CLUBS_MAX_ENTRIES)
  })
})

describe('pendingCount', () => {
  it('sums the counts of the other clubs only', () => {
    expect(
      pendingCount([
        { current: true, items: [{ count: 5 }] },
        { current: false, items: [{ count: 2 }, { count: 1 }] },
        { current: false, items: [] },
      ]),
    ).toBe(3)
    expect(pendingCount([])).toBe(0)
  })
})

describe('all clubs — the grant check of one club', () => {
  const scope = { tenantId: 't-b', organizationId: 'o-b' }

  it('reads the current grants through the uncached check, on the entity manager it is given', async () => {
    const calls: unknown[][] = []
    const rbac = {
      userHasAllFeaturesWithEntityManager: (...args: unknown[]) => {
        calls.push(args)
        return Promise.resolve(true)
      },
      userHasAllFeatures: () => Promise.reject(new Error('the cached check is never used')),
    }
    const em = { fork: 'em-b' }
    const features = ['payments.view_own'] as const
    await expect(holdsCurrentGrant(rbac, em, 'user-b', features, scope)).resolves.toBe(true)
    expect(calls).toEqual([[em, 'user-b', ['payments.view_own'], scope]])
    expect(calls[0]?.[2]).not.toBe(features)
  })

  it('answers false when the current grants lack a feature', async () => {
    const rbac = { userHasAllFeaturesWithEntityManager: () => Promise.resolve(false) }
    await expect(holdsCurrentGrant(rbac, {}, 'user-b', ['communication.view'], scope)).resolves.toBe(false)
  })
})
