// TEST-VS01 (new app style spec, REQ-VS04; #2162): the child colour slot follows the ward order and wraps after five.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PERSON_PALETTE_SIZE, personInitial, personMarkerIndex } from '../person-marker.ts'

const wards = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

test('the 1st ward gets slot 1, the 5th slot 5, the 6th starts again at 1', () => {
  assert.equal(PERSON_PALETTE_SIZE, 5)
  assert.deepEqual(
    wards.map((id) => personMarkerIndex(wards, id)),
    [1, 2, 3, 4, 5, 1, 2],
  )
})

test('a person outside the ward list gets no colour', () => {
  assert.equal(personMarkerIndex(wards, 'z'), null)
  assert.equal(personMarkerIndex([], 'a'), null)
})

test('the initial is the first letter in upper case, ? for an empty name', () => {
  assert.equal(personInitial(' ola'), 'O')
  assert.equal(personInitial('Łucja'), 'Ł')
  assert.equal(personInitial('   '), '?')
})
