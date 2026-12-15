import { describe, expect, it } from '@jest/globals'
import {
  CORRECTION_REASON_MIN,
  SUBSTITUTION_KINDS,
  SUBSTITUTION_REASON_MAX,
  UNSETTLED_AFTER_HOURS,
  UNSTAFFED_WARNING_HOURS,
  absenceProblem,
  assignmentKind,
  canReportAbsence,
  correctionProblem,
  correctionWindowOpen,
  isUnsettled,
  leadsGroup,
  originalCoach,
  pickerOptions,
  reasonOrNull,
  substituteFor,
  substituteOptions,
  takeOverProblem,
  unsettledCutoff,
  unsettledEntries,
  unstaffedWarningDue,
  unstaffedWarningRecipients,
  unstaffedWarningWindow,
} from '../substitutions'

// E06-S13 (#95): the substitution rules — whose session it is, the kind of an assignment, when the assigned coach may
// report an absence, the substitute dialog's options and the "unsettled" predicate. Instants are fixed ISO strings.
const NOW = new Date('2026-11-06T12:00:00Z')

describe('substitution entries', () => {
  it('knows the four kinds, the 200-character reason and the 3-character correction reason', () => {
    expect(SUBSTITUTION_KINDS).toEqual(['absence_reported', 'substitute_assigned', 'coach_restored', 'coach_corrected'])
    expect(SUBSTITUTION_REASON_MAX).toBe(200)
    expect(CORRECTION_REASON_MIN).toBe(3)
  })

  it('stores a trimmed reason and nothing for a blank one', () => {
    expect(reasonOrNull('  Kurs trenerski ')).toBe('Kurs trenerski')
    expect(reasonOrNull('   ')).toBeNull()
    expect(reasonOrNull('')).toBeNull()
    expect(reasonOrNull(null)).toBeNull()
    expect(reasonOrNull(undefined)).toBeNull()
  })
})

describe('whose session it is', () => {
  const absence = { previousCoachPersonId: 'marek', newCoachPersonId: null }
  const substitute = { previousCoachPersonId: null, newCoachPersonId: 'bartek' }

  it('is the coach before the first entry, or the current coach without entries', () => {
    expect(originalCoach([absence, substitute], 'bartek')).toBe('marek')
    expect(originalCoach([], 'marek')).toBe('marek')
    expect(originalCoach([], null)).toBeNull()
    expect(originalCoach([substitute], 'bartek')).toBeNull()
  })

  it('restores the own coach and substitutes anyone else', () => {
    expect(assignmentKind([absence], null, 'marek')).toBe('coach_restored')
    expect(assignmentKind([absence], null, 'bartek')).toBe('substitute_assigned')
    // A direct change without an absence: the coach before it owns the session.
    expect(assignmentKind([], 'marek', 'bartek')).toBe('substitute_assigned')
    // A session planned without a coach has no own coach to restore.
    expect(assignmentKind([], null, 'bartek')).toBe('substitute_assigned')
  })

  it('names the own coach while a substitute leads the session', () => {
    expect(substituteFor([absence, substitute], 'bartek')).toBe('marek')
    expect(
      substituteFor([absence, substitute, { previousCoachPersonId: 'bartek', newCoachPersonId: 'marek' }], 'marek'),
    ).toBeNull()
    expect(substituteFor([absence], null)).toBeNull()
    expect(substituteFor([], 'marek')).toBeNull()
    expect(substituteFor([substitute], 'bartek')).toBeNull()
  })
})

describe('reporting an absence', () => {
  const start = new Date('2026-11-06T16:00:00Z')

  it('needs a planned session that has not started', () => {
    expect(absenceProblem({ status: 'planned', startAt: start }, NOW)).toBeNull()
    expect(absenceProblem({ status: 'cancelled', startAt: start }, NOW)).toBe('not_planned')
    expect(absenceProblem({ status: 'done', startAt: start }, NOW)).toBe('not_planned')
    expect(absenceProblem({ status: 'planned', startAt: NOW }, NOW)).toBe('started')
    expect(absenceProblem({ status: 'planned', startAt: new Date('2026-11-06T11:00:00Z') }, NOW)).toBe('started')
  })

  it('shows the button to the assigned coach only, while the absence is possible', () => {
    const occurrence = { status: 'planned', coachPersonId: 'marek', startAt: start.toISOString() }
    expect(canReportAbsence(occurrence, 'marek', NOW)).toBe(true)
    expect(canReportAbsence(occurrence, 'bartek', NOW)).toBe(false)
    expect(canReportAbsence(occurrence, null, NOW)).toBe(false)
    expect(canReportAbsence({ ...occurrence, coachPersonId: null }, 'marek', NOW)).toBe(false)
    expect(canReportAbsence({ ...occurrence, status: 'cancelled' }, 'marek', NOW)).toBe(false)
    expect(canReportAbsence({ ...occurrence, startAt: '2026-11-06T10:00:00Z' }, 'marek', NOW)).toBe(false)
    expect(canReportAbsence({ ...occurrence, startAt: 'not a date' }, 'marek', NOW)).toBe(false)
  })
})

