// TEST-CS01 of the club start checklist spec (#1843): the catalogue and the fold of the contributors' answers.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CLUB_START_MODULES,
  CLUB_START_STATES,
  CLUB_START_STEPS,
  clubStartStepsToken,
  foldClubStartAnswers,
  stepsOfModule,
} from '../club-start-steps.ts'

const done = { done: true }
const open = { done: false }

test('the catalogue holds the ten runbook steps, the schedule and families invited in order, each owned by a known module', () => {
  assert.deepEqual(
    CLUB_START_STEPS.map((entry) => entry.key),
    [
      'settings',
      'structure',
      'season',
      'groups',
      'schedule',
      'families',
      'families_invited',
      'fees',
      'online_payment',
      'coaches',
      'club_page',
      'first_coach_sign_in',
    ],
  )
  const positions = CLUB_START_STEPS.map((entry) => entry.position)
  assert.deepEqual(
    positions,
    [...positions].sort((a, b) => a - b),
  )
  assert.equal(new Set(CLUB_START_STEPS.map((entry) => entry.key)).size, 12)
  for (const entry of CLUB_START_STEPS) {
    assert.ok(CLUB_START_MODULES.includes(entry.module), entry.key)
    assert.ok(entry.href.startsWith('/backend/'), entry.key)
    assert.equal(entry.labelKey, `${entry.module}.startChecklist.steps.${entry.key}.title`)
    assert.equal(entry.hintKey, `${entry.module}.startChecklist.steps.${entry.key}.hint`)
  }
  assert.deepEqual(
    CLUB_START_STEPS.filter((entry) => !entry.required).map((entry) => entry.key),
    ['families_invited', 'fees', 'online_payment'],
  )
  assert.deepEqual(CLUB_START_STEPS.find((entry) => entry.key === 'structure').extraHrefs, ['/backend/club/places'])
  assert.deepEqual(CLUB_START_STEPS.find((entry) => entry.key === 'settings').extraHrefs, ['/backend/club/publication'])
  assert.deepEqual(CLUB_START_STATES, ['done', 'open', 'unknown'])
})

test('every module has its token and its own steps', () => {
  assert.deepEqual(CLUB_START_MODULES.map(clubStartStepsToken), [
    'clubStartSteps.club_core',
    'clubStartSteps.groups',
    'clubStartSteps.activities',
    'clubStartSteps.people',
    'clubStartSteps.payments',
  ])
  assert.deepEqual(
    stepsOfModule(CLUB_START_STEPS, 'club_core').map((entry) => entry.key),
    ['settings', 'structure', 'club_page'],
  )
  assert.deepEqual(
    stepsOfModule(CLUB_START_STEPS, 'groups').map((entry) => entry.key),
    ['season', 'groups'],
  )
  assert.deepEqual(
    stepsOfModule(CLUB_START_STEPS, 'activities').map((entry) => entry.key),
    ['schedule'],
  )
})

test('all required steps done: complete; modules without a contributor are left out', () => {
  const result = foldClubStartAnswers(CLUB_START_STEPS, {
    groups: { status: 'answered', steps: { season: done, groups: done } },
    club_core: { status: 'answered', steps: { settings: done, structure: done, club_page: done } },
  })
  assert.deepEqual(
    result.items.map((item) => [item.key, item.state]),
    [
      ['settings', 'done'],
      ['structure', 'done'],
      ['season', 'done'],
      ['groups', 'done'],
      ['club_page', 'done'],
    ],
  )
  assert.equal(result.requiredDone, 5)
  assert.equal(result.requiredTotal, 5)
  assert.equal(result.complete, true)
  assert.deepEqual(result.dropped, [])
  assert.equal(result.items[0].href, '/backend/club/settings')
})

test('a failed module gives unknown lines only for its steps and blocks completion', () => {
  const result = foldClubStartAnswers(CLUB_START_STEPS, {
    club_core: { status: 'answered', steps: { settings: done, structure: done, club_page: done } },
    groups: { status: 'failed' },
  })
  assert.deepEqual(
    result.items.map((item) => [item.key, item.state]),
    [
      ['settings', 'done'],
      ['structure', 'done'],
      ['season', 'unknown'],
      ['groups', 'unknown'],
      ['club_page', 'done'],
    ],
  )
  assert.equal(result.requiredDone, 3)
  assert.equal(result.complete, false)
})

test('a step answered { applies: false } is left out, neither shown nor counted (#1844)', () => {
  const result = foldClubStartAnswers(CLUB_START_STEPS, {
    people: {
      status: 'answered',
      steps: {
        families: done,
        families_invited: { applies: false },
        coaches: { applies: false },
        first_coach_sign_in: { applies: false },
      },
    },
  })
  assert.deepEqual(
    result.items.map((item) => [item.key, item.state]),
    [['families', 'done']],
  )
  assert.equal(result.requiredTotal, 1)
  assert.equal(result.complete, true)
  // Only a strict `false` leaves a line out; any other `applies` is a malformed answer.
  const loose = foldClubStartAnswers(CLUB_START_STEPS, {
    people: {
      status: 'answered',
      steps: { families: { applies: 0 }, coaches: { applies: true }, first_coach_sign_in: open },
    },
  })
  assert.deepEqual(
    loose.items.map((item) => [item.key, item.state]),
    [
      ['families', 'unknown'],
      ['families_invited', 'unknown'],
      ['coaches', 'unknown'],
      ['first_coach_sign_in', 'open'],
    ],
  )
})

