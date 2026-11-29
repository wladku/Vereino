// Issue #938: a dashboard read that expects a refusal resolves a 403 to `null` instead of throwing it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OWN_FORBIDDEN_HEADERS, isForbiddenError, nullWhenForbidden } from '../admin/forbidden-read.ts'

function httpError(status) {
  return Object.assign(new Error(`Request failed (${String(status)})`), { status })
}

test('OWN_FORBIDDEN_HEADERS disables the platform forbidden toast of apiFetch', () => {
  assert.deepEqual(OWN_FORBIDDEN_HEADERS, { 'x-om-forbidden-redirect': '0' })
})

test('isForbiddenError recognises a status of 403 only', () => {
  assert.equal(isForbiddenError(httpError(403)), true)
  assert.equal(isForbiddenError({ status: 403 }), true)
  assert.equal(isForbiddenError(httpError(401)), false)
  assert.equal(isForbiddenError(httpError(500)), false)
  assert.equal(isForbiddenError({ status: '403' }), false)
  assert.equal(isForbiddenError(new Error('network')), false)
  assert.equal(isForbiddenError(null), false)
  assert.equal(isForbiddenError(undefined), false)
  assert.equal(isForbiddenError('403'), false)
})

test('nullWhenForbidden passes an answer through', async () => {
  assert.deepEqual(await nullWhenForbidden(async () => ({ total: 2 })), { total: 2 })
})

test('nullWhenForbidden resolves a refusal to null', async () => {
  assert.equal(
    await nullWhenForbidden(async () => {
      throw httpError(403)
    }),
    null,
  )
})

test('nullWhenForbidden throws every other failure as it came', async () => {
  const failure = httpError(500)
  await assert.rejects(
    nullWhenForbidden(async () => {
      throw failure
    }),
    (error) => error === failure,
  )
})
