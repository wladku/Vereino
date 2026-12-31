// The new app style's client flag (new app style spec DD-VS07, phase 2; #2163): `html.vr` read through a sync store.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { STYLE_REFRESH_CLASS, styleRefreshActive, styleRefreshStore, useStyleRefresh } from '../member/style-refresh.ts'

const root = (...names) => ({ classList: { contains: (name) => names.includes(name) } })

test('the class is `vr`, read from the element it is given', () => {
  assert.equal(STYLE_REFRESH_CLASS, 'vr')
  assert.equal(styleRefreshActive(root('vr', 'dark')), true)
  assert.equal(styleRefreshActive(root('dark')), false)
  assert.equal(styleRefreshActive(null), false)
  assert.equal(styleRefreshActive(undefined), false)
})

test('the store reads the document root on the client, false on the server, and has nothing to subscribe to', () => {
  const unsubscribe = styleRefreshStore.subscribe()
  assert.equal(unsubscribe(), undefined)
  assert.equal(styleRefreshStore.getServerSnapshot(), false)
  // No document in Node: the client snapshot is false too.
  assert.equal(styleRefreshStore.getSnapshot(), false)
  const previous = globalThis.document
  globalThis.document = { documentElement: root('vr') }
  try {
    assert.equal(styleRefreshStore.getSnapshot(), true)
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})

test('the hook renders the server snapshot on the server', () => {
  function Probe() {
    return React.createElement('span', null, useStyleRefresh() ? 'new' : 'old')
  }
  assert.equal(renderToStaticMarkup(React.createElement(Probe)), '<span>old</span>')
})