test('foreign keys are dropped and reported; malformed and missing answers are unknown', () => {
  const result = foldClubStartAnswers(CLUB_START_STEPS, {
    club_core: {
      status: 'answered',
      steps: { settings: { done: 'yes' }, structure: null, season: done, invented: done },
    },
    groups: { status: 'answered', steps: [done] },
    people: undefined,
  })
  assert.deepEqual(
    result.items.map((item) => [item.key, item.state]),
    [
      ['settings', 'unknown'],
      ['structure', 'unknown'],
      ['season', 'unknown'],
      ['groups', 'unknown'],
      ['club_page', 'unknown'],
    ],
  )
  assert.deepEqual(result.dropped, [
    { module: 'club_core', key: 'season' },
    { module: 'club_core', key: 'invented' },
  ])
  assert.equal(result.complete, false)
})

test('optional open steps never block completion; open required steps do', () => {
  const all = {
    club_core: { status: 'answered', steps: { settings: done, structure: done, club_page: done } },
    groups: { status: 'answered', steps: { season: done, groups: done } },
    activities: { status: 'answered', steps: { schedule: done } },
    people: {
      status: 'answered',
      steps: { families: done, families_invited: open, coaches: done, first_coach_sign_in: done },
    },
    payments: { status: 'answered', steps: { fees: open, online_payment: open } },
  }
  const folded = foldClubStartAnswers(CLUB_START_STEPS, all)
  assert.equal(folded.items.length, 12)
  assert.equal(folded.requiredTotal, 9)
  assert.equal(folded.requiredDone, 9)
  assert.equal(folded.complete, true)
  const withOpen = foldClubStartAnswers(CLUB_START_STEPS, {
    ...all,
    people: { status: 'answered', steps: { families: done, coaches: open, first_coach_sign_in: done } },
  })
  assert.equal(withOpen.items.find((item) => item.key === 'coaches').state, 'open')
  assert.equal(withOpen.requiredDone, 8)
  assert.equal(withOpen.complete, false)
})

test('families invited sits at 5.5, right after families, and never blocks completion (#1936, AC-CS03)', () => {
  const entry = CLUB_START_STEPS.find((item) => item.key === 'families_invited')
  assert.deepEqual(entry, {
    key: 'families_invited',
    module: 'people',
    position: 5.5,
    required: false,
    href: '/backend/people/invitations',
    labelKey: 'people.startChecklist.steps.families_invited.title',
    hintKey: 'people.startChecklist.steps.families_invited.hint',
  })
  assert.deepEqual(
    stepsOfModule(CLUB_START_STEPS, 'people').map((item) => item.key),
    ['families', 'families_invited', 'coaches', 'first_coach_sign_in'],
  )
  const result = foldClubStartAnswers(CLUB_START_STEPS, {
    people: { status: 'answered', steps: { families: done, families_invited: open, coaches: done } },
    club_core: { status: 'answered', steps: { settings: done } },
  })
  assert.deepEqual(
    result.items.map((item) => [item.key, item.state]),
    [
      ['settings', 'done'],
      ['structure', 'unknown'],
      ['families', 'done'],
      ['families_invited', 'open'],
      ['coaches', 'done'],
      ['club_page', 'unknown'],
      ['first_coach_sign_in', 'unknown'],
    ],
  )
  assert.deepEqual(result.dropped, [])
})

test('the schedule sits at 4.5, after groups and before families invited, and is required (#2096)', () => {
  const entry = CLUB_START_STEPS.find((item) => item.key === 'schedule')
  assert.deepEqual(entry, {
    key: 'schedule',
    module: 'activities',
    position: 4.5,
    required: true,
    href: '/backend/activities/activities/create',
    extraHrefs: ['/backend/activities/activities'],
    labelKey: 'activities.startChecklist.steps.schedule.title',
    hintKey: 'activities.startChecklist.steps.schedule.hint',
  })
  const base = {
    groups: { status: 'answered', steps: { season: done, groups: done } },
    people: {
      status: 'answered',
      steps: {
        families: done,
        families_invited: open,
        coaches: { applies: false },
        first_coach_sign_in: { applies: false },
      },
    },
  }
  const scheduleOpen = foldClubStartAnswers(CLUB_START_STEPS, {
    ...base,
    activities: { status: 'answered', steps: { schedule: open } },
  })
  assert.deepEqual(
    scheduleOpen.items.map((item) => [item.key, item.state]),
    [
      ['season', 'done'],
      ['groups', 'done'],
      ['schedule', 'open'],
      ['families', 'done'],
      ['families_invited', 'open'],
    ],
  )
  assert.equal(scheduleOpen.complete, false)
  // A club without `activities` (no contributor) still gets every other step (#2096 negative criterion).
  const without = foldClubStartAnswers(CLUB_START_STEPS, base)
  assert.deepEqual(
    without.items.map((item) => item.key),
    ['season', 'groups', 'families', 'families_invited'],
  )
  assert.equal(without.complete, true)
})

test('no outcome at all, or only optional steps: never complete', () => {
  const none = foldClubStartAnswers(CLUB_START_STEPS, {})
  assert.deepEqual(none.items, [])
  assert.equal(none.complete, false)
  const optionalOnly = foldClubStartAnswers(CLUB_START_STEPS, {
    payments: { status: 'answered', steps: { fees: done, online_payment: done } },
  })
  assert.equal(optionalOnly.requiredTotal, 0)
  assert.equal(optionalOnly.complete, false)
})
