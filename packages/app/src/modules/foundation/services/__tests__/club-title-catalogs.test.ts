import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { CLUB_TITLE_SUFFIX, clubTitleKey } from '../../lib/club-title'

// Guardian account spec phase 5 (DD-GA12; #1143): every notification title of a Vereino catalog
// (`<module>.notifications.<notice>.title`, or a `…Title` a module sets in code such as `restoredTitle`) has its club
// variant — the same text behind "{club}: " — in both languages, so a linked person's notice never shows a bare key;
// and no club variant outlives its title.
const APP_ROOT = path.resolve(__dirname, '../../../../..')
const MODULES: string[] = (
  JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'vereino-modules.json'), 'utf8')) as { modules: string[] }
).modules
const LOCALES = ['en', 'pl'] as const
const NOTIFICATION_TITLE = /^[a-z_]+\.notifications\.[A-Za-z0-9_]+\.(title|[a-z]+Title)$/

function catalogs(locale: string): Record<string, string>[] {
  return MODULES.map((moduleId) => path.join(APP_ROOT, 'src/modules', moduleId, 'i18n', `${locale}.json`))
    .filter((file) => fs.existsSync(file))
    .map((file) => JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>)
}

describe('club title keys in the catalogs', () => {
  it('recognises notification titles and nothing else', () => {
    expect(NOTIFICATION_TITLE.test('communication.notifications.announcement.title')).toBe(true)
    expect(NOTIFICATION_TITLE.test('activities.notifications.occurrenceMoved.restoredTitle')).toBe(true)
    expect(NOTIFICATION_TITLE.test('people.notifications.turns18Soon.title')).toBe(true)
    expect(NOTIFICATION_TITLE.test('communication.notifications.announcement.body')).toBe(false)
    expect(NOTIFICATION_TITLE.test('payments.club.title')).toBe(false)
  })

  it.each(LOCALES)('every notification title has its club variant in %s', (locale) => {
    const missing: string[] = []
    let titles = 0
    for (const texts of catalogs(locale)) {
      for (const [key, text] of Object.entries(texts)) {
        if (!NOTIFICATION_TITLE.test(key)) continue
        titles += 1
        if (texts[clubTitleKey(key)] !== `{club}: ${text}`) missing.push(key)
      }
    }
    expect(missing).toEqual([])
    expect(titles).toBeGreaterThan(30)
  })

  it.each(LOCALES)('no club variant in %s lacks its title', (locale) => {
    const orphans: string[] = []
    for (const texts of catalogs(locale)) {
      for (const key of Object.keys(texts)) {
        if (!key.endsWith(CLUB_TITLE_SUFFIX)) continue
        const base = key.slice(0, -CLUB_TITLE_SUFFIX.length)
        if (!NOTIFICATION_TITLE.test(base) || !(base in texts)) orphans.push(key)
      }
    }
    expect(orphans).toEqual([])
  })
})
