// `ErrorSummary`, `FieldErrorMessage` and their model (R04.1–R04.3; #490): the summary lists every problem as a link
// to its field and renders nothing without a problem; a field names its error message; the focus moves to the first
// field to fix, or to a link's field, and nothing breaks without a document or a field. #1331: the field is scrolled
// to the middle of the screen, a group passes the focus to its first control, and a required field shows its mark.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ErrorSummary, FieldErrorMessage, RequiredMark, RequiredNote } from '../member/error-summary.tsx'
import {
  FIELD_GROUP_ATTRIBUTE,
  fieldErrorId,
  fieldProblemProps,
  focusField,
  focusFirstProblem,
  focusOnClick,
  problemOf,
  withServerProblem,
} from '../member/error-summary-model.ts'

const h = React.createElement
const problems = [
  { fieldId: 'subject', message: 'Enter a subject' },
  { fieldId: 'body', message: 'Enter a message' },
]

/** A document with the given field ids; `focused` records what took the focus. */
function fakeRoot(ids) {
  const focused = []
  return {
    focused,
    getElementById: (id) => (ids.includes(id) ? { focus: () => focused.push(id) } : null),
  }
}

test('the summary: a section labelled by the title and one link per problem, in order', () => {
  const html = renderToStaticMarkup(h(ErrorSummary, { title: 'Check the form', problems, 'data-testid': 'summary' }))
  assert.match(
    html,
    /^<section aria-labelledby="(.+?)-title" class="border-destructive [^"]*" data-testid="summary" data-error-summary="">/,
  )
  assert.match(html, /<h2 id="[^"]+-title" class="text-base font-semibold">Check the form<\/h2>/)
  assert.ok(html.indexOf('href="#subject"') < html.indexOf('href="#body"'))
  assert.match(html, /<a href="#subject" class="text-destructive [^"]*">Enter a subject<\/a>/)
  assert.match(html, /<a href="#body" class="[^"]*">Enter a message<\/a>/)
})

test('the summary takes an extra class and renders nothing without a problem', () => {
  assert.match(renderToStaticMarkup(h(ErrorSummary, { title: 'T', problems, className: 'mb-2' })), /p-4 mb-2"/)
  assert.equal(renderToStaticMarkup(h(ErrorSummary, { title: 'T', problems: [] })), '')
})

test('the field message carries the id the field names, and nothing without a message', () => {
  assert.equal(
    renderToStaticMarkup(h(FieldErrorMessage, { fieldId: 'subject', message: 'Enter a subject', 'data-testid': 'e' })),
    '<p id="subject-error" class="text-destructive text-sm" data-testid="e">Enter a subject</p>',
  )
  assert.equal(renderToStaticMarkup(h(FieldErrorMessage, { fieldId: 'subject', message: null })), '')
  assert.equal(fieldErrorId('body'), 'body-error')
})

test('problemOf and fieldProblemProps: invalid and described by the message, else only the hint', () => {
  assert.equal(problemOf(problems, 'body'), 'Enter a message')
  assert.equal(problemOf(problems, 'about'), null)
  assert.deepEqual(fieldProblemProps(problems, 'subject'), {
    'aria-invalid': true,
    'aria-describedby': 'subject-error',
  })
  assert.deepEqual(fieldProblemProps(problems, 'body', 'hint'), {
    'aria-invalid': true,
    'aria-describedby': 'hint body-error',
  })
  assert.deepEqual(fieldProblemProps(problems, 'about', 'hint'), { 'aria-describedby': 'hint' })
  assert.deepEqual(fieldProblemProps(problems, 'about'), {})
})

test('withServerProblem: the server problem at its place in the field order, never over a problem of its own', () => {
  const order = ['subject', 'about', 'body']
  const server = { fieldId: 'about', message: 'Taken' }
  assert.deepEqual(withServerProblem(problems, null, order), problems)
  assert.deepEqual(withServerProblem(problems, server, order), [problems[0], server, problems[1]])
  assert.deepEqual(withServerProblem(problems, { fieldId: 'body', message: 'Refused' }, order), problems)
  assert.deepEqual(withServerProblem(problems, { fieldId: 'other', message: 'Odd' }, order), [
    ...problems,
    { fieldId: 'other', message: 'Odd' },
  ])
  assert.deepEqual(withServerProblem([], server, order), [server])
})

test('focus: the first problem, a given field, a link; false without the field, a problem or a document', () => {
  const root = fakeRoot(['subject', 'body'])
  assert.equal(focusFirstProblem(problems, root), true)
  assert.equal(focusField('body', root), true)
  assert.equal(focusField('missing', root), false)
  assert.equal(focusFirstProblem([], root), false)
  let prevented = false
  focusOnClick('subject', root)({ preventDefault: () => (prevented = true) })
  assert.equal(prevented, true)
  assert.deepEqual(root.focused, ['subject', 'body', 'subject'])
  // Node has no `document`: the default root is missing, so nothing is focused.
  assert.equal(focusField('subject'), false)
  assert.equal(focusField('subject', undefined), false)
})

/** A DOM-like element: records scrolls and focus calls; a group answers `querySelector` with `inner`. */
function element(log, name, { group = false, inner = null } = {}) {
  return {
    focus: (options) => log.push(`focus ${name} ${JSON.stringify(options)}`),
    scrollIntoView: (options) => log.push(`scroll ${name} ${options.block}`),
    getAttribute: (attribute) => (group && attribute === FIELD_GROUP_ATTRIBUTE ? '' : null),
    querySelector: (selector) => {
      log.push(`query ${name} ${selector.startsWith('input:not([disabled])') ? 'controls' : selector}`)
      return inner
    },
  }
}

test('focus scrolls a field to the middle; a group focuses its first control, or itself without one', () => {
  const log = []
  const first = element(log, 'monday')
  const fields = {
    time: element(log, 'time'),
    days: element(log, 'days', { group: true, inner: first }),
    empty: element(log, 'empty', { group: true }),
  }
  const root = { getElementById: (id) => fields[id] ?? null }
  assert.equal(focusField('time', root), true)
  assert.equal(focusField('days', root), true)
  assert.equal(focusField('empty', root), true)
  assert.deepEqual(log, [
    'scroll time center',
    'focus time {"preventScroll":true}',
    'query days controls',
    'scroll monday center',
    'focus monday {"preventScroll":true}',
    'query empty controls',
    'scroll empty center',
    'focus empty {"preventScroll":true}',
  ])
})

test('the required mark: a star hidden from screen readers, with an optional spoken label', () => {
  assert.equal(
    renderToStaticMarkup(h(RequiredMark)),
    '<span aria-hidden="true" class="text-destructive ms-0.5" data-required-mark="">*</span>',
  )
  assert.match(
    renderToStaticMarkup(h(RequiredMark, { srLabel: 'required' })),
    /<span class="sr-only"> \(required\)<\/span>$/,
  )
})

test('the required note: the text once per form, with an extra class', () => {
  assert.equal(
    renderToStaticMarkup(h(RequiredNote, { text: '* required' })),
    '<p class="text-muted-foreground text-xs" data-required-note="">* required</p>',
  )
  assert.match(renderToStaticMarkup(h(RequiredNote, { text: 'x', className: 'mb-2' })), /text-xs mb-2"/)
})
