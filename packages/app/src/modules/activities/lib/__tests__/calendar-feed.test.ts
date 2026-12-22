import { describe, expect, it } from '@jest/globals'
import {
  CALENDAR_FEED_TTL_MS,
  calendarFeedAddresses,
  calendarFeedPath,
  calendarFeedWindow,
  calendarFeedsEnabled,
  defaultPerspectives,
  escapeIcsText,
  expiryReminderDue,
  feedEventLocation,
  feedEventStatus,
  feedEventTitle,
  foldIcsLine,
  icsDate,
  icsDateTime,
  normalizedPerspectives,
  renderCalendarFeed,
  usablePerspectives,
  type FeedEvent,
} from '../calendar-feed'

const ID = '11111111-1111-4111-8111-111111111111'
const DAY = 24 * 60 * 60 * 1000

describe('calendar feed window and perspectives (Q-CF05, *Domain Vocabulary*)', () => {
  it('covers 14 days back to 62 days ahead, today included', () => {
    expect(calendarFeedWindow('2026-12-20')).toEqual({ from: '2026-12-06', to: '2027-02-20' })
  })

  it('stores unique perspectives in a fixed order and refuses empty or unknown ones', () => {
    expect(normalizedPerspectives(['wards', 'self', 'wards'])).toEqual(['self', 'wards'])
    expect(normalizedPerspectives([])).toBeNull()
    expect(normalizedPerspectives(['nobody'])).toBeNull()
    expect(normalizedPerspectives(['coach', 'nobody'])).toBeNull()
  })

  it('accepts the coach perspective since phase 2 (#1852), unless a narrower list is given', () => {
    expect(normalizedPerspectives(['coach'])).toEqual(['coach'])
    expect(normalizedPerspectives(['coach', 'wards', 'self'])).toEqual(['self', 'wards', 'coach'])
    expect(normalizedPerspectives(['coach', 'self'], ['self', 'wards'])).toBeNull()
  })

  it('keeps the coach perspective in the form only while the member may use it', () => {
    expect(usablePerspectives(['self', 'coach'], { coach: true })).toEqual(['self', 'coach'])
    expect(usablePerspectives(['self', 'coach'], { coach: false })).toEqual(['self'])
    expect(usablePerspectives(['coach'], { coach: false })).toEqual([])
  })

  it('defaults to the perspectives the user holds, else to their own sessions', () => {
    expect(defaultPerspectives({ self: false, wards: true })).toEqual(['wards'])
    expect(defaultPerspectives({ self: true, wards: true })).toEqual(['self', 'wards'])
    expect(defaultPerspectives({ self: true, wards: false })).toEqual(['self'])
    expect(defaultPerspectives({ self: false, wards: false })).toEqual(['self'])
  })

  it('never ticks the coach perspective by default, even for a coach', () => {
    expect(defaultPerspectives({ self: true, wards: false, coach: true } as { self: boolean; wards: boolean })).toEqual(
      ['self'],
    )
  })

  it('lives 365 days', () => {
    expect(CALENDAR_FEED_TTL_MS).toBe(365 * DAY)
  })
})

describe('the instance switch (DD-CF08)', () => {
  it('is on only for `on`, in any case', () => {
    expect(calendarFeedsEnabled({ VEREINO_CALENDAR_FEEDS: ' ON ' })).toBe(true)
    expect(calendarFeedsEnabled({ VEREINO_CALENDAR_FEEDS: '1' })).toBe(false)
    expect(calendarFeedsEnabled({})).toBe(false)
  })
})

describe('calendar feed addresses (*UI*)', () => {
  it('builds the address, its webcal form and the Google link on the club base URL', () => {
    expect(calendarFeedPath('ab/c')).toBe('/api/activities/calendar-feeds/ab%2Fc')
    const forms = calendarFeedAddresses('https://victoria.example.org/', 'f00')
    expect(forms.address).toBe('https://victoria.example.org/api/activities/calendar-feeds/f00')
    expect(forms.webcalAddress).toBe('webcal://victoria.example.org/api/activities/calendar-feeds/f00')
    expect(forms.googleAddress).toBe(
      'https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Fvictoria.example.org%2Fapi%2Factivities%2Fcalendar-feeds%2Ff00',
    )
    expect(calendarFeedAddresses('http://localhost:3000', 'x').webcalAddress).toBe(
      'webcal://localhost:3000/api/activities/calendar-feeds/x',
    )
  })
})

describe('expiry reminder (DD-CF04)', () => {
  const expires = new Date('2027-12-20T12:00:00Z')
  it('is due only in the last 14 days of a live address', () => {
    expect(expiryReminderDue(expires, new Date(expires.getTime() - 15 * DAY))).toBe(false)
    expect(expiryReminderDue(expires, new Date(expires.getTime() - 14 * DAY))).toBe(true)
    expect(expiryReminderDue(expires, new Date(expires.getTime() - 1000))).toBe(true)
    expect(expiryReminderDue(expires, expires)).toBe(false)
  })
})