describe('unsettled sessions', () => {
  it('counts a planned session 24 hours after its end', () => {
    expect(UNSETTLED_AFTER_HOURS).toBe(24)
    expect(unsettledCutoff(NOW).toISOString()).toBe('2026-11-05T12:00:00.000Z')
    expect(isUnsettled({ status: 'planned', endAt: '2026-11-05T12:00:00.000Z' }, NOW)).toBe(true)
    expect(isUnsettled({ status: 'planned', endAt: '2026-11-04T18:00:00.000Z' }, NOW)).toBe(true)
    expect(isUnsettled({ status: 'planned', endAt: '2026-11-05T12:00:01.000Z' }, NOW)).toBe(false)
    expect(isUnsettled({ status: 'done', endAt: '2026-11-01T18:00:00.000Z' }, NOW)).toBe(false)
    expect(isUnsettled({ status: 'cancelled', endAt: '2026-11-01T18:00:00.000Z' }, NOW)).toBe(false)
    expect(isUnsettled({ status: null, endAt: '2026-11-01T18:00:00.000Z' }, NOW)).toBe(false)
    expect(isUnsettled({ status: 'planned', endAt: null }, NOW)).toBe(false)
    expect(isUnsettled({ status: 'planned', endAt: 'soon' }, NOW)).toBe(false)
  })

  it('keeps the unsettled calendar entries, oldest first', () => {
    const entry = (id: string, startAt: string, endAt: string, status = 'planned') => ({
      id,
      occurrence: { status, startAt, endAt },
    })
    const entries = [
      entry('later', '2026-11-04T16:00:00Z', '2026-11-04T17:00:00Z'),
      entry('closed', '2026-11-01T16:00:00Z', '2026-11-01T17:00:00Z', 'done'),
      entry('earlier', '2026-11-02T16:00:00Z', '2026-11-02T17:00:00Z'),
      entry('yesterday', '2026-11-05T16:00:00Z', '2026-11-05T17:00:00Z'),
    ]
    expect(unsettledEntries(entries, NOW).map((item) => item.id)).toEqual(['earlier', 'later'])
  })
})

describe('substitute options', () => {
  const candidates = [
    { id: 'bartek', name: 'Bartek Nowak' },
    { id: 'marek', name: 'Marek Wiśniewski' },
    { id: 'piotr', name: 'Piotr Zieliński' },
  ]

  it('leaves out the current coach and carries the earliest session that keeps a coach busy', () => {
    const busy = [
      { id: 's2', coachPersonId: 'piotr', activityName: 'Orliki', startAt: new Date('2026-11-06T17:30:00Z') },
      { id: 's1', coachPersonId: 'piotr', activityName: 'Żaki', startAt: new Date('2026-11-06T17:00:00Z') },
      { id: 's3', coachPersonId: 'piotr', activityName: null, startAt: new Date('2026-11-06T18:00:00Z') },
    ]
    expect(substituteOptions(candidates, busy, 'marek')).toEqual([
      { id: 'bartek', name: 'Bartek Nowak', busy: null },
      {
        id: 'piotr',
        name: 'Piotr Zieliński',
        busy: { occurrenceId: 's1', activityName: 'Żaki', startAt: '2026-11-06T17:00:00.000Z' },
      },
    ])
  })

  it('offers everyone for a session without a coach', () => {
    expect(substituteOptions(candidates, [], null).map((option) => option.id)).toEqual(['bartek', 'marek', 'piotr'])
  })
})

describe('the unstaffed warning (E10-S07, REQ-A14)', () => {
  const session = (overrides: Partial<{ status: string; coachPersonId: string | null; startAt: Date }> = {}) => ({
    status: 'planned',
    coachPersonId: null,
    startAt: new Date('2026-11-06T13:30:00Z'),
    ...overrides,
  })

  it('looks two hours ahead', () => {
    expect(UNSTAFFED_WARNING_HOURS).toBe(2)
    expect(unstaffedWarningWindow(NOW)).toEqual({ after: NOW, until: new Date('2026-11-06T14:00:00Z') })
  })

  it('is due for a planned session without a coach starting within two hours', () => {
    expect(unstaffedWarningDue(session(), NOW)).toBe(true)
    expect(unstaffedWarningDue(session({ startAt: new Date('2026-11-06T14:00:00Z') }), NOW)).toBe(true)
  })

  it('is not due too early, after the start, with a coach or for a session that is not planned', () => {
    expect(unstaffedWarningDue(session({ startAt: new Date('2026-11-06T14:00:01Z') }), NOW)).toBe(false)
    expect(unstaffedWarningDue(session({ startAt: NOW }), NOW)).toBe(false)
    expect(unstaffedWarningDue(session({ coachPersonId: 'c' }), NOW)).toBe(false)
    expect(unstaffedWarningDue(session({ status: 'cancelled' }), NOW)).toBe(false)
  })

  it("warns the coordinators and the group's coaches and assistants, each once", () => {
    const roster = [
      { personId: 'p1', role: 'participant' },
      { personId: 'a1', role: 'assistant' },
      { personId: 'c1', role: 'coach' },
      { personId: 'k1', role: 'coach' },
    ]
    expect(unstaffedWarningRecipients(['k1', 'k2'], roster)).toEqual(['a1', 'c1', 'k1', 'k2'])
    expect(unstaffedWarningRecipients([], [])).toEqual([])
  })
})

