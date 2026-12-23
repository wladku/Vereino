import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeTeamName } from '../team-name.ts'

test('normalizeTeamName ignores letter case, diacritics, punctuation and spacing', () => {
  assert.equal(normalizeTeamName('Orzeł Wólka'), 'orzel wolka')
  assert.equal(normalizeTeamName('  ORZEŁ-WÓLKA '), 'orzel wolka')
  assert.equal(normalizeTeamName('orzel   wolka'), 'orzel wolka')
  assert.equal(normalizeTeamName('KS "Victoria" II'), 'ks victoria ii')
  assert.equal(normalizeTeamName('Łódź 1910'), 'lodz 1910')
  assert.equal(normalizeTeamName('Gość'), 'gosc')
  assert.equal(normalizeTeamName('---'), '')
})
