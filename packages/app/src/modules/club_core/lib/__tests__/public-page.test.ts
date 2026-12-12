import { describe, expect, it } from '@jest/globals'
import {
  cardsAtLevel,
  publicLevels,
  CLUB_CORE_BLOCK_KEYS,
  clubContact,
  clubLinks,
  clubNav,
  isMaterialPublished,
  phoneHref,
  groupAgeLabel,
  pluralForm,
  providerMayContribute,
  sectionBlocks,
  signUpTarget,
  type SectionMaterialRow,
  type SectionPublicContent,
} from '../public-page'
import { DEFAULT_PUBLICATION, type Publication } from '../publication'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'

const everything: Publication = {
  enabled: true,
  blocks: {
    description_schedule: true,
    conditions: true,
    prices: true,
    coaches: true,
    materials: true,
    contact: true,
    places_calendar: true,
    online_requests: true,
    events: true,
  },
}

const content: SectionPublicContent = {
  publicDescription: 'Swimming lessons for children.',
  publicConditions: 'Swimsuit, cap, declaration.',
  publicContactName: 'Section coordinator',
  publicContactEmail: 'basen@example.org',
  publicContactPhone: '+48 600 000 000',
}

const materials: SectionMaterialRow[] = [
  {
    id: 'm1',
    title: 'Regulations',
    fileName: 'regulamin.pdf',
    mimeType: 'application/pdf',
    fileSize: 1000,
    isPublic: true,
  },
  {
    id: 'm2',
    title: 'Internal notes',
    fileName: 'notes.pdf',
    mimeType: 'application/pdf',
    fileSize: 10,
    isPublic: false,
  },
]

const url = (id: string) => `/files/${id}`

describe('section blocks of club_core', () => {
  it('returns every enabled block with its content, and only the public materials', () => {
    expect(sectionBlocks(everything, content, materials, url)).toEqual({
      description: { text: 'Swimming lessons for children.' },
      conditions: { text: 'Swimsuit, cap, declaration.' },
      materials: {
        items: [
          {
            id: 'm1',
            title: 'Regulations',
            fileName: 'regulamin.pdf',
            mimeType: 'application/pdf',
            fileSize: 1000,
            url: '/files/m1',
          },
        ],
      },
      contact: { name: 'Section coordinator', email: 'basen@example.org', phone: '+48 600 000 000' },
    })
  })

  it('leaves a disabled block out of the result (not just empty)', () => {
    const onlyContact: Publication = { enabled: true, blocks: { ...DEFAULT_PUBLICATION.blocks, contact: true } }
    const blocks = sectionBlocks(onlyContact, content, materials, url)
    expect(Object.keys(blocks)).toEqual(['contact'])
  })

  it('leaves everything out while the page is off', () => {
    expect(sectionBlocks({ ...everything, enabled: false }, content, materials, url)).toEqual({})
  })

  it('leaves an enabled block with nothing to show out, and keeps a partial contact', () => {
    const empty: SectionPublicContent = {
      publicDescription: '  ',
      publicConditions: null,
      publicContactName: null,
      publicContactEmail: '',
      publicContactPhone: null,
    }
    expect(sectionBlocks(everything, empty, [materials[1]], url)).toEqual({})
    expect(sectionBlocks(everything, { ...empty, publicContactPhone: '123' }, [], url)).toEqual({
      contact: { name: null, email: null, phone: '123' },
    })
    expect(sectionBlocks(everything, { ...empty, publicContactEmail: 'a@b.c' }, [], url)).toEqual({
      contact: { name: null, email: 'a@b.c', phone: null },
    })
  })

  it('shows the club phone only with the contact block', () => {
    expect(clubContact(everything, '+48 22 000 00 00')).toEqual({ phone: '+48 22 000 00 00' })
    expect(clubContact(everything, null)).toBeNull()
    expect(clubContact({ ...everything, blocks: { ...everything.blocks, contact: false } }, '1')).toBeNull()
  })

  it('publishes each footer link only when it is filled with an http(s) URL (#195)', () => {
    expect(clubLinks('https://club.example/rules.pdf', 'http://club.example/privacy')).toEqual({
      rules: 'https://club.example/rules.pdf',
      privacyPolicy: 'http://club.example/privacy',
    })
    expect(clubLinks(null, null)).toEqual({ rules: null, privacyPolicy: null })
    expect(clubLinks('javascript:alert(1)', 'https://club.example/privacy')).toEqual({
      rules: null,
      privacyPolicy: 'https://club.example/privacy',
    })
  })

  it('shows Facilities only with the places calendar and Events only with the events block (#261, #263)', () => {
    expect(clubNav({ ...everything, blocks: { ...everything.blocks, places_calendar: true, events: false } })).toEqual({
      facilities: true,
      events: false,
    })
    expect(clubNav({ ...everything, blocks: { ...everything.blocks, places_calendar: false, events: true } })).toEqual({
      facilities: false,
      events: true,
    })
    expect(clubNav(DEFAULT_PUBLICATION)).toEqual({ facilities: false, events: false })
  })

  it('publishes a material only when it is public and the materials block is on', () => {
    expect(isMaterialPublished(everything, { isPublic: true })).toBe(true)
    expect(isMaterialPublished(everything, { isPublic: false })).toBe(false)
    expect(isMaterialPublished({ ...everything, enabled: false }, { isPublic: true })).toBe(false)
  })
})

