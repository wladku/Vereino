import { expect, test, type APIRequestContext } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { capturedSubjects, postLogin, postVerify as sendVerify } from '../../_fixtures/auth'
import { call, createClub } from '../../_fixtures/club'
import { uiText } from '../../_fixtures/ui-text'
import { challenged, cleanApi, staffAccount, wrongCode } from './_fixtures/second-factor'

// TEST-2F05 (staff second factor spec DD-2F05; owner decision 2026-12-02 on #1055): ten wrong codes for one account in
// a rolling 24 hours stop its password sign-in. Five wrong codes end the first challenge as before; the tenth (the
// fifth of the second challenge) answers 429 `second_factor_failures_limited` instead and ends that challenge; a
// challenge opened before the cap ends at its next call; the next sign-in gets no challenge; the person gets an e-mail
// and the club administrator sees the entry in the account's history. Another account of the club signs in as before.
// The cap counts only requests with `x-om-test-rate-limit: on` in an integration run (`failureCapApplies`), so the
// suite's parallel super-admin sign-ins never lock that shared account. The header also turns on the route's own
// per-client limit (10 a minute), so `postVerify` waits out that limit's 429 (no `code`) and sends again.
test.describe.configure({ timeout: 300_000 })

const COUNTED = { 'x-om-test-rate-limit': 'on' }

/** `verify` with the header; a 429 of the route's per-client limit (no `code`) is waited out, not counted. */
async function postVerify(api: APIRequestContext, token: string, code: string, headers: Record<string, string>) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const answer = await sendVerify(api, token, code, headers)
    if (answer.status !== 429 || typeof answer.body?.code === 'string') return answer
    await new Promise((resolve) => setTimeout(resolve, 61_000))
  }
  throw new Error('verify stayed rate-limited')
}

type ActionItem = { commandId?: string; resourceKind?: string | null; parentResourceKind?: string | null }

test('TEST-2F05 ten wrong second-factor codes in 24 hours pause the account sign-in', async ({
  request,
  playwright,
  baseURL,
}) => {
  const club = await createClub(request, 'test-2f05')
  const api = await cleanApi(playwright, baseURL)
  try {
    const ewa = await staffAccount(request, club, 'Ewa', 'treasurer')
    const ola = await staffAccount(request, club, 'Ola', 'treasurer')

    // (1) The first challenge: five wrong codes end it, as before the cap.
    const first = await challenged(api, ewa.email, ewa.password, COUNTED)
    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect((await postVerify(api, first.token, wrongCode(first.code), COUNTED)).status).toBe(400)
    }
    expect((await postVerify(api, first.token, wrongCode(first.code), COUNTED)).body?.code).toBe(
      'second_factor_challenge_expired',
    )

    // (2) Two more challenges; the second stays open while the third collects the wrong codes six to ten.
    const waiting = await challenged(api, ewa.email, ewa.password, COUNTED)
    const second = await challenged(api, ewa.email, ewa.password, COUNTED)
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const wrong = await postVerify(api, second.token, wrongCode(second.code), COUNTED)
      expect(wrong.status, JSON.stringify(wrong.body)).toBe(400)
    }
    const noticesBefore = capturedSubjects(ewa.email).length
    const tenth = await postVerify(api, second.token, wrongCode(second.code), COUNTED)
    expect(tenth.status, JSON.stringify(tenth.body)).toBe(429)
    expect(tenth.body?.code).toBe('second_factor_failures_limited')
    const retryAt = Date.parse(String(tenth.body?.retryAt))
    expect(retryAt).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000)
    expect(retryAt).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000)

    // The ended challenge takes not even its right code; the one opened earlier ends at its next call.
    expect((await postVerify(api, second.token, second.code, COUNTED)).status).toBe(401)
    const late = await postVerify(api, waiting.token, waiting.code, COUNTED)
    expect(late.status, JSON.stringify(late.body)).toBe(429)
    expect(late.body?.code).toBe('second_factor_failures_limited')
    expect((await postVerify(api, waiting.token, waiting.code, COUNTED)).status).toBe(401)

    // (3) The next password sign-in opens no challenge and carries no token.
    const refused = await postLogin(api, ewa.email, ewa.password, {}, COUNTED)
    expect(refused.status, JSON.stringify(refused.body)).toBe(429)
    expect(refused.body?.code).toBe('second_factor_failures_limited')
    expect(refused.body?.token).toBeUndefined()
    expect(refused.body?.error).toMatch(uiText('foundation.errors.second_factor_failures_limited'))

    // (4) The person gets one e-mail about it.
    const notice = uiText('foundation.secondFactor.capEmail.subject', { exact: true })
    await expect
      .poll(
        () =>
          capturedSubjects(ewa.email)
            .slice(noticesBefore)
            .filter((subject) => notice.test(subject)).length,
        {
          timeout: 20_000,
        },
      )
      .toBe(1)

    // (5) The club administrator sees the entry in the account's history (`auth.user`, related entries); the entry has
    // no actor, so the read needs the tenant-wide audit view, as for any entry another user caused.
    await setRoleAclFeatures(request, club.superToken, {
      roleId: club.tenant.roleId,
      features: ['audit_logs.view_self', 'audit_logs.undo_self', 'audit_logs.view_tenant'],
    })
    const history = await call<{ items?: ActionItem[] }>(
      request,
      'GET',
      `/api/audit_logs/audit-logs/actions?resourceKind=auth.user&resourceId=${ewa.userId}&includeRelated=true`,
      club.adminToken,
    )
    expect(history.status, JSON.stringify(history.body)).toBe(200)
    const entries = (history.body?.items ?? []).filter(
      (item) => item.commandId === 'foundation.second_factor.failures_limited',
    )
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ resourceKind: 'foundation.second_factor', parentResourceKind: 'auth.user' })

    // (6) The cap is per account: another treasurer of the club signs in with the code.
    const other = await challenged(api, ola.email, ola.password, COUNTED)
    const verified = await postVerify(api, other.token, other.code, COUNTED)
    expect(verified.status, JSON.stringify(verified.body)).toBe(200)
  } finally {
    await api.dispose()
    await club.cleanup()
  }
})
