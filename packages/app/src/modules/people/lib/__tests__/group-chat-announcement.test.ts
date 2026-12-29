// The group chat text that announces the app (#2052): the catalog call, and the base text and its vocabulary variants
// in both languages name the club and hold no link, code or contact (D-044).
import { describe, expect, it, jest } from '@jest/globals'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'
import {
  GROUP_CHAT_ANNOUNCEMENT_KEY,
  GROUP_CHAT_ANNOUNCEMENT_PARAMS,
  groupChatAnnouncement,
} from '../group-chat-announcement'

const catalogs: Record<string, Record<string, string>> = { en, pl }

describe('groupChatAnnouncement (#2052)', () => {
  it('asks the catalog for the text with the trimmed club name', () => {
    const t = jest.fn((key: string, params?: Record<string, string>): string => `${key}|${params?.club ?? ''}`)
    expect(groupChatAnnouncement(t, '  KS Victoria ')).toBe('people.groupChat.text|KS Victoria')
    expect(t).toHaveBeenCalledWith(GROUP_CHAT_ANNOUNCEMENT_KEY, { club: 'KS Victoria' })
  })

  // The base text and its vocabulary variants (`__instruction`, `__classes`), in both languages.
  const texts = Object.entries(catalogs).flatMap(([locale, catalog]) =>
    Object.entries(catalog)
      .filter(([key]) => key === GROUP_CHAT_ANNOUNCEMENT_KEY || key.startsWith(`${GROUP_CHAT_ANNOUNCEMENT_KEY}__`))
      .map(([key, text]) => [`${locale} ${key}`, text] as const),
  )

  it('has the base text and both variants in both languages', () => {
    expect(texts.map(([name]) => name).sort()).toEqual(
      ['en', 'pl'].flatMap((locale) =>
        ['', '__classes', '__instruction'].map((suffix) => `${locale} ${GROUP_CHAT_ANNOUNCEMENT_KEY}${suffix}`),
      ),
    )
  })

  it.each(texts)('%s names the club and holds no link, code or contact', (_name: string, text: string) => {
    const params = [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1])
    expect(params).toEqual([...GROUP_CHAT_ANNOUNCEMENT_PARAMS])
    // No address of any kind (D-044: no open join link), no code, no e-mail address or phone number.
    expect(text).not.toMatch(/https?:|www\.|\/\/|\.[a-z]{2,}\//i)
    expect(text).not.toMatch(/@/)
    expect(text).not.toMatch(/\d/)
  })
})
