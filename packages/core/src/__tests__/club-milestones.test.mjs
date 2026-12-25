import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CLUB_MILESTONE_KEYS,
  CLUB_MILESTONE_MODULES,
  CLUB_MILESTONE_MODULE_KEYS,
  CLUB_MILESTONE_PRECISION,
  asksFor,
  clubMilestonesOf,
  clubMilestonesToken,
  earliestInScope,
  earliestInstant,
  inClubScope,
  isClubMilestoneKey,
  laterInstant,
} from '../club-milestones.ts'

test('the catalogue holds the eight milestones of #1950', () => {
  assert.deepEqual(CLUB_MILESTONE_KEYS, [
    'club_created',
    'first_admin_signin',
    'first_coach_invited',
    'first_coach_signin',
    'first_group',
    'first_family',
    'first_session_with_attendance',
    'first_payment',
  ])
})

test('every module has its token', () => {
  assert.deepEqual(CLUB_MILESTONE_MODULES.map(clubMilestonesToken), [
    'clubMilestones.club_core',
    'clubMilestones.people',
    'clubMilestones.groups',
    'clubMilestones.activities',
    'clubMilestones.payments',
  ])
})

test('every key is owned by exactly one module and has a precision', () => {
  const owned = CLUB_MILESTONE_MODULES.flatMap((module) => CLUB_MILESTONE_MODULE_KEYS[module])
  assert.deepEqual([...owned].sort(), [...CLUB_MILESTONE_KEYS].sort())
  assert.deepEqual(
    CLUB_MILESTONE_KEYS.filter((key) => CLUB_MILESTONE_PRECISION[key] === 'approximate'),
    ['first_admin_signin', 'first_coach_signin'],
  )
})

test('keys are recognised', () => {
  assert.equal(isClubMilestoneKey('first_group'), true)
  assert.equal(isClubMilestoneKey('person.name'), false)
})

test('earliestInstant takes the earliest valid instant of dates and strings', () => {
  assert.equal(earliestInstant([]), null)
  assert.equal(earliestInstant([null, undefined, 'not a date']), null)
  assert.equal(
    earliestInstant([
      '2026-03-02T10:00:00.000Z',
      new Date('2026-03-01T09:00:00Z'),
      null,
      '2026-03-05T00:00:00Z',
    ])?.toISOString(),
    '2026-03-01T09:00:00.000Z',
  )
  assert.equal(
    earliestInstant(new Set([new Date('2026-03-04T00:00:00Z'), '2026-03-03T00:00:00Z'])).toISOString(),
    '2026-03-03T00:00:00.000Z',
  )
})

test('earliestInScope folds only the rows of the club', () => {
  const scope = { tenantId: 't-a', organizationId: 'o-a' }
  const rows = [
    { tenantId: 't-b', organizationId: 'o-b', at: '2026-01-01T00:00:00Z' },
    { tenantId: 't-a', organizationId: 'o-b', at: '2026-01-02T00:00:00Z' },
    { tenantId: 't-a', organizationId: 'o-a', at: '2026-01-05T00:00:00Z' },
    { tenantId: 't-a', organizationId: 'o-a', at: null },
  ]
  assert.equal(earliestInScope(rows, scope, (row) => row.at)?.toISOString(), '2026-01-05T00:00:00.000Z')
  assert.equal(
    earliestInScope(rows.slice(0, 2), scope, (row) => row.at),
    null,
  )
  assert.equal(inClubScope(rows[2], scope), true)
  assert.equal(inClubScope(rows[1], scope), false)
})

test('laterInstant takes the later of two instants', () => {
  const a = new Date('2026-01-01T00:00:00Z')
  const b = new Date('2026-01-02T00:00:00Z')
  assert.equal(laterInstant(a, b), b)
  assert.equal(laterInstant(b, a), b)
  assert.equal(laterInstant(a, new Date(a)), a)
})

test('clubMilestonesOf answers only requested keys the module owns with evidence', () => {
  const at = new Date('2026-02-01T08:00:00Z')
  assert.deepEqual(
    clubMilestonesOf('people', ['first_admin_signin', 'first_family', 'first_coach_invited', 'first_group'], {
      first_admin_signin: at,
      first_family: at,
      first_coach_invited: null,
      first_group: at,
    }),
    {
      first_admin_signin: { at: '2026-02-01T08:00:00.000Z', precision: 'approximate' },
      first_family: { at: '2026-02-01T08:00:00.000Z', precision: 'exact' },
    },
  )
  assert.deepEqual(clubMilestonesOf('groups', [], { first_group: at }), {})
})

test('asksFor tells whether any wanted key was requested', () => {
  assert.equal(asksFor(['first_group'], 'first_group'), true)
  assert.equal(asksFor(['first_group'], 'first_family', 'first_payment'), false)
})
