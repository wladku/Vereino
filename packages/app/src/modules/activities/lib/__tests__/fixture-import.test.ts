import { describe, expect, it } from '@jest/globals'
import type { ImportSheet } from '@vereino/core'
import {
  classifyFixtures,
  detectTeams,
  fixtureColumns,
  fixtureKey,
  fixtureStampText,
  fixtureUndoBlockers,
  isWritable,
  matchesNotInFile,
  parseFixtureDate,
  parseFixtureTime,
  previewDigestText,
  readFixtureSheet,
  resolveOurTeam,
  type ClassifyContext,
  type ExistingMatch,
  type Fixture,
} from '../fixture-import'

// Fixture import spec phase 1 (#1853): REQ-FI01…FI04, REQ-FI06; DD-FI03…DD-FI09, DD-FI12.
const ZONE = 'Europe/Warsaw'
const NOW = new Date('2027-03-01T10:00:00Z')
const OUR = 'KS Victoria II'

function fixture(rowNo: number, date: string, time: string, home: string, away: string, extra: Partial<Fixture> = {}) {
  return { rowNo, date, time, home, away, venue: null, round: null, ...extra } satisfies Fixture
}

function match(overrides: Partial<ExistingMatch> & Pick<ExistingMatch, 'occurrenceId' | 'startAt'>): ExistingMatch {
  return {
    activityId: `a-${overrides.occurrenceId}`,
    key: null,
    endAt: new Date(overrides.startAt.getTime() + 120 * 60_000),
    placeId: 'pitch',
    venueName: null,
    isAway: false,
    opponentName: null,
    status: 'planned',
    blocked: false,
    updatedAt: '2027-02-01T00:00:00.000Z',
    ...overrides,
  }
}

function context(overrides: Partial<ClassifyContext> = {}): ClassifyContext {
  return {
    ourTeam: OUR,
    homePlaceId: 'pitch',
    places: new Map([
      ['boisko a', 'pitch'],
      ['hala', 'hall'],
    ]),
    matchMinutes: 120,
    timeZone: ZONE,
    now: NOW,
    existing: [],
    ...overrides,
  }
}

describe('fixtureColumns', () => {
  it('maps Polish and English headers in any order, ignoring case and diacritics', () => {
    expect(fixtureColumns(['GOŚĆ', 'Data', 'godzina', 'Gospodarz', 'Kolejka', 'Miejsce'])).toEqual({
      columns: { away: 0, date: 1, time: 2, home: 3, round: 4, venue: 5 },
      missing: [],
    })
    expect(fixtureColumns(['Date', 'Time', 'Home', 'Away', 'Date']).columns).toEqual({
      date: 0,
      time: 1,
      home: 2,
      away: 3,
    })
  })

  it('names the required columns a header lacks', () => {
    expect(fixtureColumns(['Data', 'Notes']).missing).toEqual(['time', 'home', 'away'])
  })
})

describe('parseFixtureDate', () => {
  it('reads dotted and ISO dates and refuses impossible ones', () => {
    expect(parseFixtureDate('13.3.2027', false)).toBe('2027-03-13')
    expect(parseFixtureDate('2027-03-13', false)).toBe('2027-03-13')
    expect(parseFixtureDate('31.02.2027', false)).toBeNull()
    expect(parseFixtureDate('next saturday', false)).toBeNull()
    expect(parseFixtureDate(null, false)).toBeNull()
    expect(parseFixtureDate(undefined, false)).toBeNull()
    expect(parseFixtureDate(true, false)).toBeNull()
  })

  it('reads XLSX serials of the 1900 and 1904 systems, the early 1900 serials and ignores a time fraction', () => {
    expect(parseFixtureDate(46459, false)).toBe('2027-03-13')
    expect(parseFixtureDate(46459.625, false)).toBe('2027-03-13')
    expect(parseFixtureDate(44997, true)).toBe('2027-03-13')
    expect(parseFixtureDate(59, false)).toBe('1900-02-28')
    expect(parseFixtureDate(0.5, false)).toBeNull()
  })
})

