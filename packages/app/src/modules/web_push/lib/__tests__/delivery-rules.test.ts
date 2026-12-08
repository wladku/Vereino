import { describe, expect, it } from '@jest/globals'
import {
  MAX_ATTEMPTS,
  MAX_DEVICES_PER_USER,
  classifyResponse,
  daysBefore,
  deviceLabel,
  devicesOverLimit,
  expiryOf,
  isDeadSubscription,
  nextAttemptAt,
  skipReason,
  topicFor,
  ttlSeconds,
} from '../delivery-rules'

const now = new Date('2026-12-03T15:00:00Z')
const DAY = 86_400_000

describe('push outbox rules (REQ-WP06, REQ-WP10)', () => {
  it('classifies push-service answers', () => {
    expect(classifyResponse(201)).toBe('sent')
    expect(classifyResponse(404)).toBe('gone')
    expect(classifyResponse(410)).toBe('gone')
    expect(classifyResponse(429)).toBe('retry')
    expect(classifyResponse(503)).toBe('retry')
    expect(classifyResponse(null)).toBe('retry')
    expect(classifyResponse(413)).toBe('failed')
    expect(classifyResponse(302)).toBe('failed')
  })

  it('backs off 1, 5, 15, 60 minutes within the TTL and at most 5 attempts', () => {
    const far = new Date(now.getTime() + DAY)
    expect(nextAttemptAt(0, now, far)?.getTime()).toBe(now.getTime() + 60_000)
    expect(nextAttemptAt(1, now, far)?.getTime()).toBe(now.getTime() + 60_000)
    expect(nextAttemptAt(2, now, far)?.getTime()).toBe(now.getTime() + 5 * 60_000)
    expect(nextAttemptAt(4, now, far)?.getTime()).toBe(now.getTime() + 60 * 60_000)
    expect(nextAttemptAt(MAX_ATTEMPTS, now, far)).toBeNull()
    expect(nextAttemptAt(1, now, new Date(now.getTime() + 30_000))).toBeNull()
    expect(ttlSeconds(true)).toBe(3600)
    expect(ttlSeconds(false)).toBe(43200)
  })

  it('drops a waited row once read, and any row once stale', () => {
    const fresh = { notificationCreatedAt: now, urgent: false, waited: true }
    expect(skipReason(fresh, { read: true }, now)).toBe('skipped_read')
    expect(skipReason(fresh, null, now)).toBe('skipped_read')
    expect(skipReason(fresh, { read: false }, now)).toBeNull()
    expect(skipReason({ ...fresh, waited: false }, { read: true }, now)).toBeNull()
    expect(skipReason({ ...fresh, waited: false }, { read: false }, new Date(now.getTime() + 13 * 3_600_000))).toBe(
      'skipped_stale',
    )
    expect(expiryOf(now, true).getTime()).toBe(now.getTime() + 3_600_000)
  })

  it('finds dead subscriptions', () => {
    const base = { failureCount: 0, firstFailureAt: null, confirmedAt: now }
    expect(isDeadSubscription(base, now)).toBe(false)
    expect(isDeadSubscription({ ...base, confirmedAt: new Date(now.getTime() - 61 * DAY) }, now)).toBe(true)
    const failing = { failureCount: 5, firstFailureAt: new Date(now.getTime() - 3 * DAY), confirmedAt: now }
    expect(isDeadSubscription(failing, now)).toBe(true)
    expect(isDeadSubscription({ ...failing, failureCount: 4 }, now)).toBe(false)
    expect(isDeadSubscription({ ...failing, firstFailureAt: new Date(now.getTime() - DAY) }, now)).toBe(false)
    expect(isDeadSubscription({ ...failing, firstFailureAt: null }, now)).toBe(false)
    expect(daysBefore(now, 30).getTime()).toBe(now.getTime() - 30 * DAY)
  })

  it('keeps at most 10 devices per user, the new one and the latest confirmed (#1236)', () => {
    expect(MAX_DEVICES_PER_USER).toBe(10)
    const device = (id: string, confirmedDaysAgo: number, createdDaysAgo = 100) => ({
      id,
      confirmedAt: new Date(now.getTime() - confirmedDaysAgo * DAY),
      createdAt: new Date(now.getTime() - createdDaysAgo * DAY),
    })
    const devices = Array.from({ length: 11 }, (_, i) => device(`d${String(i)}`, i))
    // The new device (d10, confirmed longest ago here only to show it is always kept) and the 9 latest stay.
    expect(devicesOverLimit(devices, 'd10')).toEqual(['d9'])
    expect(devicesOverLimit(devices, 'd0')).toEqual(['d10'])
    expect(devicesOverLimit(devices.slice(0, 10), 'd0')).toEqual([])
    // Same confirmation time: the older creation goes first.
    const tied = [device('new', 0), device('a', 5, 10), device('b', 5, 20)]
    expect(devicesOverLimit(tied, 'new', 2)).toEqual(['b'])
    expect(devicesOverLimit(tied, 'new', 1)).toEqual(['a', 'b'])
    expect(devicesOverLimit(tied, 'new', 0)).toEqual(['a', 'b'])
  })

  it('makes a short URL-safe topic', () => {
    const topic = topicFor('session_changes', '0f8c9a3e-0000-4000-8000-000000000001')
    expect(topic).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(topicFor('session_changes', 'a')).not.toBe(topicFor('session_changes', 'b'))
  })

  it('labels devices without storing the user agent', () => {
    const android = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
    expect(deviceLabel(android)).toBe('Android · Chrome')
    expect(
      deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4) AppleWebKit Version/17.4 Mobile/15E148 Safari/604.1'),
    ).toBe('iPhone · Safari')
    expect(deviceLabel('Mozilla/5.0 (iPad; CPU OS 17_4) CriOS/120 Safari/604.1')).toBe('iPad · Chrome')
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537.36 Edg/131')).toBe('Windows · Edge')
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0; rv:133.0) Firefox/133.0')).toBe('macOS · Firefox')
    expect(deviceLabel('Mozilla/5.0 (X11; Linux x86_64) SamsungBrowser/25 Chrome/121')).toBe('Linux · Samsung Internet')
    expect(deviceLabel('curl/8')).toBeNull()
    expect(deviceLabel(null)).toBeNull()
  })
})
