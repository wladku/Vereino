// Staff second factor rules (#736; spec DD-2F03…DD-2F05): codes, their hash, the marker, the attempt and resend
// rules with an injected clock, the provisional claims and the e-mail hint.
import { describe, expect, it } from '@jest/globals'
import {
  CHALLENGE_CLAIM,
  CHALLENGE_HOURLY_LIMIT,
  CHALLENGE_TTL_MS,
  FAILED_CODE_LIMIT,
  FAILED_CODE_WINDOW_MS,
  MAX_ATTEMPTS,
  MAX_RESENDS,
  RESEND_SPACING_MS,
  SECOND_FACTOR_COMPLETION_ROUTES,
  afterFailedCode,
  afterWrongCode,
  challengeKey,
  challengeLimit,
  challengeLockKey,
  codeEmailCopy,
  codeMatches,
  displayCode,
  emailHint,
  failedCodesKey,
  failedCodesLockKey,
  failureCap,
  failureCapApplies,
  hashCode,
  markerMatches,
  newChallengeId,
  newCode,
  nextResendAt,
  normalizeCode,
  parseChallengeMarker,
  provisionalTokenClaims,
  readIssuedClaims,
  readProvisionalClaims,
  recentFailures,
  resendDecision,
  providerCountsAsSecondFactor,
  secondFactorLoginPath,
  secondFactorPagePath,
  SECOND_FACTOR_USE_GOOGLE_PATH,
  type ChallengeMarker,
} from '../second-factor'

const NOW = 1_800_000_000_000
const ID = 'challenge-id'

function marker(overrides: Partial<ChallengeMarker> = {}): ChallengeMarker {
  return {
    userId: 'u1',
    sessionId: 's1',
    tenantId: 't1',
    organizationId: 'o1',
    codeHash: hashCode(ID, '123456'),
    attempts: 0,
    resends: 0,
    lastSentAt: NOW,
    expiresAt: NOW + CHALLENGE_TTL_MS,
    remember: false,
    redirect: '/backend',
    ...overrides,
  }
}

const CLAIMS = { sub: 'u1', sid: 's1', tenantId: 't1', orgId: 'o1', challengeId: ID }

describe('codes', () => {
  it('draws six-digit codes and 32-byte challenge ids', () => {
    for (let i = 0; i < 50; i += 1) expect(newCode()).toMatch(/^\d{6}$/)
    expect(Buffer.from(newChallengeId(), 'base64url')).toHaveLength(32)
    expect(newChallengeId()).not.toBe(newChallengeId())
  })

  it('hashes with the challenge id and compares in constant time', () => {
    const hash = hashCode(ID, '123456')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hashCode('other', '123456')).not.toBe(hash)
    expect(codeMatches(ID, '123456', hash)).toBe(true)
    expect(codeMatches(ID, '654321', hash)).toBe(false)
    expect(codeMatches('other', '123456', hash)).toBe(false)
    expect(codeMatches(ID, '123456', 'abcd')).toBe(false)
  })

  it('normalizes a typed code', () => {
    expect(normalizeCode(' 482 913 ')).toBe('482913')
    expect(normalizeCode('48291')).toBeNull()
    expect(normalizeCode('48291a')).toBeNull()
    expect(normalizeCode(482913)).toBeNull()
    expect(displayCode('482913')).toBe('482 913')
  })
})