describe('parseFixtureTime', () => {
  it('reads wall times and XLSX time fractions', () => {
    expect(parseFixtureTime('15:00')).toBe('15:00')
    expect(parseFixtureTime('9.30')).toBe('09:30')
    expect(parseFixtureTime('17:45:00')).toBe('17:45')
    expect(parseFixtureTime(0.625)).toBe('15:00')
    expect(parseFixtureTime(46459.4375)).toBe('10:30')
  })

  it('tells a missing time from an invalid one', () => {
    expect(parseFixtureTime(null)).toBe('missing')
    expect(parseFixtureTime(undefined)).toBe('missing')
    expect(parseFixtureTime('  ')).toBe('missing')
    expect(parseFixtureTime('24:00')).toBe('invalid')
    expect(parseFixtureTime('12:60')).toBe('invalid')
    expect(parseFixtureTime('afternoon')).toBe('invalid')
    expect(parseFixtureTime(0.99999)).toBe('invalid')
  })
})

describe('readFixtureSheet', () => {
  const sheet = (rows: Array<Array<string | number | null>>, date1904 = false): ImportSheet => ({
    header: ['Data', 'Godzina', 'Gospodarz', 'Gość', 'Miejsce', 'Kolejka'],
    rows: rows.map((cells, index) => ({ rowNo: index + 2, cells })),
    date1904,
  })
  const columns = fixtureColumns(['Data', 'Godzina', 'Gospodarz', 'Gość', 'Miejsce', 'Kolejka']).columns

  it('reads a full row with venue and round', () => {
    expect(readFixtureSheet(sheet([['13.03.2027', '15:00', OUR, 'Orzeł Wólka', 'Boisko A', '5']]), columns)).toEqual([
      {
        rowNo: 2,
        fixture: fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł Wólka', { venue: 'Boisko A', round: '5' }),
      },
    ])
  })

  it('names the row error and its column, keeping the raw cells', () => {
    const rows = readFixtureSheet(
      sheet([
        ['soon', '15:00', OUR, 'A', null, null],
        ['13.03.2027', null, OUR, 'A', null, null],
        ['13.03.2027', 'later', OUR, 'A', null, null],
        ['13.03.2027', '15:00', null, 'A', null, null],
        ['13.03.2027', '15:00', OUR, '--', null, null],
        ['13.03.2027', '15:00', OUR, null, null, null],
        ['13.03.2027', '15:00', 'Orzeł', 'ORZEL', null, null],
      ]),
      columns,
    )
    expect(rows.map((row) => row.error)).toEqual([
      { code: 'date_invalid', column: 'date' },
      { code: 'time_missing', column: 'time' },
      { code: 'time_invalid', column: 'time' },
      { code: 'teams_missing', column: 'home' },
      { code: 'teams_missing', column: 'away' },
      { code: 'teams_missing', column: 'away' },
      { code: 'same_team_twice', column: 'away' },
    ])
    expect(rows[1].raw).toEqual({ date: '13.03.2027', time: null, home: OUR, away: 'A' })
  })

  it('treats a column the header lacks as empty', () => {
    const rows = readFixtureSheet(sheet([['13.03.2027', '15:00', OUR, 'A', null, null]]), {
      date: 0,
      time: 1,
      home: 2,
      away: 3,
    })
    expect(rows[0].fixture).toEqual(fixture(2, '2027-03-13', '15:00', OUR, 'A'))
  })
})

describe('detectTeams and resolveOurTeam', () => {
  it('detects the one name present in every row, most frequent names first', () => {
    const fixtures = [
      fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł Wólka'),
      fixture(3, '2027-03-20', '15:00', 'Polonia', 'ks victoria ii'),
      fixture(4, '2027-03-27', '15:00', OUR, 'Polonia'),
    ]
    expect(detectTeams(fixtures)).toEqual({ teamNames: [OUR, 'Polonia', 'Orzeł Wólka'], detected: OUR })
    expect(resolveOurTeam([OUR, 'Polonia'], 'KS VICTORIA ii')).toBe(OUR)
    expect(resolveOurTeam([OUR, 'Polonia'], 'Unknown')).toBeNull()
  })

  it('detects nothing for no rows or two names in every row', () => {
    expect(detectTeams([])).toEqual({ teamNames: [], detected: null })
    expect(detectTeams([fixture(2, '2027-03-13', '15:00', 'A', 'B')]).detected).toBeNull()
  })
})