describe('taking over (E10-S07, REQ-A14)', () => {
  const later = new Date('2026-11-06T14:00:00Z')

  it('allows a planned session without a coach until it ends', () => {
    expect(takeOverProblem({ status: 'planned', coachPersonId: null, endAt: later }, NOW)).toBeNull()
    expect(takeOverProblem({ status: 'planned', endAt: later }, NOW)).toBeNull()
  })

  it('refuses a session that is not planned, has ended or has a coach', () => {
    expect(takeOverProblem({ status: 'done', coachPersonId: null, endAt: later }, NOW)).toBe('not_planned')
    expect(takeOverProblem({ status: 'planned', coachPersonId: null, endAt: NOW }, NOW)).toBe('ended')
    expect(takeOverProblem({ status: 'planned', coachPersonId: 'c', endAt: later }, NOW)).toBe('has_coach')
  })

  it('needs a coach or assistant membership on the session date', () => {
    const roster = [
      { personId: 'p', role: 'participant' },
      { personId: 'a', role: 'assistant' },
      { personId: 'c', role: 'coach' },
    ]
    expect(leadsGroup(roster, 'a')).toBe(true)
    expect(leadsGroup(roster, 'c')).toBe(true)
    expect(leadsGroup(roster, 'p')).toBe(false)
    expect(leadsGroup(roster, 'x')).toBe(false)
  })
})

describe('the coach picker (E10-S08 #273)', () => {
  const busy = { occurrenceId: 'o-9', activityName: 'Training', startAt: '2026-11-06T17:00:00.000Z' }
  const options = [
    { id: 'a', name: 'Irena Adamska', busy },
    { id: 'b', name: 'Bartek Łukasik', busy: null },
    { id: 'c', name: 'Celina Bart', busy: null },
  ]

  it('lists the free coaches first, each half in the given order', () => {
    expect(pickerOptions(options, '').map((option) => option.id)).toEqual(['b', 'c', 'a'])
  })

  it('keeps the names in which every typed word starts a word, ignoring case and diacritics', () => {
    expect(pickerOptions(options, 'bar').map((option) => option.id)).toEqual(['b', 'c'])
    expect(pickerOptions(options, ' bart  luk ').map((option) => option.id)).toEqual(['b'])
    expect(pickerOptions(options, 'irena').map((option) => option.id)).toEqual(['a'])
    expect(pickerOptions(options, 'zenon')).toEqual([])
  })
})

// Coach substitutions spec phase 2 (#1582; REQ-CS06, DD-CS08): a closed session's coach is corrected in the club's
// current month or the month before it.
describe("correcting a closed session's coach (#1582)", () => {
  it('is open in the current and the previous month only', () => {
    expect(correctionWindowOpen('2026-12-01', '2026-12-14')).toBe(true)
    expect(correctionWindowOpen('2026-11-30', '2026-12-14')).toBe(true)
    expect(correctionWindowOpen('2026-11-01', '2026-12-01')).toBe(true)
    expect(correctionWindowOpen('2026-10-31', '2026-12-01')).toBe(false)
    expect(correctionWindowOpen('2027-01-02', '2026-12-14')).toBe(false)
  })

  it('crosses the year in January', () => {
    expect(correctionWindowOpen('2026-12-31', '2027-01-05')).toBe(true)
    expect(correctionWindowOpen('2026-11-30', '2027-01-05')).toBe(false)
  })

  it('names why a correction is refused', () => {
    expect(correctionProblem({ status: 'done', occurrenceDate: '2026-12-02' }, '2026-12-14')).toBeNull()
    expect(correctionProblem({ status: 'planned', occurrenceDate: '2026-12-02' }, '2026-12-14')).toBe('not_done')
    expect(correctionProblem({ status: 'cancelled', occurrenceDate: '2026-12-02' }, '2026-12-14')).toBe('not_done')
    expect(correctionProblem({ status: 'done', occurrenceDate: '2026-10-02' }, '2026-12-14')).toBe('window_closed')
  })
})
