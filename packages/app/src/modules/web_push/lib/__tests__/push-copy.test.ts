import { describe, expect, it } from '@jest/globals'
import { PUSH_ALLOW_LIST, entryForTitleKey } from '../categories'
import {
  CLUB_TITLE,
  COLLAPSED_COPY,
  GENERIC_COPY,
  TEST_COPY,
  cleanText,
  clubForTitle,
  collapsedCopy,
  pushTopicKey,
  genericCopy,
  pushUrl,
  renderPushCopy,
  serializePayload,
  shortDate,
  templateParams,
  testCopy,
  type Translate,
} from '../push-copy'

const t: Translate = (_key, fallback, params) =>
  fallback.replace(/\{(\w+)\}/g, (_match, name: string) => params?.[name] ?? `{${name}}`)
const cancelled = PUSH_ALLOW_LIST['activities.occurrence_cancelled']
const moved = PUSH_ALLOW_LIST['activities.occurrence_moved']

describe('lock-screen copy (REQ-WP07, DD-WP04)', () => {
  it('renders the template from the allowed parameters only', () => {
    const copy = renderPushCopy(
      t,
      cancelled,
      { activity: 'Żaki 2018', date: '2026-12-03', time: '17:00', name: 'Jan Kowalski', reason: 'Anna is ill' },
      'en',
    )
    expect(copy.title).toBe('Session cancelled')
    expect(copy.body).toBe('Żaki 2018 · Thu, Dec 3 17:00')
    expect(JSON.stringify(copy)).not.toMatch(/Kowalski|ill/)
  })

  it('falls back to the generic text when a parameter is missing or the template is unknown', () => {
    expect(renderPushCopy(t, moved, { activity: 'Żaki' }, 'en')).toEqual(GENERIC_COPY)
    expect(renderPushCopy(t, moved, null, 'en')).toEqual(GENERIC_COPY)
    expect(renderPushCopy(t, { ...moved, template: 'none' }, { activity: 'x', to: 'y' }, 'en')).toEqual(GENERIC_COPY)
    expect(renderPushCopy(t, moved, { activity: 'Żaki', to: 'Sat 17:00' }, 'en').body).toBe('Żaki · now Sat 17:00')
  })

  it('gives a restored session its own text without the staff-typed venue (#1136)', () => {
    const restored = entryForTitleKey(moved, 'activities.notifications.occurrenceMoved.restoredTitle')
    const copy = renderPushCopy(t, restored, { activity: 'Żaki', date: '2026-12-03', to: 'Hala przy ul. Leśnej' }, 'en')
    expect(copy).toEqual({ title: 'Session takes place after all', body: 'Żaki · Thu, Dec 3' })
  })

  it('reads parameters as clean single lines', () => {
    expect(templateParams(moved, { activity: '  a\n\tb ', to: 'x' }, 'en')).toEqual({ activity: 'a b', to: 'x' })
    expect(templateParams(moved, { activity: ' ', to: 'x' }, 'en')).toBeNull()
    expect(cleanText('x'.repeat(10), 5)).toBe('xxxx…')
    expect(shortDate('tomorrow', 'en')).toBe('tomorrow')
    expect(shortDate('2026-13-45', 'en')).toBe('2026-13-45')
  })

  it('has generic and test texts', () => {
    expect(genericCopy(t)).toEqual(GENERIC_COPY)
    expect(testCopy(t)).toEqual(TEST_COPY)
  })

  it('opens only a path of this origin', () => {
    expect(pushUrl({ linkHref: '/club/messages' })).toBe('/club/messages')
    expect(pushUrl({ linkHref: '//evil.test/x' })).toBe('/club')
    expect(pushUrl({ linkHref: '/\\evil' })).toBe('/club')
    const id = '0f8c9a3e-0000-4000-8000-000000000001'
    expect(pushUrl({ sourceEntityType: 'activities:occurrence', sourceEntityId: id })).toBe(`/club/occurrences/${id}`)
    expect(pushUrl({ sourceEntityType: 'activities:occurrence', sourceEntityId: 'x' })).toBe('/club')
    expect(pushUrl({ sourceEntityType: 'activities:occurrence' })).toBe('/club')
  })

  it('serializes within 1 kB', () => {
    const base = {
      v: 1 as const,
      id: 'd',
      category: 'test' as const,
      title: 't',
      body: 'b',
      url: '/',
      tag: 'x',
      urgent: false,
    }
    expect(serializePayload(base)).toContain('"v":1')
    expect(serializePayload({ ...base, body: 'x'.repeat(2000) })).toBeNull()
  })
})

