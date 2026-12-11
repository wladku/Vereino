// `ShareableAddress` (#1403): the full address as a link with copy and share, the greyed address with its reason while
// it does not work yet, and the copy, share sheet and fallback behaviour behind the buttons.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ShareableAddress, ShareableAddressView } from '../admin/shareable-address.tsx'
import {
  addressShareHandlers,
  addressShareNotice,
  canShareAddress,
  copyAddress,
  serverShareSupport,
  shareAddress,
  shareSupportSnapshot,
  shareableAddressLabels,
  subscribeShareSupport,
} from '../admin/shareable-address-model.ts'
import { findElements, flush } from './admin-test-helpers.mjs'

const h = React.createElement
const URL = 'https://gwiazda.staging.vereino.org/p/gwiazda'
const labels = {
  caption: 'Address of the club page',
  copy: 'Copy',
  share: 'Share',
  newTab: '(opens in a new tab)',
  copied: 'Address copied',
  copyFailed: 'Could not copy',
}
const noop = () => {}
const viewProps = (props) => ({
  url: URL,
  available: true,
  labels,
  canShare: false,
  onCopy: noop,
  onShare: noop,
  testId: 'club-address',
  ...props,
})
const renderView = (props) => renderToStaticMarkup(h(ShareableAddressView, viewProps(props)))

/** A navigator whose clipboard records what was written and whose share sheet behaves as `share` says. */
function fakeNavigator({ clipboard = true, clipboardFails = false, share } = {}) {
  const written = []
  const shared = []
  const nav = {}
  if (clipboard) {
    nav.clipboard = {
      async writeText(text) {
        if (clipboardFails) throw new Error('denied')
        written.push(text)
      },
    }
  }
  if (share) {
    nav.share = async (data) => {
      shared.push(data)
      if (share !== 'ok') throw share
    }
  }
  return { nav, written, shared }
}

describe('ShareableAddressView', () => {
  test('a working address: the full address as a new-tab link, the caption and Copy', () => {
    const html = renderView()
    assert.match(html, /^<div class="flex min-w-0 flex-col gap-2 text-sm" data-testid="club-address">/)
    assert.match(html, /<p class="text-muted-foreground">Address of the club page<\/p>/)
    assert.match(
      html,
      /<a href="https:\/\/gwiazda\.staging\.vereino\.org\/p\/gwiazda" target="_blank" rel="noopener noreferrer" class="[^"]*min-h-11[^"]*break-all[^"]*" data-testid="club-address-link"><span class="min-w-0">https:\/\/gwiazda\.staging\.vereino\.org\/p\/gwiazda<\/span>/,
    )
    assert.match(html, /<span class="sr-only">\(opens in a new tab\)<\/span><\/a>/)
    assert.match(html, /<button[^>]*min-h-11[^>]*data-testid="club-address-copy"[^>]*>.*Copy<\/button>/)
    assert.doesNotMatch(html, /club-address-share|club-address-pending|club-address-reason/)
  })

  test('Share shows only where the device offers a share sheet; no caption when none is given', () => {
    const html = renderView({ canShare: true, labels: { ...labels, caption: undefined } })
    assert.match(html, /<button[^>]*data-testid="club-address-share"[^>]*>.*Share<\/button>/)
    assert.doesNotMatch(html, /Address of the club page/)
  })

  test('the buttons call back', () => {
    const calls = []
    const tree = ShareableAddressView(
      viewProps({ canShare: true, onCopy: () => calls.push('copy'), onShare: () => calls.push('share') }),
    )
    for (const button of findElements(tree, (element) => typeof element.props.onClick === 'function')) {
      button.props.onClick()
    }
    assert.deepEqual(calls, ['copy', 'share'])
  })

  test('an address that does not work yet: greyed out, described by its reason, without link or actions', () => {
    const html = renderView({ available: false, reason: 'Available once the page is on and saved.', canShare: true })
    assert.match(
      html,
      /<span aria-disabled="true" aria-describedby="club-address-reason" class="text-muted-foreground cursor-not-allowed break-all" data-testid="club-address-pending">https:\/\/gwiazda/,
    )
    assert.match(
      html,
      /<p id="club-address-reason" class="text-muted-foreground" data-testid="club-address-reason">Available once/,
    )
    assert.doesNotMatch(html, /<a |<button/)
  })

  test('greyed out without a reason; no address at all shows only the reason', () => {
    const withoutReason = renderView({ available: false })
    assert.match(withoutReason, /<span aria-disabled="true" class=/)
    assert.doesNotMatch(withoutReason, /club-address-reason/)
    const noAddress = renderView({ url: null, available: true, reason: 'Set the address first.' })
    assert.match(noAddress, /data-testid="club-address-reason">Set the address first\.<\/p>/)
    assert.doesNotMatch(noAddress, /<a |<button|club-address-pending/)
  })
})

