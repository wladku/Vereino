// Unit tests for the dev warmup's handling of the staff second factor (#912).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  SECOND_FACTOR_SKIP_MESSAGE,
  SECOND_FACTOR_UNAVAILABLE_MESSAGE,
  secondFactorWarmup,
} from '../vereino-dev-warmup.mjs'

const challenge = { ok: true, token: 't', redirect: '/login/second-factor', secondFactor: { method: 'email' } }

test('a sign-in answered with a second-factor challenge skips the authenticated step', () => {
  assert.equal(secondFactorWarmup(200, challenge), 'challenge')
})

test('an undeliverable code e-mail stops the warmup instead of retrying', () => {
  assert.equal(secondFactorWarmup(503, { error: 'unavailable', code: 'second_factor_unavailable' }), 'unavailable')
})

test('every other answer keeps the platform warmup as it is', () => {
  assert.equal(secondFactorWarmup(200, { ok: true, token: 't', redirect: '/backend' }), null)
  assert.equal(secondFactorWarmup(200, { ok: false, secondFactor: { method: 'email' } }), null)
  assert.equal(secondFactorWarmup(200, { ok: true, secondFactor: 'email' }), null)
  assert.equal(secondFactorWarmup(500, challenge), null)
  assert.equal(secondFactorWarmup(401, { error: 'Invalid credentials' }), null)
  assert.equal(secondFactorWarmup(502, '<html>Bad gateway</html>'), null)
  assert.equal(secondFactorWarmup(503, null), null)
})

test('the messages name the command that reads the code', () => {
  assert.match(SECOND_FACTOR_SKIP_MESSAGE, /yarn dev:mail/)
  assert.match(SECOND_FACTOR_UNAVAILABLE_MESSAGE, /OM_TEST_MODE=1/)
  assert.match(SECOND_FACTOR_UNAVAILABLE_MESSAGE, /yarn dev:mail/)
})
