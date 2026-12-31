// #1910: a member page whose record is missing shows its back link, one `h1` and the sentence in an information notice
// (new app style DD-VS05) that carries the test id.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemberNotFound } from '../member/member-not-found.tsx'

const h = React.createElement

test('back link, one heading, then the sentence in an information notice', () => {
  const html = renderToStaticMarkup(
    h(MemberNotFound, {
      title: 'Session not found',
      message: 'This session is not in your calendar.',
      back: h('a', { href: '/club/calendar' }, 'Back'),
      'data-testid': 'club-session-missing',
    }),
  )
  assert.match(html, /^<a href="\/club\/calendar">Back<\/a><h1 class="text-xl font-semibold">Session not found<\/h1>/)
  assert.equal(html.split('<h1').length - 1, 1)
  assert.match(
    html,
    /<div role="alert" [^>]*data-status="information" data-style="lighter" data-testid="club-session-missing">/,
  )
  assert.match(html, /<p class="max-w-prose">This session is not in your calendar\.<\/p><\/div><\/div>$/)
})

test('without a back link the heading comes first', () => {
  const html = renderToStaticMarkup(h(MemberNotFound, { title: 'Outline not found', message: 'Gone.' }))
  assert.match(html, /^<h1 class="text-xl font-semibold">Outline not found<\/h1><div role="alert"/)
  assert.doesNotMatch(html, /data-testid/)
})
