import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  USAGE_METRIC_KEYS,
  USAGE_SOURCES,
  daysSinceSignIn,
  isUsageMetricKey,
  signedInWithin,
  usageContributorToken,
  usageDayBounds,
  usageMetricKind,
  usageMetricSource,
  usageMetricsOf,
} from '../usage-metrics.ts'

test('the catalogue holds the spec keys once each', () => {
  assert.equal(USAGE_METRIC_KEYS.length, 25)
  assert.equal(new Set(USAGE_METRIC_KEYS).size, USAGE_METRIC_KEYS.length)
  assert.ok(USAGE_METRIC_KEYS.includes('signins_7d.participant'))
  assert.ok(USAGE_METRIC_KEYS.includes('accounts.any'))
  assert.ok(!USAGE_METRIC_KEYS.includes('active_players'))
})

test('keys are recognised, and nothing else', () => {
  assert.equal(isUsageMetricKey('sessions.held'), true)
  assert.equal(isUsageMetricKey('sessions.unknown'), false)
  assert.equal(isUsageMetricKey(7), false)
})

test('kind and source of every key', () => {
  assert.equal(usageMetricKind('signins_30d.coach'), 'rolling')
  assert.equal(usageMetricKind('accounts.guardian'), 'rolling')
  assert.equal(usageMetricKind('staff_days_since_signin'), 'rolling')
  assert.equal(usageMetricKind('sessions.held'), 'event')
  assert.equal(usageMetricSource('staff_days_since_signin'), 'people')
  assert.equal(usageMetricSource('messages.family'), 'communication')
  assert.equal(usageMetricSource('charges.issued'), 'payments')
  assert.equal(usageMetricSource('payments.recorded'), 'payments')
  assert.equal(usageMetricSource('club_events.created'), 'activities')
  const all = USAGE_SOURCES.flatMap((source) => usageMetricsOf(source))
  assert.deepEqual([...all].sort(), [...USAGE_METRIC_KEYS].sort())
  assert.deepEqual(usageMetricsOf('payments'), ['charges.issued', 'payments.recorded'])
  assert.equal(usageMetricsOf('people').length, 16)
})

test('contributor tokens', () => {
  assert.equal(usageContributorToken('activities'), 'pilotRegisterUsage.activities')
})

test('a club day spans the club zone, also across a DST change', () => {
  const winter = usageDayBounds('2027-01-10', 'Europe/Warsaw')
  assert.equal(winter.from.toISOString(), '2027-01-09T23:00:00.000Z')
  assert.equal(winter.to.toISOString(), '2027-01-10T23:00:00.000Z')
  const spring = usageDayBounds('2027-03-28', 'Europe/Warsaw')
  assert.equal(spring.to.getTime() - spring.from.getTime(), 23 * 3_600_000)
})

test('signed in within a window that ends at the run', () => {
  const run = new Date('2027-03-16T02:30:00Z')
  assert.equal(signedInWithin(null, run, 7), false)
  assert.equal(signedInWithin(new Date('2027-03-09T02:30:00Z'), run, 7), true)
  assert.equal(signedInWithin(new Date('2027-03-09T02:29:59Z'), run, 7), false)
  assert.equal(signedInWithin(new Date('2027-03-16T02:31:00Z'), run, 7), false)
  assert.equal(signedInWithin(new Date('2027-02-20T00:00:00Z'), run, 30), true)
})

test('days since the latest staff sign-in, in club days', () => {
  assert.equal(daysSinceSignIn(null, '2027-03-15', 'Europe/Warsaw'), null)
  assert.equal(daysSinceSignIn(new Date('2027-03-14T23:30:00Z'), '2027-03-15', 'Europe/Warsaw'), 0)
  assert.equal(daysSinceSignIn(new Date('2027-03-01T10:00:00Z'), '2027-03-15', 'Europe/Warsaw'), 14)
  assert.equal(daysSinceSignIn(new Date('2027-03-16T01:00:00Z'), '2027-03-15', 'Europe/Warsaw'), 0)
})