describe('fixtureKey', () => {
  it('holds the date, our side and the normalized opponent', () => {
    expect(fixtureKey('2027-03-13', 'H', 'Orzeł  Wólka')).toBe('v1|2027-03-13|H|orzel wolka')
  })
})

describe('classifyFixtures', () => {
  const at = (date: string, time: string) => new Date(`${date}T${time}:00+01:00`)

  it('makes a home row new at the home place and an away row new at the typed venue or the opponent', () => {
    const rows = classifyFixtures(
      [
        fixture(3, '2027-03-20', '11:00', 'Polonia', OUR, { venue: 'Stadion Polonii', round: '6' }),
        fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł Wólka'),
        fixture(4, '2027-03-27', '11:00', 'Sparta', OUR),
        fixture(5, '2027-04-03', '11:00', OUR, 'Sparta', { venue: 'Hala' }),
      ],
      context(),
    )
    expect(rows.map((row) => [row.rowNo, row.classification])).toEqual([
      [2, 'new'],
      [3, 'new'],
      [4, 'new'],
      [5, 'new'],
    ])
    expect(rows[0]).toMatchObject({
      key: 'v1|2027-03-13|H|orzel wolka',
      target: {
        startAt: '2027-03-13T14:00:00.000Z',
        endAt: '2027-03-13T16:00:00.000Z',
        placeId: 'pitch',
        venueName: null,
        isAway: false,
        opponent: 'Orzeł Wólka',
        name: `${OUR} – Orzeł Wólka`,
        description: null,
      },
    })
    expect(rows[1].target).toMatchObject({
      placeId: null,
      venueName: 'Stadion Polonii',
      isAway: true,
      description: '6',
    })
    expect(rows[2].target).toMatchObject({ venueName: 'Sparta', isAway: true })
    expect(rows[3].target).toMatchObject({ placeId: 'hall' })
  })

  it('lists rows of other teams, past rows, duplicates and place problems', () => {
    const rows = classifyFixtures(
      [
        fixture(2, '2027-03-13', '15:00', 'Polonia', 'Sparta'),
        fixture(3, '2027-02-13', '15:00', OUR, 'Polonia'),
        fixture(4, '2027-03-13', '15:00', OUR, 'Orzeł'),
        fixture(5, '2027-03-13', '17:00', OUR, 'ORZEŁ'),
        fixture(6, '2027-03-20', '15:00', OUR, 'Sparta', { venue: 'Nowhere' }),
      ],
      context(),
    )
    expect(rows.map((row) => [row.classification, row.error?.code ?? null])).toEqual([
      ['not_our_team', null],
      ['past', null],
      ['new', null],
      ['error', 'duplicate_in_file'],
      ['error', 'place_unknown'],
    ])
    const noPlace = classifyFixtures([fixture(2, '2027-03-13', '15:00', OUR, 'A')], context({ homePlaceId: null }))
    expect(noPlace[0].error).toEqual({ code: 'place_required', column: 'venue' })
  })

  it('leaves an unchanged keyed match alone and updates a changed one with its changes', () => {
    const existing = [
      match({ occurrenceId: 'o1', key: 'v1|2027-03-13|H|orzel wolka', startAt: at('2027-03-13', '15:00') }),
      match({
        occurrenceId: 'o2',
        key: 'v1|2027-03-20|A|polonia',
        startAt: at('2027-03-20', '17:00'),
        placeId: null,
        venueName: 'Polonia',
        isAway: true,
      }),
      match({
        occurrenceId: 'o3',
        key: 'v1|2027-03-27|H|sparta',
        startAt: at('2027-03-27', '17:00'),
        status: 'cancelled',
      }),
    ]
    const rows = classifyFixtures(
      [
        fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł Wólka'),
        fixture(3, '2027-03-20', '15:00', 'Polonia', OUR, { venue: 'Stadion' }),
        fixture(4, '2027-03-27', '15:00', OUR, 'Sparta'),
      ],
      context({ existing }),
    )
    expect(rows.map((row) => row.classification)).toEqual(['unchanged', 'updated', 'unchanged'])
    expect(rows[1].changes).toEqual(['start', 'end', 'venue'])
    expect(rows[1].existing).toEqual({
      activityId: 'a-o2',
      occurrenceId: 'o2',
      startAt: '2027-03-20T16:00:00.000Z',
      endAt: '2027-03-20T18:00:00.000Z',
      updatedAt: '2027-02-01T00:00:00.000Z',
    })
    const placeMoved = classifyFixtures(
      [fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł Wólka', { venue: 'Hala' })],
      context({ existing }),
    )
    expect(placeMoved[0].changes).toEqual(['place'])
  })

  it('keeps a hand-typed away venue when the file names none', () => {
    const existing = [
      match({
        occurrenceId: 'o1',
        key: 'v1|2027-03-20|A|polonia',
        startAt: at('2027-03-20', '15:00'),
        placeId: null,
        venueName: 'Stadion Polonii',
        isAway: true,
      }),
    ]
    const rows = classifyFixtures([fixture(2, '2027-03-20', '15:00', 'Polonia', OUR)], context({ existing }))
    expect(rows[0].classification).toBe('unchanged')
  })

  it('adopts exactly one hand-typed match of the same day, opponent and side (DD-FI04)', () => {
    const existing = [
      match({ occurrenceId: 'o1', startAt: at('2027-03-13', '14:00'), opponentName: 'ORZEŁ wólka' }),
      match({
        occurrenceId: 'o2',
        startAt: at('2027-03-20', '15:00'),
        opponentName: 'Polonia',
        isAway: true,
        placeId: null,
        venueName: 'Polonia',
      }),
    ]
    const rows = classifyFixtures(
      [fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł Wólka'), fixture(3, '2027-03-20', '15:00', 'Polonia', OUR)],
      context({ existing }),
    )
    expect(rows[0]).toMatchObject({
      classification: 'adopted',
      changes: ['start', 'end'],
      existing: { occurrenceId: 'o1' },
    })
    expect(rows[1]).toMatchObject({ classification: 'adopted', changes: [] })
  })

  it('never adopts a match without opponent, a second candidate or one of the other side; it shows it as possible', () => {
    const noOpponent = [match({ occurrenceId: 'o1', startAt: at('2027-03-13', '15:00') })]
    const two = [
      match({ occurrenceId: 'o1', startAt: at('2027-03-13', '12:00'), opponentName: 'Orzeł' }),
      match({ occurrenceId: 'o2', startAt: at('2027-03-13', '18:00'), opponentName: 'orzel' }),
    ]
    const otherSide = [
      match({ occurrenceId: 'o1', startAt: at('2027-03-13', '15:00'), opponentName: 'Orzeł', isAway: true }),
    ]
    const done = [
      match({ occurrenceId: 'o1', startAt: at('2027-03-13', '15:00'), opponentName: 'Orzeł', status: 'done' }),
    ]
    for (const existing of [noOpponent, two, otherSide]) {
      const [row] = classifyFixtures([fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł')], context({ existing }))
      expect(row).toMatchObject({ classification: 'new', possibleMatch: { occurrenceId: 'o1' } })
    }
    const [row] = classifyFixtures([fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł')], context({ existing: done }))
    expect(row.classification).toBe('new')
    expect(row.possibleMatch).toBeUndefined()
  })

  it('adopts a hand-typed match for one row only', () => {
    const existing = [match({ occurrenceId: 'o1', startAt: at('2027-03-13', '15:00'), opponentName: 'Orzeł' })]
    const rows = classifyFixtures(
      [
        fixture(2, '2027-03-13', '15:00', OUR, 'Orzeł'),
        fixture(3, '2027-03-13', '18:00', 'Orzeł', OUR, { venue: 'X' }),
      ],
      context({
        existing: [
          ...existing,
          match({ occurrenceId: 'o2', startAt: at('2027-03-13', '18:00'), opponentName: 'Orzeł', isAway: true }),
        ],
      }),
    )
    expect(rows.map((row) => row.classification)).toEqual(['adopted', 'adopted'])
  })

  it('moves a postponed match on its exact pattern, also from a past date (DD-FI12)', () => {
    const existing = [
      match({ occurrenceId: 'o1', key: 'v1|2027-02-20|H|orzel wolka', startAt: at('2027-02-20', '15:00') }),
    ]
    const [row] = classifyFixtures([fixture(2, '2027-04-02', '17:00', OUR, 'Orzeł Wólka')], context({ existing }))
    expect(row).toMatchObject({
      classification: 'moved',
      key: 'v1|2027-04-02|H|orzel wolka',
      changes: ['start', 'end'],
      existing: { occurrenceId: 'o1' },
    })
  })

  it('does not move outside the pattern: attendance, not planned, two candidates, the old key in the file, two claimants', () => {
    const old = (overrides: Partial<ExistingMatch> = {}) =>
      match({
        occurrenceId: 'o1',
        key: 'v1|2027-02-20|H|orzel wolka',
        startAt: at('2027-02-20', '15:00'),
        ...overrides,
      })
    const row = fixture(2, '2027-04-02', '17:00', OUR, 'Orzeł Wólka')
    const cases: ExistingMatch[][] = [
      [old({ blocked: true })],
      [old({ status: 'done' })],
      [old(), match({ occurrenceId: 'o2', key: 'v1|2027-05-20|H|orzel wolka', startAt: at('2027-05-20', '15:00') })],
    ]
    for (const existing of cases) {
      expect(classifyFixtures([row], context({ existing }))[0].classification).toBe('new')
    }
    const withOld = classifyFixtures(
      [row, fixture(3, '2027-02-20', '15:00', OUR, 'Orzeł Wólka')],
      context({ existing: [old()] }),
    )
    expect(withOld.map((entry) => entry.classification)).toEqual(['new', 'past'])
    const claimants = classifyFixtures(
      [row, fixture(3, '2027-04-09', '17:00', OUR, 'Orzeł Wólka')],
      context({ existing: [old()] }),
    )
    expect(claimants.map((entry) => entry.classification)).toEqual(['new', 'new'])
  })
})

describe('matchesNotInFile', () => {
  it('lists keyed planned future matches no row produced or moved, soonest first', () => {
    const future = (id: string, date: string, key: string | null, overrides: Partial<ExistingMatch> = {}) =>
      match({ occurrenceId: id, key, startAt: new Date(`${date}T14:00:00Z`), ...overrides })
    const existing = [
      future('o4', '2027-04-10', 'v1|2027-04-10|H|d'),
      future('o1', '2027-03-13', 'v1|2027-03-13|H|a'),
      future('o2', '2027-03-20', 'v1|2027-03-20|H|b'),
      future('o3', '2027-03-27', null),
      future('o5', '2027-02-01', 'v1|2027-02-01|H|e'),
      future('o6', '2027-04-17', 'v1|2027-04-17|H|f', { status: 'cancelled' }),
      future('o7', '2027-04-24', 'v1|2027-04-24|H|g'),
    ]
    const rows = classifyFixtures(
      [
        fixture(2, '2027-03-13', '15:00', OUR, 'A'),
        fixture(3, '2027-05-01', '15:00', OUR, 'G'),
        fixture(4, '2027-05-08', '15:00', 'X', 'Y'),
        fixture(5, '2027-05-15', '15:00', OUR, 'H'),
      ],
      context({ existing }),
    )
    expect(rows.map((row) => row.classification)).toEqual(['unchanged', 'moved', 'not_our_team', 'new'])
    expect(matchesNotInFile(rows, existing, NOW).map((row) => row.occurrenceId)).toEqual(['o2', 'o4'])
  })
})

describe('stamps and the preview digest', () => {
  it('stamps a writable row with its key, target session and values; digests kept rows only, in row order', () => {
    const [row] = classifyFixtures([fixture(2, '2027-03-13', '15:00', OUR, 'A', { round: '5' })], context())
    expect(JSON.parse(fixtureStampText(row))).toEqual([
      2,
      'v1|2027-03-13|H|a',
      'new',
      null,
      null,
      '2027-03-13T14:00:00.000Z',
      '2027-03-13T16:00:00.000Z',
      'pitch',
      null,
      false,
      'A',
      `${OUR} – A`,
      '5',
    ])
    const existing = [
      match({ occurrenceId: 'o1', key: 'v1|2027-03-13|H|a', startAt: new Date('2027-03-13T15:00:00Z') }),
    ]
    const [updated] = classifyFixtures([fixture(2, '2027-03-13', '15:00', OUR, 'A')], context({ existing }))
    expect((JSON.parse(fixtureStampText(updated)) as unknown[]).slice(2, 5)).toEqual([
      'updated',
      'o1',
      '2027-02-01T00:00:00.000Z',
    ])
    const noKey = { ...row, key: undefined }
    expect((JSON.parse(fixtureStampText(noKey)) as unknown[])[1]).toBeNull()
    expect(
      previewDigestText(
        [
          { rowNo: 5, stamp: 'e' },
          { rowNo: 2, stamp: 'b' },
          { rowNo: 3, stamp: null },
          { rowNo: 4 },
          { rowNo: 6, stamp: 'f' },
        ],
        [6, 2, 3, 4],
      ),
    ).toBe('2:b\n6:f')
  })

  it('writes only new, adopted, updated and moved rows', () => {
    expect(['new', 'adopted', 'updated', 'moved'].every((value) => isWritable(value as never))).toBe(true)
    expect(isWritable('unchanged')).toBe(false)
    expect(isWritable('conflict')).toBe(false)
  })
})

describe('fixtureUndoBlockers (REQ-FI07, DD-FI13)', () => {
  const created = (overrides: Partial<Parameters<typeof fixtureUndoBlockers>[0][number]> = {}) => ({
    activityId: 'a1',
    occurrenceId: 'o1',
    status: 'planned',
    scoreHome: null,
    scoreAway: null,
    hasAttendance: false,
    ...overrides,
  })

  it('lets an unused import be undone', () => {
    expect(fixtureUndoBlockers([created(), created({ status: 'cancelled' })], [])).toEqual([])
    expect(fixtureUndoBlockers([], [{ activityId: 'a2', occurrenceId: 'o2', status: 'planned' }])).toEqual([])
  })

  it('names every created match with attendance, a score or a completed session', () => {
    expect(fixtureUndoBlockers([created({ hasAttendance: true })], [])).toEqual([
      { kind: 'attendance', activityId: 'a1', occurrenceId: 'o1' },
    ])
    expect(fixtureUndoBlockers([created({ scoreHome: 1 }), created({ occurrenceId: 'o3', scoreAway: 0 })], [])).toEqual(
      [
        { kind: 'score', activityId: 'a1', occurrenceId: 'o1' },
        { kind: 'score', activityId: 'a1', occurrenceId: 'o3' },
      ],
    )
    expect(fixtureUndoBlockers([created({ status: 'completed' })], [])).toEqual([
      { kind: 'completed', activityId: 'a1', occurrenceId: 'o1' },
    ])
  })

  it('refuses when a touched session is no longer planned or no longer exists', () => {
    expect(
      fixtureUndoBlockers(
        [],
        [
          { activityId: 'a2', occurrenceId: 'o2', status: 'cancelled' },
          { activityId: 'a3', occurrenceId: 'o3', status: null },
        ],
      ),
    ).toEqual([
      { kind: 'not_planned', activityId: 'a2', occurrenceId: 'o2' },
      { kind: 'not_planned', activityId: 'a3', occurrenceId: 'o3' },
    ])
  })
})