describe('codeEmailCopy (#1195)', () => {
  const translate = (key: string, fallback: string, params: Record<string, string | number> = {}) =>
    `${key}|${Object.entries(params)
      .map(([name, value]) => `${name}=${String(value)}`)
      .join(',')}|${fallback}`

  it('names the club in the subject and the intro', () => {
    const copy = codeEmailCopy(translate, '482913', ' KS Victoria ')
    expect(copy.subject).toBe(
      'foundation.secondFactor.email.clubSubject|club=KS Victoria,code=482 913|Your sign-in code for {club}: {code}',
    )
    expect(copy.lines[0]).toBe(
      'foundation.secondFactor.email.clubIntro|club=KS Victoria|Use this code to finish signing in to the club {club}:',
    )
    expect(copy.lines[1]).toBe('482 913')
  })

  it('keeps the Vereino wording without a club name', () => {
    for (const club of [null, '', '   ']) {
      const copy = codeEmailCopy(translate, '482913', club)
      expect(copy.subject).toBe('foundation.secondFactor.email.subject|code=482 913|Your Vereino sign-in code: {code}')
      expect(copy.lines[0]).toBe('foundation.secondFactor.email.intro||Use this code to finish signing in to Vereino:')
    }
  })

  it('keeps the code, expiry and "not you" lines either way', () => {
    const withClub = codeEmailCopy(translate, '482913', 'KS Victoria').lines.slice(1)
    const without = codeEmailCopy(translate, '482913', null).lines.slice(1)
    expect(withClub).toEqual(without)
    expect(without).toEqual([
      '482 913',
      'foundation.secondFactor.email.expiry||The code is valid for 10 minutes and can be used once.',
      'foundation.secondFactor.email.ignore||If you did not try to sign in, change your password and tell your club administrator.',
    ])
  })
})

describe('keys and limits', () => {
  it('never holds the challenge id or the user id in clear', () => {
    expect(challengeKey(ID)).toMatch(/^foundation:second-factor:[0-9a-f]{64}$/)
    expect(challengeKey(ID)).not.toContain(ID)
    expect(challengeLockKey(ID)).toMatch(/^foundation\.second_factor:[0-9a-f]{64}$/)
    const limit = challengeLimit('u1')
    expect(limit.config).toEqual({ ...CHALLENGE_HOURLY_LIMIT })
    expect(limit.config).toEqual({ points: 5, duration: 3600, keyPrefix: 'vereino_second_factor_challenge' })
    expect(limit.key).not.toContain('u1')
  })

  it('registers the two completion routes for POST', () => {
    expect(SECOND_FACTOR_COMPLETION_ROUTES.map((route) => route.path)).toEqual([
      '/api/foundation/second-factor/verify',
      '/api/foundation/second-factor/resend',
    ])
  })
})

