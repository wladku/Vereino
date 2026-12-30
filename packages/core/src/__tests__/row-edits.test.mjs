import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EDIT_TOLERANCE_MS, editedSinceCreated } from '../row-edits.ts'

const created = new Date('2026-12-01T10:00:00.000Z')

test('editedSinceCreated ignores the stamps of the creating command and missing stamps', () => {
  assert.equal(EDIT_TOLERANCE_MS, 1000)
  assert.equal(editedSinceCreated({ createdAt: created, updatedAt: new Date('2026-12-01T10:00:00.400Z') }), false)
  assert.equal(editedSinceCreated({ createdAt: created, updatedAt: new Date('2026-12-01T10:00:01.000Z') }), false)
  assert.equal(editedSinceCreated({ createdAt: null, updatedAt: created }), false)
  assert.equal(editedSinceCreated({ createdAt: created }), false)
})

test('editedSinceCreated reports a later version', () => {
  assert.equal(editedSinceCreated({ createdAt: created, updatedAt: new Date('2026-12-01T10:00:01.001Z') }), true)
})
