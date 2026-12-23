// E20-S18 (#497): the accessibility repair of platform markup starts AppShell link names with their text — and changes
// nothing on a second pass. (The CrudForm label repair went with Open Mercato 0.10.1, #498; the search box, breadcrumb
// page and LookupSelect selection repairs with 0.11.0, #1930.)
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  SHELL_LINK_SELECTOR,
  WATCHED_ATTRIBUTES,
  browserObserver,
  browserRepairRoot,
  matchLinkName,
  platformA11yEffect,
  repairPlatformA11y,
  watchPlatformA11y,
} from '../admin/platform-a11y.ts'
import { PlatformA11yRepairs } from '../admin/platform-a11y-repairs.tsx'

// A minimal element: attributes and children for `textContent`.
class FakeElement {
  constructor(tagName, { attributes = {}, text = '', children = [] } = {}) {
    this.tagName = tagName.toUpperCase()
    this.attributes = new Map(Object.entries(attributes))
    this.text = text
    this.children = children
  }
  get textContent() {
    return [this.text, ...this.children.map((child) => child.textContent)].join('')
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null
  }
  setAttribute(name, value) {
    this.attributes.set(name, value)
  }
}
const el = (tagName, options) => new FakeElement(tagName, options)
const root = (bySelector) => ({ querySelectorAll: (selector) => bySelector[selector] ?? [] })
const shellLink = () => el('a', { attributes: { 'aria-label': 'Go to dashboard' }, text: 'Vereino' })

test('a shell link name starts with its visible text when the label leaves it out', () => {
  const brand = el('a', {
    attributes: { 'aria-label': 'Go to dashboard' },
    children: [el('span', { text: 'Vereino' })],
  })
  assert.equal(matchLinkName(brand), true)
  assert.equal(brand.getAttribute('aria-label'), 'Vereino – Go to dashboard')
  assert.equal(matchLinkName(brand), false)
  assert.equal(matchLinkName(el('a', { attributes: { 'aria-label': 'Go to dashboard' } })), false)
  assert.equal(matchLinkName(el('a', { text: 'Vereino' })), false)
  assert.equal(matchLinkName(el('a', { attributes: { 'aria-label': 'Open SETTINGS' }, text: 'Settings' })), false)
})

test('a full pass repairs and counts the changes; the second pass changes nothing', () => {
  const page = root({
    [SHELL_LINK_SELECTOR]: [
      el('a', { attributes: { 'aria-label': 'Back to Main' }, text: 'Settings' }),
      el('a', { attributes: { 'aria-label': 'Vereino – Go to dashboard' }, text: 'Vereino' }),
      shellLink(),
    ],
  })
  assert.equal(repairPlatformA11y(page), 2)
  assert.equal(repairPlatformA11y(page), 0)
})

const fakeObserver = () => {
  const state = { callback: null, observed: null, disconnected: false }
  const create = (callback) => {
    state.callback = callback
    return {
      observe: (target, options) => {
        state.observed = { target, options }
      },
      disconnect: () => {
        state.disconnected = true
      },
    }
  }
  return { state, create }
}

test('the watcher repairs at once, then once per batch of changes, and stops on cleanup', () => {
  const links = []
  const page = root({ [SHELL_LINK_SELECTOR]: links })
  const queued = []
  const { state, create } = fakeObserver()
  const stop = watchPlatformA11y(page, create, (run) => queued.push(run))
  assert.deepEqual(state.observed.options, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: WATCHED_ATTRIBUTES,
  })
  assert.equal(state.observed.target, page)
  const link = shellLink()
  links.push(link)
  state.callback()
  state.callback()
  assert.equal(queued.length, 1)
  queued.shift()()
  assert.equal(link.getAttribute('aria-label'), 'Vereino – Go to dashboard')
  const late = shellLink()
  links.push(late)
  state.callback()
  stop()
  queued.shift()()
  assert.equal(late.getAttribute('aria-label'), 'Go to dashboard')
  assert.equal(state.disconnected, true)
})

test('the watcher batches on a microtask by default', async () => {
  const links = []
  const { state, create } = fakeObserver()
  watchPlatformA11y(root({ [SHELL_LINK_SELECTOR]: links }), create)
  const link = shellLink()
  links.push(link)
  state.callback()
  await Promise.resolve()
  assert.equal(link.getAttribute('aria-label'), 'Vereino – Go to dashboard')
})

afterEach(() => {
  delete globalThis.document
  delete globalThis.MutationObserver
})

test('in a browser the effect watches the page body; outside it does nothing', () => {
  assert.equal(browserRepairRoot(), null)
  assert.equal(platformA11yEffect()(), undefined)
  const body = root({})
  globalThis.document = { body }
  globalThis.MutationObserver = class {
    constructor(callback) {
      this.callback = callback
    }
    observe(target) {
      this.target = target
    }
    disconnect() {}
  }
  assert.equal(browserRepairRoot(), body)
  const observer = browserObserver(() => undefined)
  assert.ok(observer instanceof globalThis.MutationObserver)
  const stop = platformA11yEffect()()
  assert.equal(typeof stop, 'function')
  stop()
})

test('the component renders nothing', () => {
  assert.equal(renderToStaticMarkup(React.createElement(PlatformA11yRepairs)), '')
})
