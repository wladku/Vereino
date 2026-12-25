import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  EVENT_USAGE_METRICS,
  ROLLING_USAGE_METRICS,
  USAGE_CONTRIBUTOR_MODULES,
  USAGE_METRIC_KEYS,
  USAGE_MODULE_METRICS,
  isRollingUsageMetric,
  isUsageMetricKey,
  clubUsageCountsToken,
  countDistinct,
  countNewcomers,
} from '../usage-metrics.ts'

test('the catalogue holds the 25 rolling and 15 event metrics (#1396, #1951)', () => {
  assert.equal(ROLLING_USAGE_METRICS.length, 25)
  assert.equal(EVENT_USAGE_METRICS.length, 15)
  assert.equal(USAGE_METRIC_KEYS.length, 40)
  assert.ok(USAGE_METRIC_KEYS.includes('signins_7d.club_admin'))
  assert.ok(USAGE_METRIC_KEYS.includes('signins_30d.any'))
  assert.ok(USAGE_METRIC_KEYS.includes('accounts.participant'))
  assert.equal(new Set(USAGE_METRIC_KEYS).size, USAGE_METRIC_KEYS.length)
})

test('keys are recognised and classified', () => {
  assert.equal(isUsageMetricKey('sessions.held'), true)
  assert.equal(isUsageMetricKey('person.name'), false)
  assert.equal(isRollingUsageMetric('signins_7d.any'), true)
  assert.equal(isRollingUsageMetric('staff_days_since_signin'), true)
  assert.equal(isRollingUsageMetric('payments.recorded'), false)
})

test('every contributor module has its token', () => {
  assert.deepEqual(USAGE_CONTRIBUTOR_MODULES.map(clubUsageCountsToken), [
    'clubUsageCounts.people',
    'clubUsageCounts.activities',
    'clubUsageCounts.communication',
    'clubUsageCounts.payments',
    'clubUsageCounts.groups',
    'clubUsageCounts.facilities',
  ])
})

test('every catalogue key is owned by exactly one module', () => {
  const owned = USAGE_CONTRIBUTOR_MODULES.flatMap((module) => USAGE_MODULE_METRICS[module])
  assert.deepEqual([...owned].sort(), [...USAGE_METRIC_KEYS].sort())
})

test('the adoption totals are rolling and the adoption additions are events (#1951)', () => {
  const totals = USAGE_METRIC_KEYS.filter((key) => key.startsWith('adoption.') && key.endsWith('.total'))
  const added = USAGE_METRIC_KEYS.filter((key) => key.startsWith('adoption.') && key.endsWith('.added'))
  assert.equal(totals.length, 9)
  assert.equal(added.length, 6)
  for (const key of totals) assert.equal(isRollingUsageMetric(key), true, key)
  for (const key of added) assert.equal(isRollingUsageMetric(key), false, key)
  assert.deepEqual(USAGE_MODULE_METRICS.groups, [
    'adoption.participants.total',
    'adoption.participants.added',
    'adoption.groups.total',
    'adoption.groups.added',
  ])
  assert.deepEqual(USAGE_MODULE_METRICS.facilities, [
    'adoption.places.total',
    'adoption.places.added',
    'adoption.bookings.total',
    'adoption.bookings.added',
  ])
})

test('the keys of #1396 keep their owners (#1951)', () => {
  assert.deepEqual(
    USAGE_MODULE_METRICS.people.filter((key) => !key.startsWith('adoption.')),
    ROLLING_USAGE_METRICS.filter((key) => !key.startsWith('adoption.')),
  )
  assert.deepEqual(USAGE_MODULE_METRICS.communication, ['messages.staff', 'messages.family'])
})

test('countDistinct counts a person in several lists once (#1951)', () => {
  assert.equal(countDistinct(), 0)
  assert.equal(countDistinct(['a', 'b'], ['b', 'c', 'c']), 3)
  assert.equal(countDistinct(new Set(['a']), []), 1)
})

test('countNewcomers counts only the ids absent from the earlier list (#1951)', () => {
  assert.equal(countNewcomers([], ['a']), 0)
  assert.equal(countNewcomers(['a', 'b', 'b', 'c'], ['a']), 2)
  assert.equal(countNewcomers(['a'], []), 1)
})
