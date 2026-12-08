import { describe, expect, it } from '@jest/globals'
import {
  expandTemplate,
  itemWindow,
  parseItems,
  serializeItems,
  templateNameKey,
  templatePeople,
  type TemplateItem,
} from '../templates'
import { circleReach, eligibleFor, eventPartFor, pageOf, type CircleFacts } from '../my-duties'

const at = (iso: string) => new Date(iso)
const session = { startAt: at('2026-12-12T10:00:00Z'), endAt: at('2026-12-12T12:00:00Z') }
const now = at('2026-12-10T08:00:00Z')

const item = (overrides: Partial<TemplateItem> = {}): TemplateItem => ({
  name: 'Bufet',
  capacity: 2,
  startOffsetMinutes: -60,
  durationMinutes: 240,
  audience: 'group',
  ...overrides,
})

describe('template items', () => {
  it('places an item relative to the session start', () => {
    expect(itemWindow(item(), session.startAt)).toEqual({
      startsAt: at('2026-12-12T09:00:00Z'),
      endsAt: at('2026-12-12T13:00:00Z'),
    })
  })

  it('expands every item in order', () => {
    const expansion = expandTemplate(
      [item(), item({ name: 'Stolik', startOffsetMinutes: 0, durationMinutes: 120 })],
      session,
      now,
    )
    expect(expansion.ok).toBe(true)
    if (!expansion.ok) return
    expect(expansion.slots.map((slot) => slot.item.name)).toEqual(['Bufet', 'Stolik'])
    expect(expansion.slots[1]?.window.startsAt).toEqual(session.startAt)
  })

  it('names the first item whose window breaks the rule', () => {
    expect(
      expandTemplate([item(), item({ name: 'Late', startOffsetMinutes: 700, durationMinutes: 720 })], session, now),
    ).toEqual({
      ok: false,
      reason: 'window_invalid',
      index: 1,
      name: 'Late',
    })
  })

  it('refuses an item that has already started', () => {
    expect(expandTemplate([item()], session, at('2026-12-12T09:30:00Z'))).toEqual({
      ok: false,
      reason: 'started',
      index: 0,
      name: 'Bufet',
    })
  })

  it('compares names ignoring case and spaces', () => {
    expect(templateNameKey('  Mecz   Domowy ')).toBe(templateNameKey('mecz domowy'))
  })

  it('sums the people', () => {
    expect(templatePeople([{ capacity: 2 }, { capacity: 3 }])).toBe(5)
  })

  it('round-trips the stored items, dropping blank notes', () => {
    const text = serializeItems([
      item({ name: ' Bufet ', notes: ' Klucz u trenera ' }),
      item({ notes: '  ' }),
      item({ notes: null }),
    ])
    expect(parseItems(text)).toEqual([{ ...item(), notes: 'Klucz u trenera' }, item(), item()])
  })

  it('reads unreadable or missing items as none', () => {
    expect(parseItems(null)).toEqual([])
    expect(parseItems('')).toEqual([])
    expect(parseItems('{oops')).toEqual([])
    expect(parseItems('{"a":1}')).toEqual([])
  })
})

const facts = (overrides: Partial<CircleFacts> = {}): CircleFacts => ({
  callerId: 'parent',
  wardIds: ['kid'],
  memberships: [
    { personId: 'kid', groupId: 'g1', role: 'participant', validFrom: '2026-01-01', validTo: null },
    { personId: 'parent', groupId: 'g3', role: 'participant', validFrom: '2026-01-01', validTo: '2026-12-15' },
    { personId: 'parent', groupId: 'g4', role: 'coach', validFrom: '2026-01-01', validTo: null },
    { personId: 'kid', groupId: 'gone', role: 'participant', validFrom: '2026-01-01', validTo: null },
  ],
  birthDates: new Map([
    ['kid', '2015-05-01'],
    ['parent', '1985-01-01'],
  ]),
  sectionOfGroup: new Map([
    ['g1', 's1'],
    ['g2', 's1'],
    ['g3', 's2'],
    ['g4', 's3'],
  ]),
  ...overrides,
})

