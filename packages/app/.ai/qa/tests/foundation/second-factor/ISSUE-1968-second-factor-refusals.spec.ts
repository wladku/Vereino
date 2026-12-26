import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { DEFAULT_CREDENTIALS } from '@open-mercato/core/helpers/integration/auth'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { isChallenge, textOf, type LoginAnswer } from '../../_fixtures/auth'
import { call, createClub, type Club } from '../../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../../_fixtures/club-domain'
import { challenged, cleanApi, staffAccount, wrongCode, type StaffAccount } from './_fixtures/second-factor'

// ISSUE-1968 (staff second factor spec AC-2F01, AC-2F04, AC-2F05; test coverage review #1960): the refusals TEST-2F01
// and TEST-2F03 leave unproven.
// (1) The super-admin's and the treasurer's provisional tokens reach no staff API, no `/backend` page and no session
// refresh before the code (TEST-2F01 probes only the club administrator's).
// (2) The reset of a second factor leaves one `foundation.second_factor.reset` audit entry with its note, read through
// the audit API (the context column is encrypted at rest).
// (3) On a second app process (the TEST-S06 seam: same build and database, its own environment) whose challenge store
// is a JSON file the test can read and age, and whose e-mail capture is a file of its own:
//   - a challenge ten minutes after its sign-in refuses its own right code (`second_factor_challenge_expired`);
//   - the fourth resend of one challenge is refused (429 `second_factor_resend_limited` without `nextResendAt`), and
//     the refusal keeps the challenge, whose last code still verifies;
//   - with the store unable to write (its directory made read-only: the JSON file provider of Open Mercato 0.11.0
//     stages each write in a file beside the store and renames it over the store, so a read-only store file alone
//     no longer stops a write), sign-in, a wrong-code `verify` and `resend` answer 503
//     `second_factor_unavailable` and no session is issued;
//   - with the mail capture unable to write (the platform sender fails), sign-in and `resend` answer 503 likewise.
// A read-only store still answers reads, so the right code is not tried there: deleting the used marker is reported,
// not thrown, by design (the challenged session ends either way). The advisory lock has no fault seam and is left out.
test.describe.configure({ timeout: 300_000, mode: 'serial' })

const STAFF_API = '/api/foundation/identity/me'
const RESEND = '/api/foundation/second-factor/resend'
const CHALLENGE_TTL_MS = 10 * 60 * 1000
const RESEND_SPACING_MS = 60 * 1000

type ActionItem = { commandId?: string; resourceKind?: string | null; resourceId?: string | null; context?: unknown }

/** The provisional token answers 401 on a staff API, `/backend` lands on `/login`, the refresh mints nothing. */
async function expectProvisionalRefused(api: APIRequestContext, token: string, who: string): Promise<void> {
  expect((await call(api, 'GET', STAFF_API, token)).status, who).toBe(401)
  const page = await api.get('/backend', { headers: { cookie: `auth_token=${token}` } })
  expect(new URL(page.url()).pathname, who).toBe('/login')
  const refresh = await api.get('/api/auth/session/refresh', {
    headers: { cookie: `auth_token=${token}` },
    maxRedirects: 0,
  })
  expect(refresh.headers().location ?? '', who).toContain('/login')
  const minted = refresh
    .headersArray()
    .filter(
      (header) => header.name.toLowerCase() === 'set-cookie' && /^(auth_token|session_token)=[^;]+;/.test(header.value),
    )
  expect(minted, who).toEqual([])
}

