// `DecisionCard` (#2162, DD-VS05, J-VS01): yellow while the decision waits, a card with a success or neutral band (icon +
// word, `role="status"`) after the answer; a failed answer shows its message inside the card.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DecisionCard } from '../member/decision-card.tsx'

const h = React.createElement

test('waiting: the awaiting tokens, the title, the actions in two columns from 360 px and an empty status', () => {
  const html = renderToStaticMarkup(
    h(
      DecisionCard,
      { id: 'd1', title: 'Match Saturday', description: 'Answer by Fri 18:00', outcome: null, 'data-testid': 'dc' },
      h('button', { type: 'button' }, 'Yes'),
      h('button', { type: 'button' }, 'No'),
    ),
  )
  assert.match(
    html,
    /^<section aria-labelledby="d1-title" class="rounded-card relative flex flex-col overflow-hidden border bg-awaiting text-awaiting-foreground border-awaiting-border" data-testid="dc" data-decision="awaiting">/,
  )
  assert.match(
    html,
    /<h3 id="d1-title" class="font-heading text-lg font-extrabold">Match Saturday<\/h3><div class="text-sm">Answer by Fri 18:00<\/div>/,
  )
  assert.match(
    html,
    /<div class="xs:grid-cols-2 grid gap-2"><button type="button">Yes<\/button><button type="button">No<\/button><\/div>/,
  )
  assert.match(html, /<div role="status" class="sr-only" data-testid="dc-outcome"><\/div><\/section>$/)
  assert.doesNotMatch(html, /role="alert"/)
})

test('answered yes: the card surface and a success band with the check icon and the word', () => {
  const html = renderToStaticMarkup(
    h(
      DecisionCard,
      { id: 'd2', title: 'T', outcome: { kind: 'success', label: 'Attending' } },
      h('button', null, 'Change'),
    ),
  )
  assert.match(
    html,
    /class="rounded-card relative flex flex-col overflow-hidden border bg-card text-card-foreground" data-decision="success"/,
  )
  assert.match(
    html,
    /<div role="status" class="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-status-success-bg text-status-success-text"><svg[^>]*class="lucide[^"]*lucide-circle-check[^"]*size-4 shrink-0"[^>]*>.*<\/svg><span>Attending<\/span><\/div>/,
  )
  assert.doesNotMatch(html, /awaiting/)
})

test('answered no: neutral, never error, with the X icon', () => {
  const html = renderToStaticMarkup(
    h(DecisionCard, { id: 'd3', title: 'T', outcome: { kind: 'neutral', label: 'Not attending' } }),
  )
  assert.match(html, /data-decision="neutral"/)
  assert.match(
    html,
    /bg-status-neutral-bg text-status-neutral-text"><svg[^>]*lucide-x[^>]*>.*<\/svg><span>Not attending<\/span>/,
  )
  assert.doesNotMatch(html, /error|grid gap-2/)
})

test('a failed answer shows its message inside the still-yellow card, focusable for the page to move focus to', () => {
  const html = renderToStaticMarkup(h(DecisionCard, { id: 'd4', title: 'T', outcome: null, error: 'Deadline passed' }))
  assert.match(html, /bg-awaiting/)
  assert.match(
    html,
    /<p id="d4-error" role="alert" tabindex="-1" class="flex items-start gap-2 text-sm font-medium"><svg[^>]*text-destructive[^>]*>.*<\/svg><span>Deadline passed<\/span><\/p>/,
  )
})
