// The module entries of the `/club` menu (#1700, D-067 PC-4): the parse of the route answer, the labels, the
// once-per-session store with its retry after a failure, and the hook.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  MEMBER_DESTINATIONS_API,
  createMemberDestinationsStore,
  memberDestinationsEffect,
  memberDestinationsOver,
  memberModuleItems,
  parseMemberDestinations,
  sharedMemberDestinationsStore,
  useMemberDestinations,
} from '../member/member-destinations.ts'

const ENTRY = { id: 'm.rooms', href: '/club/rooms', labelKey: 'm.nav.rooms' }
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('parses the route answer and drops malformed entries', () => {
  assert.deepEqual(parseMemberDestinations({ items: [ENTRY] }), [ENTRY])
  assert.deepEqual(
    parseMemberDestinations({
      items: [
        ENTRY,
        null,
        'x',
        { ...ENTRY, href: '/backend' },
        { ...ENTRY, id: 1 },
        { ...ENTRY, labelKey: null },
        { ...ENTRY, href: 2 },
      ],
    }),
    [ENTRY],
  )
  assert.deepEqual(parseMemberDestinations({ items: 'no' }), [])
  assert.deepEqual(parseMemberDestinations(null), [])
  assert.deepEqual(parseMemberDestinations(undefined), [])
})

test('labels the entries in the reader language', () => {
  assert.deepEqual(
    memberModuleItems([ENTRY], (key) => `t:${key}`),
    [{ href: '/club/rooms', label: 't:m.nav.rooms' }],
  )
  assert.deepEqual(
    memberModuleItems(null, (key) => key),
    [],
  )
})

test('the store reads once, notifies, and asks again only after a failure', async () => {
  let calls = 0
  let fail = true
  const store = createMemberDestinationsStore(async () => {
    calls += 1
    if (fail) throw new Error('offline')
    return [ENTRY]
  })
  let notified = 0
  const unsubscribe = store.subscribe(() => {
    notified += 1
  })
  assert.equal(store.snapshot(), null)
  store.load()
  store.load()
  await tick()
  assert.equal(calls, 1)
  assert.deepEqual(store.snapshot(), [])
  fail = false
  memberDestinationsEffect(store)()
  await tick()
  assert.equal(calls, 2)
  assert.deepEqual(store.snapshot(), [ENTRY])
  store.load()
  await tick()
  assert.equal(calls, 2)
  assert.equal(notified, 2)
  unsubscribe()
})

test('reads the people route; a refused answer is an empty list', async () => {
  const requests = []
  const over = (answer) =>
    memberDestinationsOver(async (url, init) => {
      requests.push({ url, method: init.method, headers: init.headers })
      return answer
    })
  assert.deepEqual(await over({ ok: true, result: { items: [ENTRY] } })(), [ENTRY])
  assert.deepEqual(await over({ ok: false })(), [])
  assert.deepEqual(requests[0], {
    url: MEMBER_DESTINATIONS_API,
    method: 'GET',
    headers: { 'x-om-forbidden-redirect': '0' },
  })
})

test('the hook renders `null` on the server and reads a given or the one shared store', () => {
  const store = createMemberDestinationsStore(async () => [])
  const call = async () => ({ ok: false })
  const Probe = ({ value }) =>
    React.createElement(
      'span',
      null,
      JSON.stringify(value ? useMemberDestinations(call, value) : useMemberDestinations(call)),
    )
  assert.equal(renderToStaticMarkup(React.createElement(Probe, { value: store })), '<span>null</span>')
  assert.equal(renderToStaticMarkup(React.createElement(Probe, { value: null })), '<span>null</span>')
  assert.equal(
    sharedMemberDestinationsStore(call),
    sharedMemberDestinationsStore(async () => ({ ok: true })),
  )
})