describe('phase 2 copy and topics (#1124)', () => {
  it('renders the fixed texts of messages, attendance requests and lifts, whatever the variables', () => {
    const variables = { ward: 'Jan Kowalski', name: 'Anna Nowak', activity: 'Żaki', body: 'See you at 5' }
    const message = renderPushCopy(t, PUSH_ALLOW_LIST['communication.reply'], variables, 'en')
    const attendance = renderPushCopy(t, PUSH_ALLOW_LIST['activities.guardian_confirmation_needed'], variables, 'en')
    const lift = renderPushCopy(t, PUSH_ALLOW_LIST['lifts.agreed'], null, 'en')
    expect(message).toEqual({ title: 'New message', body: 'You have a new message in Vereino' })
    expect(attendance).toEqual({ title: 'Please answer', body: 'Confirm attendance at a session in Vereino' })
    expect(lift).toEqual({ title: 'Lifts', body: 'There is news about a lift in Vereino' })
    expect(JSON.stringify([message, attendance, lift])).not.toMatch(/Kowalski|Nowak|Żaki|See you/)
  })

  it('renders the collapsed notice', () => {
    expect(collapsedCopy(t)).toEqual(COLLAPSED_COPY)
  })

  it('groups a session push by its session and any other by its source', () => {
    const occurrence = '11111111-2222-4333-8444-555555555555'
    expect(
      pushTopicKey('session', {
        sourceEntityType: 'activities:occurrence',
        sourceEntityId: occurrence,
        linkHref: '/x',
      }),
    ).toBe(occurrence)
    expect(
      pushTopicKey('session', {
        sourceEntityType: 'lifts:agreed',
        sourceEntityId: 'r1',
        linkHref: `/club/occurrences/${occurrence.toUpperCase()}#lifts-title`,
      }),
    ).toBe(occurrence)
    expect(pushTopicKey('session', { sourceEntityId: 'a1', linkHref: `/club/occurrences/${occurrence}` })).toBe(
      occurrence,
    )
    expect(pushTopicKey('session', { sourceEntityId: 'a1', linkHref: `/club/occurrences/${occurrence}x` })).toBe('a1')
    expect(pushTopicKey('session', { sourceEntityType: 'activities:occurrence', linkHref: '/club' })).toBeNull()
    expect(pushTopicKey('session', {})).toBeNull()
    expect(pushTopicKey('source', { sourceEntityId: 'm1', linkHref: `/club/occurrences/${occurrence}` })).toBe('m1')
    expect(pushTopicKey('source', { sourceEntityId: '' })).toBeNull()
  })
})

describe('absence notice copy (#1421)', () => {
  it('names the first name and the session time, never the surname, the category or the note', () => {
    const variables = {
      firstName: 'Jan',
      lastName: 'Kowalski',
      date: '2026-12-15',
      time: '17:00',
      category: 'injury',
      note: 'Skręcona kostka',
    }
    const copy = renderPushCopy(t, PUSH_ALLOW_LIST['activities.absence_notice_reported'], variables, 'en')
    expect(copy).toEqual({ title: 'Absence', body: 'Jan · Tue, Dec 15 17:00' })
    expect(JSON.stringify(copy)).not.toMatch(/Kowalski|injury|kostka/)
    const reminder = renderPushCopy(t, PUSH_ALLOW_LIST['activities.absence_notice_return_check'], variables, 'en')
    expect(reminder).toEqual({ title: 'Reminder', body: 'You have a reminder — open Vereino' })
  })
})

describe('cover and substitution copy (REQ-CS09, Q-CS06; #1636)', () => {
  it('names the activity, day and time, never the note or a person', () => {
    const variables = {
      activity: 'Żaki 2018',
      date: '2026-12-17',
      time: '17:00',
      coach: 'Marek Kowalski',
      substitute: 'Bartek Zastępca',
      note: 'Wesele kuzyna',
    }
    const titles: Record<string, string> = {
      'activities.cover_offered': 'Cover needed',
      'activities.cover_accepted': 'A colleague takes over a session',
      'activities.cover_confirmed': 'Your session is covered',
      'activities.cover_withdrawn': 'Cover no longer needed',
      'activities.substitution_assigned': 'You lead a session',
    }
    for (const [type, title] of Object.entries(titles)) {
      const copy = renderPushCopy(t, PUSH_ALLOW_LIST[type], variables, 'en')
      expect(copy).toEqual({ title, body: 'Żaki 2018 · Thu, Dec 17 17:00' })
    }
  })

  it('has a template for every entry with parameters, so none falls back to the generic text', () => {
    const full = { activity: 'A', date: '2026-12-17', time: '17:00', to: 'B', firstName: 'C' }
    for (const listed of Object.values(PUSH_ALLOW_LIST)) {
      const entries = [listed, ...Object.keys(listed.variants ?? {}).map((key) => entryForTitleKey(listed, key))]
      for (const entry of entries) {
        if (entry.params.length === 0) continue
        expect([entry.template, renderPushCopy(t, entry, full, 'en').title]).not.toEqual([
          entry.template,
          GENERIC_COPY.title,
        ])
      }
    }
  })
})

