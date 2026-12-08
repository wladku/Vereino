// The store app context (#1300): false outside the provider, the provided value inside it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemberStoreAppContext, useInStoreApp } from '../member/store-app.ts'

function Probe() {
  return React.createElement('span', null, useInStoreApp() ? 'app' : 'browser')
}

test('reads false outside the provider and the provided flag inside it', () => {
  assert.equal(renderToStaticMarkup(React.createElement(Probe)), '<span>browser</span>')
  assert.equal(
    renderToStaticMarkup(
      React.createElement(MemberStoreAppContext.Provider, { value: true }, React.createElement(Probe)),
    ),
    '<span>app</span>',
  )
})