describe('event rules (DD-CF06, *Domain Vocabulary*)', () => {
  it('maps the status', () => {
    expect(feedEventStatus('cancelled', true)).toBe('CANCELLED')
    expect(feedEventStatus('planned', true)).toBe('TENTATIVE')
    expect(feedEventStatus('planned', false)).toBe('CONFIRMED')
    expect(feedEventStatus('done', false)).toBe('CONFIRMED')
  })

  const base = {
    groupName: 'U10',
    activityName: null,
    typeLabel: 'Training',
    clubEventName: null,
    cancelled: false,
    firstNames: [] as string[],
  }

  it('titles a session by its group and its name or type, with chosen first names and the cancelled prefix', () => {
    expect(feedEventTitle(base, 'Cancelled: ')).toBe('U10 · Training')
    expect(feedEventTitle({ ...base, activityName: ' Morning run ' }, 'Cancelled: ')).toBe('U10 · Morning run')
    expect(feedEventTitle({ ...base, activityName: '  ' }, 'Cancelled: ')).toBe('U10 · Training')
    expect(feedEventTitle({ ...base, firstNames: ['Ola', ' ', 'Kuba'] }, 'Cancelled: ')).toBe(
      'U10 · Training (Kuba, Ola)',
    )
    expect(feedEventTitle({ ...base, cancelled: true }, 'Odwołane: ')).toBe('Odwołane: U10 · Training')
    expect(feedEventTitle({ ...base, groupName: null }, 'x')).toBe('Training')
    expect(feedEventTitle({ ...base, groupName: '  ' }, 'x')).toBe('Training')
    expect(feedEventTitle({ ...base, clubEventName: 'Winter Cup' }, 'x')).toBe('Winter Cup')
    expect(feedEventTitle({ ...base, clubEventName: ' ' }, 'x')).toBe('U10 · Training')
  })

  it('joins the place name and address, never anything else', () => {
    expect(feedEventLocation('Hall A', 'Main St 1')).toBe('Hall A, Main St 1')
    expect(feedEventLocation('Hall A', null)).toBe('Hall A')
    expect(feedEventLocation(null, ' ')).toBeNull()
  })
})

describe('iCalendar text (RFC 5545)', () => {
  it('escapes backslash, semicolon, comma and line breaks', () => {
    expect(escapeIcsText('a\\b;c,d\ne\r\nf\rg')).toBe('a\\\\b\\;c\\,d\\ne\\nf\\ng')
  })

  it('folds lines at 75 octets without splitting a character', () => {
    expect(foldIcsLine('short')).toBe('short')
    const long = 'x'.repeat(160)
    const folded = foldIcsLine(long).split('\r\n')
    expect(folded[0]).toHaveLength(75)
    expect(folded[1]).toBe(` ${'x'.repeat(74)}`)
    expect(folded[2]).toBe(` ${'x'.repeat(11)}`)
    const polish = foldIcsLine('ł'.repeat(50)).split('\r\n')
    expect(new TextEncoder().encode(polish[0]).length).toBe(74)
    for (const line of polish) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    expect(polish.map((line, index) => (index === 0 ? line : line.slice(1))).join('')).toBe('ł'.repeat(50))
  })

  it('writes UTC date-times and dates in the basic form', () => {
    expect(icsDateTime(new Date('2026-12-20T17:05:09.123Z'))).toBe('20261220T170509Z')
    expect(icsDate('2026-12-20')).toBe('20261220')
  })
})

describe('renderCalendarFeed', () => {
  const event: FeedEvent = {
    id: ID,
    start: new Date('2026-12-21T16:00:00Z'),
    end: new Date('2026-12-21T17:30:00Z'),
    updatedAt: new Date('2026-12-19T08:00:00Z'),
    summary: 'U10 · Training',
    description: 'https://victoria.example.org/club/occurrences/x\nDetails in Vereino',
    url: 'https://victoria.example.org/club/occurrences/x',
    status: 'CONFIRMED',
    location: null,
  }

  it('writes the calendar header, one event per session and CRLF line ends', () => {
    const body = renderCalendarFeed({ calendarName: 'KS Victoria · Vereino', events: [event], reminder: null })
    expect(body.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(body.split('\r\n').every((line) => !line.includes('\n'))).toBe(true)
    expect(body).toContain('PRODID:-//Vereino//Calendar feed//EN')
    expect(body).toContain('METHOD:PUBLISH')
    expect(body).toContain('X-WR-CALNAME:KS Victoria · Vereino')
    expect(body).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT2H')
    expect(body).toContain('X-PUBLISHED-TTL:PT2H')
    expect(body).toContain(`UID:${ID}@vereino`)
    expect(body).toContain('DTSTART:20261221T160000Z')
    expect(body).toContain('DTEND:20261221T173000Z')
    expect(body).toContain('DTSTAMP:20261219T080000Z')
    expect(body).toContain('LAST-MODIFIED:20261219T080000Z')
    expect(body).toContain('STATUS:CONFIRMED')
    expect(body.replace(/\r\n /g, '')).toContain(
      'DESCRIPTION:https://victoria.example.org/club/occurrences/x\\nDetails in Vereino',
    )
    expect(body).not.toContain('LOCATION')
    expect(body).not.toContain('SEQUENCE')
    expect(body).not.toContain('VTIMEZONE')
  })

  it('adds the place only when given, and the expiry reminder as an all-day event', () => {
    const body = renderCalendarFeed({
      calendarName: 'Club',
      events: [{ ...event, location: 'Hall; A, 1' }],
      reminder: {
        feedId: 'feed-1',
        date: '2027-12-20',
        summary: 'Your calendar link ends on 2027-12-20',
        description: 'Renew it in your profile',
        stamp: new Date('2027-12-10T00:00:00Z'),
      },
    })
    expect(body).toContain('LOCATION:Hall\\; A\\, 1')
    expect(body).toContain('UID:calendar-feed-expiry-feed-1@vereino')
    expect(body).toContain('DTSTART;VALUE=DATE:20271220')
    expect(body).toContain('DTEND;VALUE=DATE:20271221')
    expect(body).toContain('TRANSP:TRANSPARENT')
  })
})
