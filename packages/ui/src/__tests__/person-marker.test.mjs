// `PersonMarker` (#2162, REQ-VS04): the initial on the slot's colour, beside the name; neutral outside the ward list.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PersonMarker } from '../member/person-marker.tsx'

const h = React.createElement

test('each slot uses its own token pair and the marker sits beside the name', () => {
  for (const index of [1, 2, 3, 4, 5]) {
    const html = renderToStaticMarkup(h(PersonMarker, { name: 'ola', index }))
    assert.match(
      html,
      new RegExp(
        `^<span class="inline-flex min-w-0 items-center gap-2"><span aria-hidden="true" class="font-heading inline-flex shrink-0 items-center justify-center rounded-full font-extrabold size-8 text-sm bg-person-${String(index)} text-person-${String(index)}-foreground" data-person-marker="${String(index)}">O</span><span class="min-w-0 break-words">ola</span></span>$`,
      ),
    )
  }
})

test('a person outside the list is neutral; the small size and the class name apply', () => {
  const html = renderToStaticMarkup(h(PersonMarker, { name: 'Jan', index: null, size: 'sm', className: 'mt-1' }))
  assert.match(html, /^<span class="inline-flex min-w-0 items-center gap-2 mt-1">/)
  assert.match(html, /size-6 text-xs bg-muted text-foreground border border-border" data-person-marker="none">J</)
})

test('without the name only the decorative circle renders', () => {
  const html = renderToStaticMarkup(h(PersonMarker, { name: 'Ewa', index: 2, showName: false }))
  assert.match(html, /^<span aria-hidden="true" class="[^"]*bg-person-2[^"]*" data-person-marker="2">E<\/span>$/)
})
