import { describe, expect, it } from '@jest/globals'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'

/**
 * A stored in-app notification keeps its own `title_key` and `body_key`. The club administrators' notices sent before
 * the club access state moved to `club_core` (#1529) carry these `pilot_register` keys, so the catalogs keep them for
 * the deprecation window of DD-AS08 (club access state spec); without them the bell shows the raw keys (manual QA on
 * PR #1534).
 */
const LEGACY_STORED_KEYS = [
  'pilot_register.notifications.pilotEnding.title',
  'pilot_register.notifications.pilotEnding.titleWithClub',
  'pilot_register.notifications.pilotEnding.body',
  'pilot_register.notifications.pilotLapse.title',
  'pilot_register.notifications.pilotLapse.titleWithClub',
  'pilot_register.notifications.pilotLapse.body',
]

const CATALOGS: Record<string, Record<string, string>> = { en, pl }

describe('legacy stored notification keys (#1529, DD-AS08)', () => {
  it.each(['en', 'pl'])('the %s catalog still renders stored pilot_ending and pilot_lapse rows', (locale) => {
    const texts = CATALOGS[locale]
    for (const key of LEGACY_STORED_KEYS) {
      expect(typeof texts[key]).toBe('string')
      expect(texts[key].trim()).not.toBe('')
    }
    expect(texts['pilot_register.notifications.pilotEnding.titleWithClub']).toContain('{club}')
    expect(texts['pilot_register.notifications.pilotLapse.titleWithClub']).toContain('{club}')
  })
})
