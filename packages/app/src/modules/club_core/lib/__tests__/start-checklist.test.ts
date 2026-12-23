import { describe, expect, it } from '@jest/globals'
import {
  CLUB_HELP_BASE,
  CLUB_START_CONTRIBUTOR_TIMEOUT_MS,
  clubHelpHref,
  START_STATE_BADGE,
  checklistResponse,
  setUpClubName,
  startExtraLinkKey,
  clubCoreStartAnswer,
  settleWithin,
} from '../start-checklist'

// The `club_core` rules, the time limit of one contributor and the route's answer of the "Start of the club" checklist
// (club start checklist spec steps 1, 2 and 9, DD-CS06; #1843).

const facts = {
  shortName: 'KS Victoria',
  bankAccount: '61109010140000071219812874',
  contactPhone: '+48 600 100 200',
  clubPagePublished: true,
  activeSections: 1,
  places: 1,
}

describe('clubCoreStartAnswer', () => {
  it('marks every step done for a set-up club', () => {
    expect(clubCoreStartAnswer(facts)).toEqual({
      settings: { done: true },
      structure: { done: true },
      club_page: { done: true },
    })
  })

  it('needs the short name, the bank account and the phone, each not blank (Q-CS01)', () => {
    expect(clubCoreStartAnswer({ ...facts, shortName: null }).settings).toEqual({ done: false })
    expect(clubCoreStartAnswer({ ...facts, bankAccount: '  ' }).settings).toEqual({ done: false })
    expect(clubCoreStartAnswer({ ...facts, contactPhone: null }).settings).toEqual({ done: false })
  })

  it('needs an active section and a place for the structure, and the published page', () => {
    expect(clubCoreStartAnswer({ ...facts, activeSections: 0 }).structure).toEqual({ done: false })
    expect(clubCoreStartAnswer({ ...facts, places: 0 }).structure).toEqual({ done: false })
    expect(clubCoreStartAnswer({ ...facts, clubPagePublished: false }).club_page).toEqual({ done: false })
  })
})

describe('settleWithin', () => {
  it('passes an answer through', async () => {
    await expect(settleWithin(() => Promise.resolve({ season: { done: true } }), 1000)).resolves.toEqual({
      status: 'answered',
      steps: { season: { done: true } },
    })
  })

  it('turns a throw, a rejection and a timeout into failed', async () => {
    await expect(
      settleWithin(() => {
        throw new Error('boom')
      }, 1000),
    ).resolves.toEqual({ status: 'failed' })
    await expect(settleWithin(() => Promise.reject(new Error('boom')), 1000)).resolves.toEqual({ status: 'failed' })
    await expect(settleWithin(() => new Promise(() => undefined), 5)).resolves.toEqual({ status: 'failed' })
  })

  it('has the spec limit of 3 s (DD-CS06)', () => {
    expect(CLUB_START_CONTRIBUTOR_TIMEOUT_MS).toBe(3000)
  })
})

describe('checklistResponse', () => {
  it('drops the dropped keys and always gives extra links', () => {
    const line = {
      key: 'settings',
      module: 'club_core',
      position: 1,
      required: true,
      href: '/backend/club/settings',
      labelKey: 'a',
      hintKey: 'b',
      state: 'done' as const,
    }
    expect(
      checklistResponse({
        items: [line, { ...line, key: 'structure', extraHrefs: ['/backend/club/places'] }],
        requiredDone: 2,
        requiredTotal: 2,
        complete: true,
        dropped: [{ module: 'club_core', key: 'x' }],
      }),
    ).toEqual({
      items: [
        { ...line, extraHrefs: [] },
        { ...line, key: 'structure', extraHrefs: ['/backend/club/places'] },
      ],
      requiredDone: 2,
      requiredTotal: 2,
      complete: true,
    })
  })
})

describe('widget helpers', () => {
  it('maps each state to its badge variant', () => {
    expect(START_STATE_BADGE).toEqual({ done: 'success', open: 'neutral', unknown: 'warning' })
  })

  it('names the extra links next to the title key', () => {
    expect(startExtraLinkKey('club_core.startChecklist.steps.structure.title', 0)).toBe(
      'club_core.startChecklist.steps.structure.extra.0',
    )
  })

  it('takes the trimmed short name, or null for the generic text', () => {
    expect(setUpClubName(' KS Victoria ')).toBe('KS Victoria')
    expect(setUpClubName('  ')).toBeNull()
    expect(setUpClubName(null)).toBeNull()
  })

  it('links the help index in Polish for a Polish locale and in English otherwise (#1877)', () => {
    expect(CLUB_HELP_BASE).toBe('https://github.com/wladku/Vereino/blob/main/docs/help')
    expect(clubHelpHref('pl')).toBe(`${CLUB_HELP_BASE}/pl/README.md`)
    expect(clubHelpHref(' PL-pl ')).toBe(`${CLUB_HELP_BASE}/pl/README.md`)
    expect(clubHelpHref('pl_PL')).toBe(`${CLUB_HELP_BASE}/pl/README.md`)
    expect(clubHelpHref('en')).toBe(`${CLUB_HELP_BASE}/en/README.md`)
    expect(clubHelpHref('plx')).toBe(`${CLUB_HELP_BASE}/en/README.md`)
    expect(clubHelpHref('de')).toBe(`${CLUB_HELP_BASE}/en/README.md`)
    expect(clubHelpHref(undefined)).toBe(`${CLUB_HELP_BASE}/en/README.md`)
  })
})
