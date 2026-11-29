import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { liftsClubFor, offerSeats, readyToLift, sessionLifts, type LiftsBody } from '../_fixtures/lifts'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-LF16 (parent lifts spec *Abuse and failure modes*: "rate limit per user on writes"; #942): one account's lifts
// writes share a budget of 30 a minute across the write routes; the 31st answers 429 `lifts_rate_limited` with
// `Retry-After` and a localized message, while another guardian of the same club still writes. The limiter is switched
// on for these requests only (`x-om-test-rate-limit: on`); without it the same account writes as before.
test.describe.configure({ timeout: 420_000 })

const LIMITED = { 'x-om-test-rate-limit': 'on' }
const WRITES_PER_MINUTE = 30

type RateLimitedBody = LiftsBody & { retryAfterSeconds?: number }

test('TEST-LF16 lifts writes are rate-limited per user', async ({ request }) => {
  const club = await createClub(request, 'test-lf16-write-limit')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await readyToLift(request, lifts.g1.token, occurrence)
    await readyToLift(request, lifts.g2.token, occurrence)
    const version = (await sessionLifts(request, lifts.g1.token, occurrence)).body?.noticeVersion

    // G1 spends the budget on refused writes: each one still counts.
    for (let attempt = 0; attempt < WRITES_PER_MINUTE; attempt += 1) {
      const outdated = await call<LiftsBody>(request, 'POST', '/api/lifts/notice', lifts.g1.token, {
        data: { version: 'old-version' },
        headers: LIMITED,
      })
      expect(outdated.status, JSON.stringify(outdated.body)).toBe(409)
    }

    // The next write of G1, on another lifts write route, answers 429 in the caller's language.
    const limited = await call<RateLimitedBody>(request, 'POST', '/api/lifts/offers', lifts.g1.token, {
      data: { occurrenceId: occurrence, direction: 'to', seats: 2, pickupPlace: 'Parking', pickupTime: '15:15' },
      headers: { ...LIMITED, Cookie: 'locale=pl' },
    })
    expect(limited.status, JSON.stringify(limited.body)).toBe(429)
    expect(limited.body?.code).toBe('lifts_rate_limited')
    expect(limited.body?.error).toBe(uiTextIn('pl', 'lifts.errors.lifts_rate_limited'))
    expect(limited.body?.retryAfterSeconds).toBeGreaterThanOrEqual(1)
    expect(Number(limited.response.headers()['retry-after'])).toBeGreaterThanOrEqual(1)
    const english = await call<RateLimitedBody>(request, 'POST', '/api/lifts/notice', lifts.g1.token, {
      data: { version },
      headers: { ...LIMITED, Cookie: 'locale=en' },
    })
    expect(english.status, JSON.stringify(english.body)).toBe(429)
    expect(english.body?.error).toBe(uiTextIn('en', 'lifts.errors.lifts_rate_limited'))

    // The limit is per user: G2 in the same club still writes.
    const other = await call<LiftsBody>(request, 'POST', '/api/lifts/notice', lifts.g2.token, {
      data: { version },
      headers: LIMITED,
    })
    expect(other.status, JSON.stringify(other.body)).toBe(200)

    // Normal use is unaffected: reads are not counted, and G1's write passes where the limiter is not switched on.
    expect((await sessionLifts(request, lifts.g1.token, occurrence)).status).toBe(200)
    const offered = await offerSeats(request, lifts.g1.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    expect(offered.status, JSON.stringify(offered.body)).toBe(201)
  } finally {
    await club.cleanup()
  }
})