describe('my duties', () => {
  it('reaches the participant groups of the caller and the wards with their sections', () => {
    const reach = circleReach(facts())
    expect(reach.groupIds.sort()).toEqual(['g1', 'g3'])
    expect(reach.sectionIds.sort()).toEqual(['s1', 's2'])
  })

  it('makes a guardian eligible for the minor ward’s group and section', () => {
    expect(eligibleFor(facts(), { audience: 'group', groupId: 'g1', sectionId: 's1', date: '2026-12-12' })).toBe(true)
    expect(eligibleFor(facts(), { audience: 'section', groupId: 'g2', sectionId: 's1', date: '2026-12-12' })).toBe(true)
    expect(eligibleFor(facts(), { audience: 'group', groupId: 'g2', sectionId: 's1', date: '2026-12-12' })).toBe(false)
  })

  it('makes an adult participant eligible only while the membership lasts', () => {
    expect(eligibleFor(facts(), { audience: 'group', groupId: 'g3', sectionId: 's2', date: '2026-12-12' })).toBe(true)
    expect(eligibleFor(facts(), { audience: 'group', groupId: 'g3', sectionId: 's2', date: '2026-12-20' })).toBe(false)
  })

  it('ignores staff memberships and a ward who is an adult on the date', () => {
    expect(eligibleFor(facts(), { audience: 'group', groupId: 'g4', sectionId: 's3', date: '2026-12-12' })).toBe(false)
    const grown = facts({ birthDates: new Map([['kid', '2008-01-01']]) })
    expect(eligibleFor(grown, { audience: 'group', groupId: 'g1', sectionId: 's1', date: '2026-12-12' })).toBe(false)
  })

  it('never treats an unknown birth date as an adult (REQ-VD03, #1237)', () => {
    const slot = { audience: 'group', groupId: 'g3', sectionId: 's2', date: '2026-12-12' } as const
    // A participating caller without a birth date is not eligible as an adult participant…
    expect(eligibleFor(facts({ birthDates: new Map(), wardIds: [] }), slot)).toBe(false)
    // …and a ward without one still makes the guardian eligible, as for a minor.
    const ward = facts({ birthDates: new Map([['parent', '1985-01-01']]) })
    expect(eligibleFor(ward, { audience: 'group', groupId: 'g1', sectionId: 's1', date: '2026-12-12' })).toBe(true)
  })

  it('leaves out a participant who is neither the caller nor a ward', () => {
    const stranger = facts({ wardIds: [] })
    expect(eligibleFor(stranger, { audience: 'group', groupId: 'g1', sectionId: 's1', date: '2026-12-12' })).toBe(false)
  })

  it('takes an event slot through the first planned part of the caller’s or a ward’s group (#1164)', () => {
    const part = (id: string, groupId: string, status = 'planned', occurrenceDate = '2026-12-12') => ({
      id,
      groupId,
      sectionId: 's1',
      status,
      occurrenceDate,
    })
    expect(eventPartFor(facts(), [part('p2', 'g2'), part('p1', 'g1'), part('p3', 'g3')])?.id).toBe('p1')
    expect(eventPartFor(facts(), [part('p1', 'g1', 'cancelled'), part('p3', 'g3')])?.id).toBe('p3')
    expect(eventPartFor(facts(), [part('p2', 'g2'), part('p3', 'g3', 'planned', '2026-12-20')])).toBeNull()
    expect(eventPartFor(facts(), [])).toBeNull()
  })

  it('pages a list', () => {
    expect(pageOf([1, 2, 3, 4, 5], 2, 2)).toEqual({ items: [3, 4], total: 5, page: 2, pageSize: 2, totalPages: 3 })
    expect(pageOf([], 1, 20)).toEqual({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 1 })
  })
})
