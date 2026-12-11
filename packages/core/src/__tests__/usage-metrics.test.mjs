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
  pilotRegisterUsageToken,
} from '../usage-metrics.ts'

test('the catalogue holds the 16 rolling and 9 event metrics of the spec', () => {
  assert.equal(ROLLING_USAGE_METRICS.length, 16)
  assert.equal(EVENT_USAGE_METRICS.length, 9)
  assert.equal(USAGE_METRIC_KEYS.length, 25)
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
  assert.deepEqual(USAGE_CONTRIBUTOR_MODULES.map(pilotRegisterUsageToken), [
    'pilotRegisterUsage.people',
    'pilotRegisterUsage.activities',
    'pilotRegisterUsage.communication',
    'pilotRegisterUsage.payments',
  ])
})

test('every catalogue key is owned by exactly one module', () => {
  const owned = USAGE_CONTRIBUTOR_MODULES.flatMap((module) => USAGE_MODULE_METRICS[module])
  assert.deepEqual([...owned].sort(), [...USAGE_METRIC_KEYS].sort())
})
