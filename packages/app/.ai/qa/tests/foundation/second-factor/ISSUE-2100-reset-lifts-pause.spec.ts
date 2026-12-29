import { expect, test, type APIRequestContext } from '@playwright/test'
import { clearAuthTokenCache, getAuthToken, postLogin, postVerify as sendVerify } from '../../_fixtures/auth'
import { call, createClub, type Club } from '../../_fixtures/club'
import { uiText } from '../../_fixtures/ui-text'
import { challenged, cleanApi, staffAccount, wrongCode } from './_fixtures/second-factor'

// ISSUE-2100 (staff second factor spec DD-2F05 as changed by the owner's decision of 2026-12-28, #2100): the club
// administrator's second-factor reset also lifts the sign-in pause after ten wrong codes. A treasurer reaches the cap;
// another treasurer (no reset feature, 403) and another club's administrator (404) cannot lift it, and the pause stays;
// the administrator's reset answers `pauseLifted: true`, its audit entry says so, and the treasurer signs in with the
// password and a fresh e-mailed code at once. As in TEST-2F05 the cap counts only requests with
// `x-om-test-rate-limit: on`, and `postVerify` waits out the route's own per-client limit (a 429 without `code`).
test.describe.configure({ timeout: 300_000 })

const COUNTED = { 'x-om-test-rate-limit': 'on' }
const RESET = '/api/foundation/second-factor/reset'

async function postVerify(api: APIRequestContext, token: string, code: string) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const answer = await sendVerify(api, token, code, COUNTED)
    if (answer.status !== 429 || typeof answer.body?.code === 'string') return answer
    await new Promise((resolve) => setTimeout(resolve, 61_000))
  }
  throw new Error('verify stayed rate-limited')
}

type ActionItem = { commandId?: string; actionLabel?: string | null; snapshotAfter?: unknown }

test('ISSUE-2100 the second-factor reset lifts the wrong-code pause; nothing else does', async ({
  request,
  playwright,
  baseURL,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2100')
  let other: Club | null = null
  const api = await cleanApi(playwright, baseURL)
  try {
    const ewa = await staffAccount(request, club, 'Ewa', 'treasurer')
    const ola = await staffAccount(request, club, 'Ola', 'treasurer')

    // (1) Ten wrong codes in two challenges pause Ewa's sign-in.
    for (let round = 0; round < 2; round += 1) {
      const challenge = await challenged(api, ewa.email, ewa.password, COUNTED)
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const wrong = await postVerify(api, challenge.token, wrongCode(challenge.code))
        expect(wrong.status, JSON.stringify(wrong.body)).toBe(400)
      }
      const last = await postVerify(api, challenge.token, wrongCode(challenge.code))
      expect(last.body?.code).toBe(round === 0 ? 'second_factor_challenge_expired' : 'second_factor_failures_limited')
    }

    // (2) Negative: a treasurer holds no reset feature, and another club's administrator does not see Ewa.
    clearAuthTokenCache()
    const olaToken = await getAuthToken(request, ola.email, ola.password)
    const forbidden = await call(api, 'POST', RESET, olaToken, { data: { userId: ewa.userId, note: 'not allowed' } })
    expect(forbidden.status, JSON.stringify(forbidden.body)).toBe(403)
    other = await createClub(request, 'issue-2100-b')
    const foreign = await call(api, 'POST', RESET, other.adminToken, { data: { userId: ewa.userId, note: 'not mine' } })
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(404)

    // The pause is unchanged.
    const stillPaused = await postLogin(api, ewa.email, ewa.password, {}, COUNTED)
    expect(stillPaused.status, JSON.stringify(stillPaused.body)).toBe(429)
    expect(stillPaused.body?.code).toBe('second_factor_failures_limited')

    // (3) The administrator's reset lifts the pause and says so.
    const reset = await call<{ ok?: boolean; pauseLifted?: boolean }>(api, 'POST', RESET, club.adminToken, {
      data: { userId: ewa.userId, note: 'phoned back the number on her record' },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    expect(reset.body).toMatchObject({ ok: true, sessionsEnded: true, pauseLifted: true })

    // (4) The audit entry of the reset says the pause was lifted.
    const history = await call<{ items?: ActionItem[] }>(
      request,
      'GET',
      `/api/audit_logs/audit-logs/actions?resourceKind=foundation.second_factor&resourceId=${ewa.userId}`,
      club.adminToken,
    )
    expect(history.status, JSON.stringify(history.body)).toBe(200)
    const entries = (history.body?.items ?? []).filter((item) => item.commandId === 'foundation.second_factor.reset')
    expect(entries).toHaveLength(1)
    expect(String(entries[0].actionLabel)).toMatch(
      uiText('foundation.audit.secondFactor.resetPauseLifted', { exact: true }),
    )
    expect(entries[0].snapshotAfter).toMatchObject({ userId: ewa.userId, pauseLifted: true })

    // (5) Ewa signs in at once with the password and a fresh e-mailed code.
    const fresh = await challenged(api, ewa.email, ewa.password, COUNTED)
    const verified = await postVerify(api, fresh.token, fresh.code)
    expect(verified.status, JSON.stringify(verified.body)).toBe(200)
  } finally {
    await api.dispose()
    if (other) await other.cleanup()
    await club.cleanup()
  }
})
