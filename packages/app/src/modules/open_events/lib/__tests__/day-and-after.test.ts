import { describe, expect, it } from '@jest/globals'
import { arrivedCount, checkInOpen, checkInValues, checkInWindow } from '../check-in'
import {
  CSV_BOM,
  byAcceptance,
  csvField,
  minorToDecimal,
  startListCsv,
  startListFileName,
  type StartListCsvLabels,
  type StartListRow,
} from '../start-list'
import { MAX_PLACE, orderedStandings, standingsProblem, standingsVersion } from '../standings'

const ZONE = 'Europe/Warsaw'

describe('check-in (M-OE4, REQ-OE13; #1114)', () => {
  it('opens the day before the first day and closes after the day after the last, in the club zone', () => {
    // 2026-12-12 00:30 Warsaw is 2026-12-11 23:30 UTC: the club day counts, not the UTC one.
    const window = checkInWindow(new Date('2026-12-11T23:30:00Z'), new Date('2026-12-13T15:00:00Z'), ZONE)
    expect(window).toEqual({ from: '2026-12-11', to: '2026-12-14' })
    expect(checkInOpen(window, '2026-12-10')).toBe(false)
    expect(checkInOpen(window, '2026-12-11')).toBe(true)
    expect(checkInOpen(window, '2026-12-14')).toBe(true)
    expect(checkInOpen(window, '2026-12-15')).toBe(false)
  })

  it('uses the start as the end without one, and has no window without a start', () => {
    expect(checkInWindow(new Date('2026-12-12T09:00:00Z'), null, ZONE)).toEqual({
      from: '2026-12-11',
      to: '2026-12-13',
    })
    expect(checkInWindow(null, new Date('2026-12-12T09:00:00Z'), ZONE)).toBeNull()
    expect(checkInOpen(null, '2026-12-12')).toBe(false)
  })

  it('stores the players of an arrived team, one player for an individual entry, nothing when not arrived', () => {
    expect(checkInValues('team', { arrived: true, players: 8 }, 10)).toEqual({ checkedIn: true, players: 8 })
    expect(checkInValues('team', { arrived: true }, 10)).toEqual({ checkedIn: true, players: 10 })
    expect(checkInValues('team', { arrived: true, players: null }, null)).toEqual({ checkedIn: true, players: null })
    expect(checkInValues('individual', { arrived: true, players: 3 }, null)).toEqual({
      checkedIn: true,
      players: null,
    })
    expect(checkInValues('team', { arrived: false, players: 8 }, 10)).toEqual({ checkedIn: false, players: null })
  })

  it('counts the arrived entries', () => {
    expect(arrivedCount([{ checkedInAt: '2026-12-12T09:00:00Z' }, { checkedInAt: null }])).toEqual({
      arrived: 1,
      total: 2,
    })
    expect(arrivedCount([])).toEqual({ arrived: 0, total: 0 })
  })
})

const LABELS: StartListCsvLabels = {
  decimalSeparator: ',',
  yes: 'tak',
  no: 'nie',
  team: ['Nr', 'Drużyna', 'Klub', 'Zawodnicy', 'Kontakt', 'Telefon', 'Opłata', 'Opłacone'],
  individual: ['Nr', 'Dziecko', 'Rocznik', 'Klub', 'Opiekun', 'Telefon', 'Opłata', 'Opłacone'],
}

const row = (input: Partial<StartListRow>): StartListRow => ({
  number: 1,
  kind: 'team',
  teamName: null,
  clubName: null,
  playersCount: null,
  childName: null,
  birthYear: null,
  childClubName: null,
  contactName: 'Jan Kowalski',
  contactPhone: '+48600100200',
  feeAmount: null,
  feeState: 'none',
  ...input,
})