describe('block providers of other modules', () => {
  it('may contribute only with their published block and a key club_core does not own', () => {
    expect(CLUB_CORE_BLOCK_KEYS).toEqual(['description', 'conditions', 'materials', 'contact'])
    expect(providerMayContribute(everything, { block: 'prices', key: 'prices' })).toBe(true)
    expect(providerMayContribute(DEFAULT_PUBLICATION, { block: 'prices', key: 'prices' })).toBe(false)
    expect(providerMayContribute(everything, { block: 'description_schedule', key: 'description' })).toBe(false)
  })
})

describe('pluralForm', () => {
  it('picks the Polish forms for one, few and many', () => {
    expect(pluralForm('pl', 1)).toBe('one')
    expect(pluralForm('pl', 2)).toBe('few')
    expect(pluralForm('pl', 5)).toBe('many')
  })

  it('picks one and other in English', () => {
    expect(pluralForm('en', 1)).toBe('one')
    expect(pluralForm('en', 3)).toBe('other')
  })

  it('falls back to other for a form the catalogs do not carry', () => {
    expect(pluralForm('ar', 2)).toBe('other')
  })
})

function translator(catalog: Record<string, string>) {
  return (key: string, params: Record<string, string | number> = {}) =>
    (catalog[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]))
}

describe('groupAgeLabel', () => {
  const tPl = translator(pl)
  const tEn = translator(en)

  it('shows one age with its Polish plural form when both ends are the same year (#1451)', () => {
    expect(groupAgeLabel(tPl, 'pl', 1, 1)).toBe('Wiek 1 rok')
    expect(groupAgeLabel(tPl, 'pl', 3, 3)).toBe('Wiek 3 lata')
    expect(groupAgeLabel(tPl, 'pl', 9, 9)).toBe('Wiek 9 lat')
    expect(groupAgeLabel(tEn, 'en', 9, 9)).toBe('Age 9')
    expect(groupAgeLabel(tEn, 'en', 1, 1)).toBe('Age 1')
  })

  it('keeps a range, a lower bound and an upper bound as they were', () => {
    expect(groupAgeLabel(tPl, 'pl', 7, 9)).toBe('Wiek 7–9')
    expect(groupAgeLabel(tEn, 'en', 7, 9)).toBe('Age 7–9')
    expect(groupAgeLabel(tPl, 'pl', 7, null)).toBe('Wiek 7+')
    expect(groupAgeLabel(tEn, 'en', null, 9)).toBe('Age up to 9')
  })

  it('is null without an age rule', () => {
    expect(groupAgeLabel(tEn, 'en', null, null)).toBeNull()
  })
})

describe('phoneHref', () => {
  it('keeps the digits and the plus sign', () => {
    expect(phoneHref('+48 600-100 200')).toBe('tel:+48600100200')
  })
})

describe('signUpTarget (#1447)', () => {
  const form = { sectionSlug: 'judo', path: '/p/club/sections/judo/apply' }

  it('leads to the one open form', () => {
    expect(signUpTarget({ sections: [form] })).toEqual({ kind: 'form', href: '/p/club/sections/judo/apply' })
  })

  it('leads to the section list when several sections take sign-ups', () => {
    expect(signUpTarget({ sections: [form, { sectionSlug: 'swim', path: '/p/club/sections/swim/apply' }] })).toEqual({
      kind: 'sections',
      href: '#sections',
    })
  })

  it('shows no action without an open form or with a malformed block', () => {
    expect(signUpTarget(undefined)).toBeNull()
    expect(signUpTarget('signUp')).toBeNull()
    expect(signUpTarget({})).toBeNull()
    expect(signUpTarget({ sections: [] })).toBeNull()
    expect(signUpTarget({ sections: [null] })).toBeNull()
    expect(signUpTarget({ sections: [{ sectionSlug: 'judo', path: 'https://elsewhere.example/apply' }] })).toBeNull()
    expect(signUpTarget({ sections: [{ sectionSlug: 'judo', path: '//elsewhere.example/apply' }] })).toBeNull()
  })
})

describe('public level filter (#1502)', () => {
  const cards = [
    { id: 'a', levelName: 'Początkujący' },
    { id: 'b', levelName: null },
    { id: 'c', levelName: 'Zaawansowany' },
    { id: 'd', levelName: 'Początkujący' },
    { id: 'e' },
  ]

  it('offers the distinct levels in card order once two differ', () => {
    expect(publicLevels(cards)).toEqual(['Początkujący', 'Zaawansowany'])
    expect(publicLevels([cards[0], cards[1], cards[3]])).toEqual([])
    expect(publicLevels([])).toEqual([])
  })

  it('keeps the cards at the chosen level, every card without one', () => {
    expect(cardsAtLevel(cards, 'Początkujący').map((card) => card.id)).toEqual(['a', 'd'])
    expect(cardsAtLevel(cards, null).map((card) => card.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    // A level no card has any more (the page refreshed) shows every card.
    expect(cardsAtLevel(cards, 'Grupa sportowa')).toHaveLength(5)
  })
})
