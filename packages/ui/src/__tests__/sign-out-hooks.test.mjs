// The hooks the member shell runs before signing out (web push spec Q-WP02 item 3; #1123): none = the form posts at
// once; with hooks the post waits for them, a failing hook never blocks it, and a slow one is cut by the timeout.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  SIGN_OUT_HOOK_TIMEOUT_MS,
  hasBeforeSignOut,
  registerBeforeSignOut,
  runBeforeSignOut,
  signOutSubmitHandler,
} from '../member/sign-out-hooks.ts'

function submitEvent() {
  const calls = { prevented: 0, submitted: 0 }
  return {
    calls,
    event: {
      preventDefault: () => (calls.prevented += 1),
      currentTarget: { submit: () => (calls.submitted += 1) },
    },
  }
}

test('without hooks the form posts natively after the frame callback', () => {
  assert.equal(hasBeforeSignOut(), false)
  let frame = 0
  const { calls, event } = submitEvent()
  signOutSubmitHandler(() => (frame += 1))(event)
  signOutSubmitHandler()(event)
  assert.deepEqual(calls, { prevented: 0, submitted: 0 })
  assert.equal(frame, 1)
})

test('with a hook the post waits for it, then submits the form', async () => {
  const order = []
  const remove = registerBeforeSignOut(async () => {
    order.push('hook')
  })
  assert.equal(hasBeforeSignOut(), true)
  const { calls, event } = submitEvent()
  let release
  const ran = new Promise((resolve) => (release = resolve))
  signOutSubmitHandler(undefined, async () => {
    await runBeforeSignOut()
    order.push('run')
    release()
  })(event)
  assert.equal(calls.prevented, 1)
  await ran
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(order, ['hook', 'run'])
  assert.equal(calls.submitted, 1)
  remove()
  assert.equal(hasBeforeSignOut(), false)
})

test('the default runner is used, a failing hook never blocks, a slow one is cut by the timeout', async () => {
  const removeFailing = registerBeforeSignOut(async () => {
    throw new Error('offline')
  })
  const { calls, event } = submitEvent()
  signOutSubmitHandler()(event)
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(calls.submitted, 1)
  removeFailing()
  const removeSlow = registerBeforeSignOut(() => new Promise(() => {}))
  let timer
  const done = runBeforeSignOut(5, (fire, ms) => {
    timer = ms
    fire()
  })
  await done
  assert.equal(timer, 5)
  assert.equal(SIGN_OUT_HOOK_TIMEOUT_MS, 2000)
  removeSlow()
})