test('ISSUE-1968 the super-admin and the treasurer get nothing for a provisional token; the reset is audited with its note', async ({
  request,
  playwright,
  baseURL,
}) => {
  const club = await createClub(request, 'issue-1968-a')
  const api = await cleanApi(playwright, baseURL)
  try {
    const treasurer = await staffAccount(request, club, 'Ewa', 'treasurer')

    // (1) Both provisional tokens are refused everywhere but the completion routes.
    const ewa = await challenged(api, treasurer.email, treasurer.password)
    await expectProvisionalRefused(api, ewa.token, 'treasurer')
    const superadmin = DEFAULT_CREDENTIALS.superadmin
    const sup = await challenged(api, superadmin.email, superadmin.password)
    await expectProvisionalRefused(api, sup.token, 'super-admin')

    // (2) The administrator resets the treasurer's second factor with a note: one audit entry carries it.
    const note = `phoned back, issue-1968 ${String(Date.now())}`
    const reset = await call(api, 'POST', '/api/foundation/second-factor/reset', club.adminToken, {
      data: { userId: treasurer.userId, note },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    const history = await call<{ items?: ActionItem[] }>(
      api,
      'GET',
      `/api/audit_logs/audit-logs/actions?resourceKind=foundation.second_factor&resourceId=${treasurer.userId}`,
      club.adminToken,
    )
    expect(history.status, JSON.stringify(history.body)).toBe(200)
    const entries = (history.body?.items ?? []).filter((item) => item.commandId === 'foundation.second_factor.reset')
    expect(entries, JSON.stringify(history.body)).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      resourceKind: 'foundation.second_factor',
      resourceId: treasurer.userId,
      context: expect.objectContaining({ note }),
    })
  } finally {
    await api.dispose()
    await club.cleanup()
  }
})

