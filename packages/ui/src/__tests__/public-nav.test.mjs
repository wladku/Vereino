// The links of the public header (navigation spec REQ-N09; E09-S07 #261): the order, the optional Facilities and
// Events links, the Contact link to the club page's contact block (#1450), the sign-in link carrying the club's slug, the
// current page's link and the chip row that scrolls its current chip into view.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PUBLIC_HEADER_LABEL_KEYS,
  privacyPolicyHref,
  publicClubHref,
  publicNavLinks,
  publicPrivacyHref,
  publicSignInHref,
  scrollCurrentChipIntoView,
} from '../public/public-nav.ts'

const labels = Object.fromEntries(PUBLIC_HEADER_LABEL_KEYS.map((key) => [key, `label:${key}`]))
const links = (pathname, nav = { facilities: false, events: false }, contact = false, slug = 'ks-avocado') =>
  publicNavLinks({ slug, nav, contact, pathname, labels })
const current = (pathname, nav) =>
  links(pathname, nav)
    .filter((link) => link.current)
    .map((link) => `${link.id}:${link.current}`)

test('hrefs of the club page and the club sign-in encode the slug', () => {
  assert.equal(publicClubHref('ks-avocado'), '/p/ks-avocado')
  assert.equal(publicSignInHref('a b'), '/login?club=a%20b')
})

test('the privacy link leads to the club address when set, else to the default notice (#469)', () => {
  assert.equal(publicPrivacyHref('a b'), '/p/a%20b/privacy')
  assert.deepEqual(privacyPolicyHref('ks-avocado', null), { href: '/p/ks-avocado/privacy', source: 'default' })
  assert.deepEqual(privacyPolicyHref('ks-avocado', ''), { href: '/p/ks-avocado/privacy', source: 'default' })
  assert.deepEqual(privacyPolicyHref('ks-avocado', 'https://club.example/privacy'), {
    href: 'https://club.example/privacy',
    source: 'club',
  })
})

test('without the optional blocks: Club, Sections, Sign in', () => {
  assert.deepEqual(links('/p/ks-avocado'), [
    { id: 'club', href: '/p/ks-avocado', label: 'label:club', current: 'page' },
    { id: 'sections', href: '/p/ks-avocado#sections', label: 'label:sections', current: false },
    { id: 'signIn', href: '/login?club=ks-avocado', label: 'label:signIn', current: false },
  ])
})

test('Events, Facilities and Contact appear only while the club publishes them, in their place', () => {
  const all = links('/p/ks-avocado', { facilities: true, events: true }, true)
  assert.deepEqual(
    all.map((link) => [link.id, link.href, link.label]),
    [
      ['club', '/p/ks-avocado', 'label:club'],
      ['sections', '/p/ks-avocado#sections', 'label:sections'],
      ['events', '/p/ks-avocado/events', 'label:events'],
      ['facilities', '/p/ks-avocado/places', 'label:facilities'],
      ['contact', '/p/ks-avocado#contact', 'label:contact'],
      ['signIn', '/login?club=ks-avocado', 'label:signIn'],
    ],
  )
  assert.deepEqual(
    links('/p/ks-avocado', { facilities: false, events: true }).map((link) => link.id),
    ['club', 'sections', 'events', 'signIn'],
  )
  assert.deepEqual(
    links('/p/ks-avocado', { facilities: true, events: false }, true).map((link) => link.id),
    ['club', 'sections', 'facilities', 'contact', 'signIn'],
  )
})

test('the current link follows the page (a section page marks Sections as its location); others mark none', () => {
  const nav = { facilities: true, events: true }
  assert.deepEqual(current('/p/ks-avocado/', nav), ['club:page'])
  // Contact is a place on the club page, never a page of its own.
  assert.deepEqual(
    links('/p/ks-avocado', nav, true)
      .filter((link) => link.current)
      .map((link) => link.id),
    ['club'],
  )
  assert.deepEqual(current('/p/ks-avocado/sections/football', nav), ['sections:location'])
  assert.deepEqual(current('/p/ks-avocado/sections', nav), [])
  assert.deepEqual(current('/p/ks-avocado/places', nav), ['facilities:page'])
  assert.deepEqual(current('/p/ks-avocado/places/hall/', nav), ['facilities:page'])
  assert.deepEqual(current('/p/ks-avocado/events', nav), ['events:page'])
  assert.deepEqual(current('/p/ks-avocado/s/0d4f', nav), [])
  assert.deepEqual(current('/p/ks-avocado/requests/verify/abc', nav), [])
  assert.deepEqual(current('/p/ks-avocado-two', nav), [])
  assert.deepEqual(current('/p/ks-avocado/placesx', nav), [])
})

test('the chip row centres its current chip; a row without one, or no row, stays where it is', () => {
  const row = (chip) => ({
    clientWidth: 300,
    scrollLeft: 7,
    querySelector: (selector) => (selector === '[aria-current]' ? chip : null),
  })
  const far = row({ offsetLeft: 500, offsetWidth: 100 })
  scrollCurrentChipIntoView(far)
  assert.equal(far.scrollLeft, 400)
  const first = row({ offsetLeft: 4, offsetWidth: 80 })
  scrollCurrentChipIntoView(first)
  assert.equal(first.scrollLeft, 0)
  const none = row(null)
  scrollCurrentChipIntoView(none)
  assert.equal(none.scrollLeft, 7)
  assert.doesNotThrow(() => scrollCurrentChipIntoView(null))
})