describe('start list (M-OE5, REQ-OE12; #1114)', () => {
  it('orders by the decision, then the confirmation, the creation and the id', () => {
    const at = (iso: string | null) => (iso ? new Date(iso) : null)
    const rows = [
      { id: 'd', decidedAt: null, confirmedAt: null, createdAt: new Date('2026-12-01T10:00:00Z') },
      { id: 'c', decidedAt: at('2026-12-02T10:00:00Z'), confirmedAt: null, createdAt: new Date('2026-12-01') },
      {
        id: 'b',
        decidedAt: at('2026-12-01T10:00:00Z'),
        confirmedAt: at('2026-12-01T09:00:00Z'),
        createdAt: new Date(0),
      },
      {
        id: 'a',
        decidedAt: at('2026-12-01T10:00:00Z'),
        confirmedAt: at('2026-12-01T08:00:00Z'),
        createdAt: new Date(5),
      },
      { id: 'f', decidedAt: null, confirmedAt: null, createdAt: new Date('2026-12-01T10:00:00Z') },
      { id: 'e', decidedAt: null, confirmedAt: null, createdAt: new Date('2026-11-30T10:00:00Z') },
    ]
    expect([...rows].sort(byAcceptance).map((entry) => entry.id)).toEqual(['a', 'b', 'c', 'e', 'd', 'f'])
  })

  it('neutralises formulas and quotes separators, quotes and line breaks', () => {
    expect(csvField('Orlik')).toBe('Orlik')
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvField('+48')).toBe("'+48")
    expect(csvField('a;b')).toBe('"a;b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('two\nlines')).toBe('"two\nlines"')
    expect(csvField('-x;y')).toBe(`"'-x;y"`)
  })

  it('writes minor units with two decimals and either separator', () => {
    expect(minorToDecimal(15000, '.')).toBe('150.00')
    expect(minorToDecimal(5, ',')).toBe('0,05')
    expect(minorToDecimal(-1234, ',')).toBe('-12,34')
  })

  it('writes a BOM and one block per category with the columns of its kind', () => {
    const csv = startListCsv(
      [
        {
          name: 'Rocznik 2016',
          kind: 'team',
          rows: [
            row({ teamName: 'Orlik', clubName: 'KS Wola', playersCount: 10, feeAmount: 15000, feeState: 'paid' }),
            row({ number: 2, teamName: 'Sparta; B', clubName: null, feeAmount: 15000, feeState: 'due' }),
          ],
        },
        {
          name: 'Trening 2014',
          kind: 'individual',
          rows: [row({ kind: 'individual', childName: 'Zosia Nowak', birthYear: 2014, childClubName: 'UKS' })],
        },
      ],
      LABELS,
    )
    expect(csv.startsWith(CSV_BOM)).toBe(true)
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Rocznik 2016',
      'Nr;Drużyna;Klub;Zawodnicy;Kontakt;Telefon;Opłata;Opłacone',
      "1;Orlik;KS Wola;10;Jan Kowalski;'+48600100200;150,00;tak",
      `2;"Sparta; B";;;Jan Kowalski;'+48600100200;150,00;nie`,
      '',
      'Trening 2014',
      'Nr;Dziecko;Rocznik;Klub;Opiekun;Telefon;Opłata;Opłacone',
      "1;Zosia Nowak;2014;UKS;Jan Kowalski;'+48600100200;;",
      '',
    ])
  })

  it('writes only the BOM for no categories', () => {
    expect(startListCsv([], LABELS)).toBe(CSV_BOM)
  })

  it('names the file after the event', () => {
    expect(startListFileName('Turniej Mikołajkowy — Łódź 2026')).toBe('turniej-mikolajkowy-lodz-2026-start-list.csv')
    expect(startListFileName('***')).toBe('start-list.csv')
    expect(startListFileName(`${'a'.repeat(59)} b`)).toBe(`${'a'.repeat(59)}-start-list.csv`)
  })
})

describe('standings (BR-OE10, REQ-OE15; #1114)', () => {
  const accepted = ['e1', 'e2', 'e3']

  it('accepts places 1…n with ties and unplaced teams', () => {
    expect(
      standingsProblem(
        'team',
        [
          { entryId: 'e1', place: 1 },
          { entryId: 'e2', place: 1 },
        ],
        accepted,
        true,
      ),
    ).toBeNull()
    expect(standingsProblem('team', [], accepted, false)).toBeNull()
  })

  it('refuses individual categories, duplicates, unknown entries, places out of range and empty publishing', () => {
    expect(standingsProblem('individual', [], accepted, false)).toBe('standings_invalid')
    expect(standingsProblem('team', [], accepted, true)).toBe('standings_invalid')
    expect(
      standingsProblem(
        'team',
        [
          { entryId: 'e1', place: 1 },
          { entryId: 'e1', place: 2 },
        ],
        accepted,
        false,
      ),
    ).toBe('standings_invalid')
    expect(standingsProblem('team', [{ entryId: 'x', place: 1 }], accepted, false)).toBe('standings_invalid')
    expect(standingsProblem('team', [{ entryId: 'e1', place: 0 }], accepted, false)).toBe('standings_invalid')
    expect(standingsProblem('team', [{ entryId: 'e1', place: 4 }], accepted, false)).toBe('standings_invalid')
    expect(standingsProblem('team', [{ entryId: 'e1', place: 1.5 }], accepted, false)).toBe('standings_invalid')
  })

  it('caps the places at 200', () => {
    const many = Array.from({ length: MAX_PLACE + 5 }, (_, index) => `e${String(index)}`)
    expect(standingsProblem('team', [{ entryId: 'e0', place: MAX_PLACE }], many, false)).toBeNull()
    expect(standingsProblem('team', [{ entryId: 'e0', place: MAX_PLACE + 1 }], many, false)).toBe('standings_invalid')
  })

  it('versions the rows by their latest change', () => {
    expect(standingsVersion([])).toBeNull()
    expect(
      standingsVersion([
        { updatedAt: new Date('2026-12-12T10:00:00Z') },
        { updatedAt: new Date('2026-12-12T11:00:00Z') },
      ]),
    ).toBe('2026-12-12T11:00:00.000Z')
  })

  it('orders by place, ties by team name', () => {
    expect(
      orderedStandings([
        { place: 2, teamName: 'Orlik', clubName: null },
        { place: 1, teamName: 'Sparta', clubName: 'Sparta' },
        { place: 1, teamName: 'Lechia', clubName: null },
      ]).map((line) => line.teamName),
    ).toEqual(['Lechia', 'Sparta', 'Orlik'])
  })
})
