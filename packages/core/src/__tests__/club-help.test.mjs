// The help links (#1877, #2051): the language of a locale, the index, and the guide for the reader's role.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import {
  CLUB_HELP_BASE,
  CLUB_HELP_GUIDES,
  clubHelpGuideHref,
  clubHelpIndexHref,
  clubHelpLanguage,
} from '../club-help.ts'

test('a Polish locale reads Polish, every other one English', () => {
  for (const locale of ['pl', ' PL-pl ', 'pl_PL']) assert.equal(clubHelpLanguage(locale), 'pl')
  for (const locale of ['en', 'plx', 'de', '', undefined, null, 3]) assert.equal(clubHelpLanguage(locale), 'en')
})

test('the index is in the reader’s language', () => {
  assert.equal(clubHelpIndexHref('pl-PL'), `${CLUB_HELP_BASE}/pl/README.md`)
  assert.equal(clubHelpIndexHref('de'), `${CLUB_HELP_BASE}/en/README.md`)
})

test('the guide follows the reader’s role and language', () => {
  assert.equal(clubHelpGuideHref(['self', 'treasurer'], 'pl'), `${CLUB_HELP_BASE}/pl/treasurer-first-month.md`)
  assert.equal(clubHelpGuideHref(['coordinator'], 'en'), `${CLUB_HELP_BASE}/en/coordinator-launch-week.md`)
  assert.equal(clubHelpGuideHref(['guardian'], 'en'), `${CLUB_HELP_BASE}/en/guardian-first-sign-in.md`)
})

test('a reader with several roles gets the first guide of the list', () => {
  assert.equal(clubHelpGuideHref(['guardian', 'coach'], 'en'), `${CLUB_HELP_BASE}/en/coach-at-training.md`)
  assert.equal(
    clubHelpGuideHref(['treasurer', 'coordinator', 'club_admin'], 'en'),
    `${CLUB_HELP_BASE}/en/administrator-first-evening.md`,
  )
})

test('a reader without a guided role gets none', () => {
  assert.equal(clubHelpGuideHref(['self', 'facility_operator'], 'en'), null)
  assert.equal(clubHelpGuideHref([], 'pl'), null)
})

test('every guide exists in both languages', () => {
  for (const { file } of CLUB_HELP_GUIDES) {
    for (const language of ['en', 'pl']) {
      const path = new URL(`../../../../docs/help/${language}/${file}`, import.meta.url)
      assert.ok(existsSync(path), `docs/help/${language}/${file}`)
    }
  }
})