describe('the wrong-code cap per account (DD-2F05, #1055)', () => {
  const NOW = 1_800_000_000_000
  const HOUR = 60 * 60 * 1000
  const times = (count: number, step = HOUR) => Array.from({ length: count }, (_, i) => NOW - (count - i) * step)

  it('is ten wrong codes in a rolling 24 hours', () => {
    expect(FAILED_CODE_LIMIT).toBe(10)
    expect(FAILED_CODE_WINDOW_MS).toBe(24 * HOUR)
  })

  it('keys the list and its lock by a hash of the user id', () => {
    expect(failedCodesKey('u1')).toMatch(/^foundation:second-factor:failures:[0-9a-f]{64}$/)
    expect(failedCodesKey('u1')).not.toContain('u1')
    expect(failedCodesKey('u1')).not.toBe(failedCodesKey('u2'))
    expect(failedCodesLockKey('u1')).toMatch(/^foundation\.second_factor_failures:[0-9a-f]{64}$/)
  })

  it('reads the times inside the window, oldest first, from JSON or an array', () => {
    const inside = [NOW - 2 * HOUR, NOW - 23 * HOUR, NOW]
    const outside = [NOW - 24 * HOUR, NOW - 30 * HOUR, NOW + 1]
    expect(recentFailures(JSON.stringify([...inside, ...outside]), NOW)).toEqual([NOW - 23 * HOUR, NOW - 2 * HOUR, NOW])
    expect(recentFailures([...inside, 'x', -1, 1.5, null], NOW)).toEqual([NOW - 23 * HOUR, NOW - 2 * HOUR, NOW])
  })

  it('reads no times from anything else', () => {
    expect(recentFailures(null, NOW)).toEqual([])
    expect(recentFailures('[', NOW)).toEqual([])
    expect(recentFailures('{"a":1}', NOW)).toEqual([])
    expect(recentFailures(42, NOW)).toEqual([])
  })

  it('blocks at ten until the oldest of the last ten leaves the window', () => {
    expect(failureCap(times(9))).toEqual({ blocked: false })
    const ten = times(10)
    expect(failureCap(ten)).toEqual({ blocked: true, retryAt: ten[0] + FAILED_CODE_WINDOW_MS })
    const twelve = times(12, HOUR / 2)
    expect(failureCap(twelve)).toEqual({ blocked: true, retryAt: twelve[2] + FAILED_CODE_WINDOW_MS })
  })

  it('rolls: a code that leaves the window frees a place again', () => {
    const ten = times(10)
    const later = ten[0] + FAILED_CODE_WINDOW_MS
    expect(failureCap(recentFailures(ten, later))).toEqual({ blocked: false })
    expect(failureCap(recentFailures(ten, later - 1)).blocked).toBe(true)
  })

  it('reports reaching the cap once, on the tenth wrong code', () => {
    const ninth = afterFailedCode(times(8), NOW)
    expect(ninth).toEqual({ failures: [...times(8), NOW], reached: false, retryAt: null })
    const tenth = afterFailedCode(times(9), NOW)
    expect(tenth.reached).toBe(true)
    expect(tenth.failures).toHaveLength(10)
    expect(tenth.retryAt).toBe(times(9)[0] + FAILED_CODE_WINDOW_MS)
    const eleventh = afterFailedCode(times(10), NOW)
    expect(eleventh.reached).toBe(false)
    expect(eleventh.failures).toEqual([...times(10).slice(1), NOW])
    expect(eleventh.retryAt).toBe(times(10)[1] + FAILED_CODE_WINDOW_MS)
  })

  it('applies always, except to an opt-in integration request without the test header', () => {
    expect(failureCapApplies({}, null)).toBe(true)
    expect(failureCapApplies({ OM_TEST_MODE: '1' }, null)).toBe(true)
    expect(failureCapApplies({ OM_TEST_AUTH_RATE_LIMIT_MODE: 'opt-in' }, undefined)).toBe(true)
    const optIn = { OM_TEST_MODE: '1', OM_TEST_AUTH_RATE_LIMIT_MODE: 'opt-in' }
    expect(failureCapApplies(optIn, null)).toBe(false)
    expect(failureCapApplies(optIn, 'off')).toBe(false)
    expect(failureCapApplies(optIn, 'on')).toBe(true)
  })
})

describe('parseChallengeMarker', () => {
  it('reads a stored marker from JSON or an object', () => {
    expect(parseChallengeMarker(JSON.stringify(marker()))).toEqual(marker())
    expect(parseChallengeMarker(marker({ remember: true }))).toEqual(marker({ remember: true }))
  })

  it('refuses anything else', () => {
    expect(parseChallengeMarker('{')).toBeNull()
    expect(parseChallengeMarker(null)).toBeNull()
    expect(parseChallengeMarker('"text"')).toBeNull()
    expect(parseChallengeMarker({ ...marker(), userId: '' })).toBeNull()
    expect(parseChallengeMarker({ ...marker(), attempts: -1 })).toBeNull()
    expect(parseChallengeMarker({ ...marker(), resends: 1.5 })).toBeNull()
    expect(parseChallengeMarker({ ...marker(), remember: 'yes' })).toBeNull()
  })
})

