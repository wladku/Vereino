// Filter chips and option cards (#2162, DD-VS06): selection in `--primary`, the focus indicator, 44 px targets, native
// controls, labels that wrap.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FilterChip, OptionCard } from '../member/choice-controls.tsx'

const h = React.createElement

/** The element `render` returns, with its props, without a DOM (the click and change handlers are plain props). */
function element(component, props, ...children) {
  return component({ ...props, children: children.length > 1 ? children : children[0] })
}

test('a chip is a toggle button: pressed in the primary colour, idle on the card', () => {
  const pressed = renderToStaticMarkup(
    h(FilterChip, { pressed: true, onPressedChange: () => undefined, 'data-testid': 'c' }, 'Ola'),
  )
  assert.match(
    pressed,
    /^<button type="button" aria-pressed="true" class="focus-visible:focus-indicator inline-flex min-h-11 max-w-full[^"]*whitespace-normal[^"]*bg-primary text-primary-foreground border-primary" data-testid="c"><svg[^>]*lucide-check[^>]*>.*<\/svg>Ola<\/button>$/,
  )
  const idle = renderToStaticMarkup(
    h(FilterChip, { pressed: false, onPressedChange: () => undefined, disabled: true }, 'Jan'),
  )
  assert.match(
    idle,
    /aria-pressed="false" disabled="" class="[^"]*bg-card text-foreground border-input hover:bg-muted">Jan<\/button>$/,
  )
})

test('clicking a chip asks for the opposite state', () => {
  const calls = []
  element(FilterChip, { pressed: false, onPressedChange: (value) => calls.push(value) }, 'Ola').props.onClick()
  element(FilterChip, { pressed: true, onPressedChange: (value) => calls.push(value) }, 'Ola').props.onClick()
  assert.deepEqual(calls, [true, false])
})

test('an option card is a label around a native radio; checked uses the primary border', () => {
  const html = renderToStaticMarkup(
    h(OptionCard, {
      name: 'child',
      value: 'ola',
      checked: true,
      onChange: () => undefined,
      label: 'Ola',
      description: 'Trampkarze',
      leading: h('span', null, 'O'),
      'data-testid': 'o',
    }),
  )
  assert.match(
    html,
    /^<label class="rounded-card has-focus-visible:focus-indicator relative flex min-h-11 cursor-pointer items-center gap-3 border-2 p-3 border-primary bg-card" data-testid="o" data-checked="true">/,
  )
  assert.match(
    html,
    /<input type="radio" class="size-5 shrink-0 focus-visible:outline-none" name="child" checked="" value="ola"\/><span>O<\/span>/,
  )
  assert.match(
    html,
    /<span class="font-medium">Ola<\/span><span class="text-muted-foreground text-sm">Trampkarze<\/span>/,
  )
})

test('an unchecked, disabled checkbox card without description', () => {
  const html = renderToStaticMarkup(
    h(OptionCard, {
      type: 'checkbox',
      name: 'c',
      value: 'v',
      checked: false,
      disabled: true,
      onChange: () => undefined,
      label: 'L',
    }),
  )
  assert.match(html, /border-border bg-card hover:bg-muted cursor-not-allowed opacity-50" data-checked="false">/)
  assert.match(
    html,
    /<input type="checkbox" disabled="" class="size-5 shrink-0 focus-visible:outline-none" name="c" value="v"\/>/,
  )
  assert.doesNotMatch(html, /text-muted-foreground/)
})

test('a change reports the input checked state', () => {
  const calls = []
  const label = element(OptionCard, {
    name: 'n',
    value: 'v',
    checked: false,
    onChange: (value) => calls.push(value),
    label: 'L',
  })
  const input = label.props.children[0]
  input.props.onChange({ currentTarget: { checked: true } })
  assert.deepEqual(calls, [true])
})