describe('ShareableAddress', () => {
  test('renders on the server without Share (hydration matches the server answer)', () => {
    const html = renderToStaticMarkup(
      h(ShareableAddress, {
        url: URL,
        available: true,
        labels,
        notify: noop,
        title: 'Gwiazda',
        testId: 'club-address',
      }),
    )
    assert.match(html, /data-testid="club-address-link"/)
    assert.match(html, /data-testid="club-address-copy"/)
    assert.doesNotMatch(html, /club-address-share/)
  })
})

describe('share support', () => {
  test('a share sheet is there only with navigator.share', () => {
    assert.equal(canShareAddress(undefined), false)
    assert.equal(canShareAddress({}), false)
    assert.equal(canShareAddress({ share: async () => {} }), true)
    assert.equal(serverShareSupport(), false)
    assert.equal(shareSupportSnapshot(), canShareAddress(globalThis.navigator))
    const unsubscribe = subscribeShareSupport()
    assert.equal(unsubscribe(), undefined)
  })
})

describe('copyAddress', () => {
  test('writes the address to the clipboard', async () => {
    const { nav, written } = fakeNavigator()
    assert.equal(await copyAddress(URL, nav), 'copied')
    assert.deepEqual(written, [URL])
  })

  test('fails without a clipboard or when the browser refuses', async () => {
    assert.equal(await copyAddress(URL, undefined), 'failed')
    assert.equal(await copyAddress(URL, fakeNavigator({ clipboard: false }).nav), 'failed')
    assert.equal(await copyAddress(URL, fakeNavigator({ clipboardFails: true }).nav), 'failed')
  })
})

describe('shareAddress', () => {
  test('hands the address and the title to the share sheet', async () => {
    const { nav, shared, written } = fakeNavigator({ share: 'ok' })
    assert.equal(await shareAddress(URL, 'Gwiazda', nav), 'shared')
    assert.equal(await shareAddress(URL, undefined, nav), 'shared')
    assert.deepEqual(shared, [{ url: URL, title: 'Gwiazda' }, { url: URL }])
    assert.deepEqual(written, [])
  })

  test('a closed sheet is cancelled; any other failure copies instead', async () => {
    const abort = Object.assign(new Error('closed'), { name: 'AbortError' })
    assert.equal(await shareAddress(URL, undefined, fakeNavigator({ share: abort }).nav), 'cancelled')
    const failing = fakeNavigator({ share: new Error('not allowed') })
    assert.equal(await shareAddress(URL, undefined, failing.nav), 'copied')
    assert.deepEqual(failing.written, [URL])
    const nullError = fakeNavigator({ share: null })
    assert.equal(await shareAddress(URL, undefined, nullError.nav), 'copied')
  })

  test('copies without a share sheet', async () => {
    const { nav, written } = fakeNavigator()
    assert.equal(await shareAddress(URL, 'Gwiazda', nav), 'copied')
    assert.deepEqual(written, [URL])
    assert.equal(await shareAddress(URL, 'Gwiazda', undefined), 'failed')
  })
})

describe('addressShareNotice and addressShareHandlers', () => {
  test('copied and failed raise a toast; a share sheet raises none', () => {
    assert.deepEqual(addressShareNotice('copied', labels), { message: 'Address copied', kind: 'success' })
    assert.deepEqual(addressShareNotice('failed', labels), { message: 'Could not copy', kind: 'error' })
    assert.equal(addressShareNotice('shared', labels), null)
    assert.equal(addressShareNotice('cancelled', labels), null)
  })

  test('copy and share notify their outcome', async () => {
    const notices = []
    const notify = (message, kind) => notices.push([kind, message])
    const { nav } = fakeNavigator({ share: 'ok' })
    const handlers = addressShareHandlers({ url: URL, title: 'Gwiazda', labels, notify, nav: () => nav })
    handlers.copy()
    await flush()
    handlers.share()
    await flush()
    assert.deepEqual(notices, [['success', 'Address copied']])
  })

  test('nothing happens without an address; the default navigator is the browser one', async () => {
    const notices = []
    const notify = (message, kind) => notices.push([kind, message])
    const empty = addressShareHandlers({ url: null, labels, notify })
    empty.copy()
    await flush()
    empty.share()
    await flush()
    assert.deepEqual(notices, [])
    const browser = addressShareHandlers({ url: URL, labels, notify })
    browser.copy()
    await flush()
    assert.equal(notices.length, 1)
  })
})

describe('shareableAddressLabels', () => {
  test('reads the shared catalog keys, with the caption when given', () => {
    const t = (key) => `[${key}]`
    assert.deepEqual(shareableAddressLabels(t), {
      copy: '[foundation.address.copy]',
      share: '[foundation.address.share]',
      newTab: '[foundation.address.newTab]',
      copied: '[foundation.address.copied]',
      copyFailed: '[foundation.address.copyFailed]',
    })
    assert.equal(shareableAddressLabels(t, 'Club page').caption, 'Club page')
  })
})
