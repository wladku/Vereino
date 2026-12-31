// TEST-VS01 (new app style spec, #2162): the switch parser, the surface of a path and the `<html>` attributes.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  STYLE_REFRESH_CLASS,
  STYLE_REFRESH_MODES,
  STYLE_SURFACE_HEADER,
  parseStyleRefresh,
  styleRefreshCovers,
  styleRefreshHtmlAttributes,
  styleSurfaceFromHeader,
  styleSurfaceOf,
} from '../style-refresh.ts'

test('the switch has three values, the header and class names are fixed', () => {
  assert.deepEqual(STYLE_REFRESH_MODES, ['off', 'member', 'all'])
  assert.equal(STYLE_SURFACE_HEADER, 'x-vereino-surface')
  assert.equal(STYLE_REFRESH_CLASS, 'vr')
})

test('unset or empty is off without a warning', () => {
  for (const value of [undefined, null, '', '   ']) {
    assert.deepEqual(parseStyleRefresh(value), { mode: 'off', unknownValue: null })
  }
})

test('the known values are read whatever their case and spaces', () => {
  assert.deepEqual(parseStyleRefresh('off'), { mode: 'off', unknownValue: null })
  assert.deepEqual(parseStyleRefresh(' Member '), { mode: 'member', unknownValue: null })
  assert.deepEqual(parseStyleRefresh('ALL'), { mode: 'all', unknownValue: null })
})

test('an unknown value is off and keeps the raw value for the warning', () => {
  assert.deepEqual(parseStyleRefresh('on'), { mode: 'off', unknownValue: 'on' })
  assert.deepEqual(parseStyleRefresh(' panel'), { mode: 'off', unknownValue: ' panel' })
})

test('/backend and below is the panel, every other page the member surface', () => {
  assert.equal(styleSurfaceOf('/backend'), 'panel')
  assert.equal(styleSurfaceOf('/backend/people'), 'panel')
  for (const path of ['/', '/club', '/login', '/p/klub', '/backendish', '/club/backend']) {
    assert.equal(styleSurfaceOf(path), 'member', path)
  }
})

test('member covers only the member surface, all covers both, off neither', () => {
  assert.equal(styleRefreshCovers('off', 'member'), false)
  assert.equal(styleRefreshCovers('off', 'panel'), false)
  assert.equal(styleRefreshCovers('member', 'member'), true)
  assert.equal(styleRefreshCovers('member', 'panel'), false)
  assert.equal(styleRefreshCovers('all', 'member'), true)
  assert.equal(styleRefreshCovers('all', 'panel'), true)
})

test('the header value is a surface only when it is panel or member', () => {
  assert.equal(styleSurfaceFromHeader('panel'), 'panel')
  assert.equal(styleSurfaceFromHeader('member'), 'member')
  for (const value of [null, undefined, '', 'Panel', 'admin']) assert.equal(styleSurfaceFromHeader(value), null)
})

test('the html attributes appear only when the switch covers the surface', () => {
  assert.deepEqual(styleRefreshHtmlAttributes('all', 'panel'), { className: 'vr', 'data-surface': 'panel' })
  assert.deepEqual(styleRefreshHtmlAttributes('member', 'member'), { className: 'vr', 'data-surface': 'member' })
  assert.deepEqual(styleRefreshHtmlAttributes('member', 'panel'), {})
  assert.deepEqual(styleRefreshHtmlAttributes('off', 'member'), {})
  assert.deepEqual(styleRefreshHtmlAttributes('all', null), {})
})