test.describe('on a second app process', () => {
  let app: ClubDomainApp | null = null
  let stateDir = ''
  let cacheDir = ''
  let cacheFile = ''
  let mailFile = ''

  test.beforeAll(async () => {
    test.setTimeout(300_000)
    stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-1968-'))
    cacheDir = path.join(stateDir, 'cache')
    fs.mkdirSync(cacheDir, { mode: 0o700 })
    cacheFile = path.join(cacheDir, 'cache.json')
    mailFile = path.join(stateDir, 'mail.jsonl')
    app = await startClubDomainApp({
      CACHE_STRATEGY: 'jsonfile',
      CACHE_JSON_FILE_PATH: cacheFile,
      OM_TEST_EMAIL_CAPTURE_PATH: mailFile,
    })
  })

  test.afterAll(async () => {
    test.setTimeout(120_000)
    if (app) await app.stop()
    if (cacheDir && fs.existsSync(cacheDir)) fs.chmodSync(cacheDir, 0o700)
    for (const file of [cacheFile, mailFile]) if (file && fs.existsSync(file)) fs.chmodSync(file, 0o600)
    if (stateDir) fs.rmSync(stateDir, { recursive: true, force: true })
  })

  /** The sign-in codes the second app mailed to `email`, from the `since`-th message on, newest first. */
  function mailedCodes(email: string, since = 0): string[] {
    if (!fs.existsSync(mailFile)) return []
    return fs
      .readFileSync(mailFile, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim().startsWith('{'))
      .map((line) => JSON.parse(line) as { to: string; subject: string })
      .filter((entry) => entry.to === email)
      .slice(since)
      .map((entry) => /(\d{3}) (\d{3})\s*$/.exec(entry.subject))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => `${match[1]}${match[2]}`)
      .reverse()
  }

  function mailedCount(email: string): number {
    if (!fs.existsSync(mailFile)) return 0
    return fs
      .readFileSync(mailFile, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim().startsWith('{') && (JSON.parse(line) as { to: string }).to === email).length
  }

  /** The second app's own address for `route` (the shared fixtures prefix `BASE_URL`, the shared app). */
  function onApp(route: string): string {
    return `${String(app?.appUrl)}${route}`
  }

  async function jsonAnswer(response: { status(): number; text(): Promise<string> }) {
    const raw = await response.text()
    let body: LoginAnswer['body'] = null
    try {
      body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
    } catch {
      body = null
    }
    return { status: response.status(), body }
  }

  /** `POST /api/auth/login` on the second app. */
  async function loginOn(api: APIRequestContext, email: string, password: string) {
    return jsonAnswer(await api.post(onApp('/api/auth/login'), { form: { email, password } }))
  }

  /** `POST /api/foundation/second-factor/verify` on the second app. */
  async function verifyOn(api: APIRequestContext, token: string, code: string) {
    return jsonAnswer(
      await api.post(onApp('/api/foundation/second-factor/verify'), {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        data: { code },
      }),
    )
  }

  async function waitForMailedCode(email: string, since: number): Promise<string> {
    let code = ''
    await expect
      .poll(() => (code = mailedCodes(email, since)[0] ?? ''), { timeout: 30_000, message: `code for ${email}` })
      .not.toBe('')
    return code
  }

  type SecondChallenge = { token: string; code: string; challengeId: string }

  /** A challenged password sign-in on the second app. */
  async function challengeOn(api: APIRequestContext, account: StaffAccount): Promise<SecondChallenge> {
    const since = mailedCount(account.email)
    const answer = await loginOn(api, account.email, account.password)
    expect(isChallenge(answer), `POST /api/auth/login ${String(answer.status)} ${JSON.stringify(answer.body)}`).toBe(
      true,
    )
    const token = textOf(answer.body, 'token')
    const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
      vereino_2f?: string
    }
    expect(claims.vereino_2f).toBeTruthy()
    return { token, code: await waitForMailedCode(account.email, since), challengeId: String(claims.vereino_2f) }
  }

  const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

  type CacheFile = { entries: Record<string, { value: unknown }> }

  /** Rewrites the challenge marker in the second app's store (the cache service hashes the module's key). */
  function editMarker(challengeId: string, change: (marker: Record<string, number>) => void): void {
    const data = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as CacheFile
    const suffix = `:key:k:${sha256(`foundation:second-factor:${sha256(challengeId)}`)}`
    const key = Object.keys(data.entries).find((entry) => entry.endsWith(suffix))
    expect(key, 'the challenge marker in the store').toBeDefined()
    const entry = data.entries[String(key)]
    const marker = JSON.parse(String(entry.value)) as Record<string, number>
    change(marker)
    entry.value = JSON.stringify(marker)
    fs.writeFileSync(cacheFile, JSON.stringify(data, null, 2), 'utf8')
  }

  /** The live sessions of a user. */
  async function liveSessions(userId: string): Promise<number> {
    return withClient(async (client) => {
      const result = await client.query<{ count: string }>(
        'select count(*)::text as count from sessions where user_id = $1 and deleted_at is null',
        [userId],
      )
      return Number(result.rows[0]?.count ?? 0)
    })
  }

  /** A refusal with 503 `second_factor_unavailable`, no token and no session cookie with a value. */
  function expectUnavailable(answer: { status: number; body: LoginAnswer['body'] }, what: string): void {
    expect(answer.status, `${what}: ${JSON.stringify(answer.body)}`).toBe(503)
    expect(answer.body?.code, what).toBe('second_factor_unavailable')
    expect(answer.body?.token, what).toBeUndefined()
  }

  async function postResend(api: APIRequestContext, token: string) {
    const response = await api.post(onApp(RESEND), { headers: { Authorization: `Bearer ${token}` } })
    const raw = await response.text()
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
    const cookies = response
      .headersArray()
      .filter(
        (header) =>
          header.name.toLowerCase() === 'set-cookie' && /^(auth_token|session_token)=[^;]+;/.test(header.value),
      )
    return { status: response.status(), body, cookies }
  }

  test('ISSUE-1968 an aged challenge, the fourth resend and a failing store or mail sender are refused without a session', async ({
    request,
    playwright,
  }) => {
    const club: Club = await createClub(request, 'issue-1968-b')
    const api = await playwright.request.newContext()
    try {
      const ewa = await staffAccount(request, club, 'Ewa', 'treasurer')
      const ola = await staffAccount(request, club, 'Ola', 'treasurer')

      // (a) Ten minutes after the sign-in the right code is refused, and stays refused.
      const aged = await challengeOn(api, ewa)
      editMarker(aged.challengeId, (marker) => {
        marker.expiresAt -= CHALLENGE_TTL_MS + 1_000
        marker.lastSentAt -= CHALLENGE_TTL_MS + 1_000
      })
      const late = await verifyOn(api, aged.token, aged.code)
      expect(late.status, JSON.stringify(late.body)).toBe(401)
      expect(late.body?.code).toBe('second_factor_challenge_expired')
      expect(late.body?.token).toBeUndefined()
      expect((await verifyOn(api, aged.token, aged.code)).status).toBe(401)

      // (b) Three resends, each a minute after the previous send, mail new codes; the fourth is refused for good.
      const resent = await challengeOn(api, ewa)
      let latest = resent.code
      for (let round = 1; round <= 3; round += 1) {
        editMarker(resent.challengeId, (marker) => {
          marker.lastSentAt -= RESEND_SPACING_MS + 1_000
        })
        const since = mailedCount(ewa.email)
        const answer = await postResend(api, resent.token)
        expect(answer.status, `resend ${String(round)}: ${JSON.stringify(answer.body)}`).toBe(200)
        latest = await waitForMailedCode(ewa.email, since)
      }
      editMarker(resent.challengeId, (marker) => {
        marker.lastSentAt -= RESEND_SPACING_MS + 1_000
      })
      const mailsBefore = mailedCount(ewa.email)
      const fourth = await postResend(api, resent.token)
      expect(fourth.status, JSON.stringify(fourth.body)).toBe(429)
      expect(fourth.body?.code).toBe('second_factor_resend_limited')
      expect(fourth.body?.nextResendAt).toBeUndefined()
      expect(mailedCount(ewa.email)).toBe(mailsBefore)
      // The refusal keeps the challenge: the last code mailed still verifies.
      const kept = await verifyOn(api, resent.token, latest)
      expect(kept.status, JSON.stringify(kept.body)).toBe(200)

      // (c) The store cannot write: sign-in, a wrong-code verify and a resend answer 503; no session is issued.
      const open = await challengeOn(api, ola)
      editMarker(open.challengeId, (marker) => {
        marker.lastSentAt -= RESEND_SPACING_MS + 1_000
      })
      const olaSessions = await liveSessions(ola.userId)
      fs.chmodSync(cacheDir, 0o500)
      try {
        expectUnavailable(await loginOn(api, ola.email, ola.password), 'sign-in, store down')
        expectUnavailable(await verifyOn(api, open.token, wrongCode(open.code)), 'verify, store down')
        const resend = await postResend(api, open.token)
        expectUnavailable(resend, 'resend, store down')
        expect(resend.cookies).toEqual([])
        expect(await liveSessions(ola.userId)).toBe(olaSessions)
      } finally {
        fs.chmodSync(cacheDir, 0o700)
      }

      // (d) The mail sender fails: sign-in and a resend answer 503; no session is issued.
      const waiting = await challengeOn(api, ewa)
      editMarker(waiting.challengeId, (marker) => {
        marker.lastSentAt -= RESEND_SPACING_MS + 1_000
      })
      const ewaSessions = await liveSessions(ewa.userId)
      fs.chmodSync(mailFile, 0o400)
      try {
        expectUnavailable(await loginOn(api, ewa.email, ewa.password), 'sign-in, mail down')
        const resend = await postResend(api, waiting.token)
        expectUnavailable(resend, 'resend, mail down')
        expect(resend.cookies).toEqual([])
        expect(await liveSessions(ewa.userId)).toBe(ewaSessions)
      } finally {
        fs.chmodSync(mailFile, 0o600)
      }
    } finally {
      await api.dispose()
      await club.cleanup()
    }
  })
})
