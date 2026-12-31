// The club header of the new app style (#2162, DD-VS03, DD-VS04): the bar keeps its test ids and text; the line drawing
// (currentColor only), the fallback shield and the hero slot show only in the new look (`refresh:`).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ClubHeader, ClubHeaderHero } from '../member/club-header.tsx'
import { ClubLineArt } from '../member/club-line-art.tsx'

const h = React.createElement

test('the line drawing is decorative and drawn only in currentColor at the pattern opacity', () => {
  const html = renderToStaticMarkup(h(ClubLineArt, {}))
  assert.match(html, /^<svg aria-hidden="true" focusable="false"/)
  assert.match(html, /stroke="currentColor"/)
  assert.match(html, /class="pointer-events-none opacity-\(--club-pattern-opacity\)"/)
  // No colour literal anywhere in the drawing.
  assert.doesNotMatch(html, /#[0-9a-f]{3,6}\b|rgb\(|hsl\(/i)
  assert.match(renderToStaticMarkup(h(ClubLineArt, { className: 'x' })), /opacity-\(--club-pattern-opacity\) x"/)
})

test('without a logo: the shield with the initial, hidden outside the new look; the name keeps its text', () => {
  const html = renderToStaticMarkup(h(ClubHeader, { name: 'ks Avocado' }))
  assert.match(html, /data-testid="club-header-bar"/)
  assert.match(
    html,
    /<svg[^>]*class="[^"]*refresh:block absolute inset-0 hidden size-full" data-testid="club-line-art"/,
  )
  assert.match(
    html,
    /<span aria-hidden="true" class="refresh:flex relative hidden size-10 shrink-0 items-center justify-center" data-testid="club-shield">.*<span class="text-club-accent font-heading relative text-lg font-extrabold">K<\/span><\/span><p /,
  )
  assert.match(html, /data-testid="club-name"><span>ks Avocado<\/span><\/p>/)
  assert.doesNotMatch(html, /club-logo|club-header-hero/)
})

test('with a logo: the image inside the name, no shield; the action after the name', () => {
  const html = renderToStaticMarkup(
    h(ClubHeader, { name: 'KS', logoUrl: '/l.png', action: h('button', { type: 'button' }, 'Switch') }),
  )
  assert.doesNotMatch(html, /club-shield/)
  assert.match(
    html,
    /<img src="\/l.png" alt=""[^>]*data-testid="club-logo"\/><span>KS<\/span><\/p><button type="button">Switch<\/button>/,
  )
})

test('the hero slot renders under the name row, only in the new look', () => {
  const html = renderToStaticMarkup(
    h(ClubHeader, { name: 'KS', hero: h(ClubHeaderHero, null, h('p', null, 'Next session')) }),
  )
  assert.match(
    html,
    /<\/p><\/div><div class="refresh:block hidden"><div class="relative mx-auto flex max-w-3xl flex-col gap-3 px-4 pb-5" data-testid="club-header-hero"><p>Next session<\/p><\/div><\/div><\/div>$/,
  )
})