describe('phase 3 reminder copy (#1125)', () => {
  it('renders the fixed reminder texts; the medical one names neither the person nor the exam', () => {
    const variables = { name: 'Jan Kowalski', date: '2026-12-31', exam: 'orzeczenie sportowe', week: '2026-12-07' }
    const medical = renderPushCopy(t, PUSH_ALLOW_LIST['people.medical_expiring'], variables, 'en')
    const expired = renderPushCopy(t, PUSH_ALLOW_LIST['people.medical_expired'], variables, 'en')
    const szsp = renderPushCopy(t, PUSH_ALLOW_LIST['activities.szsp_planning_due'], variables, 'en')
    const pilot = renderPushCopy(t, PUSH_ALLOW_LIST['pilot_register.pilot_ending'], null, 'en')
    expect(medical).toEqual({ title: 'Reminder', body: 'You have a reminder about documents — open Vereino' })
    expect(expired).toEqual(medical)
    expect(szsp).toEqual({ title: 'Reminder', body: 'You have a reminder — open Vereino' })
    expect(pilot).toEqual(szsp)
    expect(JSON.stringify([medical, expired, szsp, pilot])).not.toMatch(/Kowalski|orzeczenie|2026|medical|exam/i)
  })
})

describe('club name for linked people (D-054 §3, DD-GA12; #1219)', () => {
  const marker = { suffix: 'WithClub', variable: 'club' }

  it('reads the club only from the club variant of a title key, cleaned like a parameter', () => {
    const key = 'communication.notifications.reply.titleWithClub'
    expect(clubForTitle(key, { club: '  KS\n Orzeł ' }, marker)).toBe('KS Orzeł')
    expect(clubForTitle(key, { club: 'x'.repeat(40) }, marker)).toBe(`${'x'.repeat(23)}…`)
    expect(clubForTitle('communication.notifications.reply.title', { club: 'KS Orzeł' }, marker)).toBeNull()
    expect(clubForTitle(null, { club: 'KS Orzeł' }, marker)).toBeNull()
    expect(clubForTitle(undefined, { club: 'KS Orzeł' }, marker)).toBeNull()
    expect(clubForTitle(key, null, marker)).toBeNull()
    expect(clubForTitle(key, { club: 7 }, marker)).toBeNull()
    expect(clubForTitle(key, { club: ' \t ' }, marker)).toBeNull()
  })

  it('puts the club in front of the title within 60 characters and leaves everyone else unchanged', () => {
    const variables = { activity: 'Żaki 2018', date: '2026-12-03', time: '17:00' }
    const plain = renderPushCopy(t, cancelled, variables, 'en')
    expect(renderPushCopy(t, cancelled, variables, 'en', null)).toEqual(plain)
    const linked = renderPushCopy(t, cancelled, variables, 'en', 'KS Orzeł')
    expect(linked).toEqual({ title: 'KS Orzeł: Session cancelled', body: plain.body })
    expect(CLUB_TITLE).toBe('{club}: {title}')
    expect(renderPushCopy(t, PUSH_ALLOW_LIST['communication.reply'], null, 'en', 'KS Orzeł').title).toBe(
      'KS Orzeł: New message',
    )
    expect(renderPushCopy(t, moved, null, 'en', 'KS Orzeł')).toEqual({ ...GENERIC_COPY, title: 'KS Orzeł: Vereino' })
    const wordy: Translate = (key, fallback, params) =>
      t(key, key.endsWith('occurrenceCancelled.title') ? 'y'.repeat(60) : fallback, params)
    const title = renderPushCopy(wordy, cancelled, variables, 'en', 'KS Orzeł').title
    expect(title).toBe(`KS Orzeł: ${'y'.repeat(49)}…`)
    expect(title.length).toBe(60)
    expect(renderPushCopy(wordy, cancelled, variables, 'en').title).toBe('y'.repeat(60))
  })
})