describe('claims', () => {
  const issued = { sub: 'u1', sid: 's1', tenantId: 't1', orgId: 'o1', email: 'e@club.example.test', roles: ['r'] }

  it('builds a provisional token for the same session and reads it back', () => {
    const claims = provisionalTokenClaims(issued, ID)
    expect(claims).toEqual({ ...issued, mfa_pending: true, [CHALLENGE_CLAIM]: ID })
    expect(readProvisionalClaims(claims)).toEqual(CLAIMS)
  })

  it('reads no provisional claims from a full or verified token', () => {
    expect(readProvisionalClaims(issued)).toBeNull()
    expect(readProvisionalClaims({ ...provisionalTokenClaims(issued, ID), mfa_verified: true })).toBeNull()
    expect(readProvisionalClaims({ ...provisionalTokenClaims(issued, ID), [CHALLENGE_CLAIM]: '' })).toBeNull()
    expect(readProvisionalClaims(null)).toBeNull()
  })

  it('reads the issued claims of a platform token', () => {
    expect(readIssuedClaims(issued)).toEqual(issued)
    expect(readIssuedClaims({ ...issued, orgId: null })).toBeNull()
    expect(readIssuedClaims('token')).toBeNull()
  })
})

describe('marker rules', () => {
  it('matches the token user, session and scope until it expires', () => {
    expect(markerMatches(marker(), CLAIMS, NOW)).toBe(true)
    expect(markerMatches(marker(), CLAIMS, NOW + CHALLENGE_TTL_MS)).toBe(false)
    expect(markerMatches(marker({ userId: 'u2' }), CLAIMS, NOW)).toBe(false)
    expect(markerMatches(marker({ sessionId: 's2' }), CLAIMS, NOW)).toBe(false)
    expect(markerMatches(marker({ tenantId: 't2' }), CLAIMS, NOW)).toBe(false)
    expect(markerMatches(marker({ organizationId: 'o2' }), CLAIMS, NOW)).toBe(false)
  })

  it('counts wrong codes down and locks at the fifth', () => {
    let current = marker()
    const left: number[] = []
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
      const result = afterWrongCode(current)
      current = result.marker
      left.push(result.attemptsLeft)
      expect(result.locked).toBe(i === MAX_ATTEMPTS - 1)
    }
    expect(left).toEqual([4, 3, 2, 1, 0])
    expect(afterWrongCode(current).attemptsLeft).toBe(0)
  })

  it('spaces resends 60 s apart and stops after the third', () => {
    expect(nextResendAt(marker())).toBe(NOW + RESEND_SPACING_MS)
    expect(resendDecision(marker(), ID, '111111', NOW + 59_000)).toEqual({
      allowed: false,
      nextResendAt: NOW + RESEND_SPACING_MS,
    })
    const first = resendDecision(marker({ attempts: 2 }), ID, '111111', NOW + RESEND_SPACING_MS)
    expect(first.allowed).toBe(true)
    if (!first.allowed) throw new Error('unreachable')
    expect(first.marker.resends).toBe(1)
    expect(first.marker.attempts).toBe(2)
    expect(first.marker.lastSentAt).toBe(NOW + RESEND_SPACING_MS)
    expect(first.marker.expiresAt).toBe(NOW + CHALLENGE_TTL_MS)
    expect(codeMatches(ID, '111111', first.marker.codeHash)).toBe(true)
    expect(resendDecision(marker({ resends: MAX_RESENDS }), ID, '111111', NOW + 600_000)).toEqual({
      allowed: false,
      nextResendAt: null,
    })
  })
})

describe('emailHint', () => {
  it('masks the local part', () => {
    expect(emailHint('ewa@klub.example.test')).toBe('e•••@klub.example.test')
    expect(emailHint('broken')).toBe('•••')
    expect(emailHint('@klub.example.test')).toBe('•••')
  })
})

describe('providers and paths', () => {
  it('counts Google only and builds the /login sentences', () => {
    expect(providerCountsAsSecondFactor('google')).toBe(true)
    expect(providerCountsAsSecondFactor('facebook')).toBe(false)
    expect(secondFactorLoginPath('expired')).toBe('/login?second_factor=expired')
    expect(SECOND_FACTOR_USE_GOOGLE_PATH).toBe('/login?second_factor=use_google')
  })

  it('marks the code page of a step into a linked club (DD-GA06, #1222)', () => {
    expect(secondFactorPagePath(false)).toBe('/login/second-factor')
    expect(secondFactorPagePath(true)).toBe('/login/second-factor?step=club')
  })
})
