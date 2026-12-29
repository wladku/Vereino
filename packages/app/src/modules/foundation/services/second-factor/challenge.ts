// The challenge store of the staff second factor (spec DD-2F04, DD-2F08; #736): the single-use marker in the platform
// cache (global scope, like the OAuth state of DD-S04), the advisory lock its read-modify-write runs under, the code
// e-mail and the end of the challenged platform session. Every failure here is reported by fingerprint and ends with
// no session (fail closed, REQ-2F05); nothing logs a code, a challenge id or an address.
import React from 'react'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { runWithCacheTenant, type CacheStrategy } from '@open-mercato/cache'
import type { AuthService } from '@open-mercato/core/modules/auth/services/authService'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { getTelemetryRuntime } from '@open-mercato/shared/lib/telemetry/runtime'
import {
  CHALLENGE_TTL_MS,
  FAILED_CODE_LIMIT,
  FAILED_CODE_WINDOW_MS,
  afterFailedCode,
  challengeKey,
  challengeLockKey,
  codeEmailCopy,
  failedCodesKey,
  failedCodesLockKey,
  failureCap,
  parseChallengeMarker,
  recentFailures,
  type ChallengeMarker,
} from '../../lib/second-factor'
import { emailSender } from '../email-sender'

const logger = createLogger('foundation').child({ component: 'second-factor' })

/** The fingerprints of the spec's *Observability* row. */
export type SecondFactorFingerprint =
  | 'foundation.second_factor.unavailable'
  | 'foundation.second_factor.locked'
  | 'foundation.second_factor.failures_limited'
  | 'foundation.second_factor.provider_refused'

/** Logs and reports a second-factor failure by its fingerprint; `details` carries codes and ids only. */
export function reportSecondFactor(fingerprint: SecondFactorFingerprint, details: Record<string, unknown> = {}): void {
  logger.warn('Second factor', { fingerprint, ...details })
  const error = Object.assign(new Error(`[internal] ${fingerprint}`), { fingerprint })
  getTelemetryRuntime()?.reportError(error, { module: 'foundation', code: fingerprint })
}

/** The store or the lock is down: the caller answers 503 `second_factor_unavailable`. */
export class SecondFactorUnavailable extends Error {
  override name = 'SecondFactorUnavailable'
}

function cacheOf(container: AwilixContainer): CacheStrategy {
  return container.resolve<CacheStrategy>('cache')
}

/** Stores the marker until its expiry; throws `SecondFactorUnavailable` when the store is down. */
export async function storeChallenge(
  container: AwilixContainer,
  challengeId: string,
  marker: ChallengeMarker,
): Promise<void> {
  const ttl = Math.max(1, marker.expiresAt - Date.now())
  try {
    await runWithCacheTenant(null, () =>
      cacheOf(container).set(challengeKey(challengeId), JSON.stringify(marker), {
        ttl: Math.min(ttl, CHALLENGE_TTL_MS),
      }),
    )
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'store', err: error })
    throw new SecondFactorUnavailable('challenge store unavailable')
  }
}

/** The marker of a challenge, or null when there is none; throws `SecondFactorUnavailable` when the store is down. */
export async function readChallenge(container: AwilixContainer, challengeId: string): Promise<ChallengeMarker | null> {
  try {
    const value = await runWithCacheTenant(null, () => cacheOf(container).get(challengeKey(challengeId)))
    return value == null ? null : parseChallengeMarker(value)
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'read', err: error })
    throw new SecondFactorUnavailable('challenge store unavailable')
  }
}

/** Deletes a marker; a store failure is reported, never thrown (the marker expires on its own). */
export async function deleteChallenge(container: AwilixContainer, challengeId: string): Promise<void> {
  try {
    await runWithCacheTenant(null, () => cacheOf(container).delete(challengeKey(challengeId)))
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'delete', err: error })
  }
}

/**
 * Runs `work` under the challenge's transaction-scoped advisory lock (DD-2F08), so parallel `verify` and `resend`
 * calls of one challenge are serialized. `work` gets the lock's transaction: anything else it locks takes that
 * connection, never a second pooled one (lesson `no-second-pooled-connection-inside-a-write-transaction`). The lock or
 * the transaction failing throws `SecondFactorUnavailable`.
 */
export async function withChallengeLock<T>(
  container: AwilixContainer,
  challengeId: string,
  work: (tx: EntityManager) => Promise<T>,
): Promise<T> {
  const em = container.resolve<EntityManager>('em').fork()
  let locked = false
  try {
    return await em.transactional(async (tx) => {
      await tx.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [challengeLockKey(challengeId)])
      locked = true
      return work(tx)
    })
  } catch (error: unknown) {
    if (locked) throw error
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'lock', err: error })
    throw new SecondFactorUnavailable('challenge lock unavailable')
  }
}

/**
 * The account's wrong-code times in the window ending at `now` (DD-2F05, #1055); throws `SecondFactorUnavailable`
 * when the store is down (fail closed: no challenge, no code check).
 */
export async function readFailures(container: AwilixContainer, userId: string, now: number): Promise<number[]> {
  try {
    const value = await runWithCacheTenant(null, () => cacheOf(container).get(failedCodesKey(userId)))
    return recentFailures(value, now)
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'failures_read', err: error })
    throw new SecondFactorUnavailable('failure store unavailable')
  }
}

/**
 * Counts one wrong code of the account at `now`. Runs inside a challenge's lock transaction `tx` and takes the
 * account's advisory lock on it (held to the end of that transaction), so the challenges of one account count into
 * one list; the account lock is always taken after a challenge lock, never before. Returns whether this one reached
 * the cap and until when the account is blocked.
 */
export async function recordFailedCode(
  container: AwilixContainer,
  tx: EntityManager,
  userId: string,
  now: number,
): Promise<{ reached: boolean; retryAt: number | null }> {
  try {
    await tx.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [failedCodesLockKey(userId)])
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'failures_lock', err: error })
    throw new SecondFactorUnavailable('failure lock unavailable')
  }
  const next = afterFailedCode(await readFailures(container, userId, now), now)
  try {
    await runWithCacheTenant(null, () =>
      cacheOf(container).set(failedCodesKey(userId), JSON.stringify(next.failures), { ttl: FAILED_CODE_WINDOW_MS }),
    )
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'failures_store', err: error })
    throw new SecondFactorUnavailable('failure store unavailable')
  }
  return { reached: next.reached, retryAt: next.retryAt }
}

/**
 * Clears the account's wrong-code times (DD-2F05 as changed by #2100: the second-factor reset lifts the pause). Runs
 * inside the reset's write transaction `tx` and takes the account's advisory lock on it, so a wrong code counted in
 * parallel lands either before the clear or after it, never in between. Returns whether the account was paused at
 * `now`. Throws `SecondFactorUnavailable` when the lock or the store fails: the reset then rolls back and changes
 * nothing (fail closed).
 */
export async function clearFailures(
  container: AwilixContainer,
  tx: EntityManager,
  userId: string,
  now: number,
): Promise<{ paused: boolean }> {
  try {
    await tx.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [failedCodesLockKey(userId)])
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'failures_lock', err: error })
    throw new SecondFactorUnavailable('failure lock unavailable')
  }
  const paused = failureCap(await readFailures(container, userId, now)).blocked
  try {
    await runWithCacheTenant(null, () => cacheOf(container).delete(failedCodesKey(userId)))
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'failures_clear', err: error })
    throw new SecondFactorUnavailable('failure store unavailable')
  }
  return { paused }
}

/** Ends the challenged platform session; a failure is reported (the session cannot be refreshed without its token). */
export async function endPlatformSession(container: AwilixContainer, sessionId: string): Promise<void> {
  try {
    await container.resolve<AuthService>('authService').deleteSessionById(sessionId)
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'end_session', err: error })
  }
}

const SEND_TIMEOUT_MS = 10_000

type Mail = { to: string; subject: string; lines: string[]; tenantId: string; organizationId: string }

/** Sends `mail` with a 10 s timeout; throws `SecondFactorUnavailable` (reported at `step`) on a failure or a timeout. */
async function sendMail(container: AwilixContainer, mail: Mail, step: string): Promise<void> {
  const react = React.createElement(
    'div',
    null,
    ...mail.lines.map((line, index) => React.createElement('p', { key: index }, line)),
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      emailSender(container).send({
        to: mail.to,
        subject: mail.subject,
        react,
        tenantId: mail.tenantId,
        organizationId: mail.organizationId,
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('[internal] send timed out'))
        }, SEND_TIMEOUT_MS)
      }),
    ])
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step, err: error })
    throw new SecondFactorUnavailable(`${step} failed`)
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** What the code e-mail reads of `club_core`'s settings service (optional, read with `hasRegistration`). */
type ClubSettingsReader = {
  get(scope: { tenantId: string; organizationId: string }): Promise<{ values: { shortName?: string | null } }>
}

/**
 * The public short name of the club a sign-in is for (#1195), read in that club's own scope through `club_core`'s
 * settings service, or null without one (a tenant with no club settings, such as the operator's, keeps "Vereino").
 * A failed read is logged and answers null: the code still goes out.
 */
async function clubShortName(
  container: AwilixContainer,
  scope: { tenantId: string; organizationId: string },
): Promise<string | null> {
  if (!container.hasRegistration('clubCoreSettings')) return null
  try {
    const settings = await container.resolve<ClubSettingsReader>('clubCoreSettings').get(scope)
    return settings.values.shortName ?? null
  } catch (error: unknown) {
    logger.warn('Club name lookup failed; the code e-mail names Vereino', { err: error })
    return null
  }
}

/**
 * Sends the code to the account's own address in the request's locale, synchronously with a 10 s timeout (the person
 * is waiting on the page). The subject and the intro name the club of the sign-in (#1195). Throws
 * `SecondFactorUnavailable` on a failure or a timeout; the caller ends the challenge.
 */
export async function sendCodeEmail(
  container: AwilixContainer,
  message: { to: string; code: string; tenantId: string; organizationId: string },
): Promise<void> {
  const { translate } = await resolveTranslations()
  const club = await clubShortName(container, { tenantId: message.tenantId, organizationId: message.organizationId })
  const { subject, lines } = codeEmailCopy(translate, message.code, club)
  await sendMail(container, { ...message, subject, lines }, 'email')
}

export const FAILURES_LIMITED_COMMAND_ID = 'foundation.second_factor.failures_limited'
export const SECOND_FACTOR_AUDIT_KIND = 'foundation.second_factor'

type ActionLogWriter = { log(input: Record<string, unknown>): Promise<unknown> }

/**
 * The account reached the wrong-code cap (DD-2F05, #1055): reports the fingerprint, e-mails the person in the request's
 * locale and writes an audit entry under the account (`auth.user`, so the club administrator sees it in the account's
 * history). The person is already refused; a failure of the e-mail or the audit entry is reported, never thrown.
 */
export async function noteFailuresLimited(
  container: AwilixContainer,
  account: { userId: string; email: string | null; tenantId: string; organizationId: string; retryAt: number },
): Promise<void> {
  reportSecondFactor('foundation.second_factor.failures_limited', { userId: account.userId })
  const { translate } = await resolveTranslations()
  if (account.email) {
    const subject = translate('foundation.secondFactor.capEmail.subject', 'Vereino sign-in paused for your account')
    const lines = [
      translate(
        'foundation.secondFactor.capEmail.intro',
        'Wrong sign-in codes were entered {count} times for your account within 24 hours.',
        { count: FAILED_CODE_LIMIT },
      ),
      translate(
        'foundation.secondFactor.capEmail.paused',
        'Signing in with your password and an e-mail code is paused for up to 24 hours.',
      ),
      translate(
        'foundation.secondFactor.capEmail.action',
        'If this was not you, someone may know your password: change it as soon as you can sign in, and tell your club administrator.',
      ),
    ]
    try {
      await sendMail(
        container,
        { to: account.email, subject, lines, tenantId: account.tenantId, organizationId: account.organizationId },
        'cap_email',
      )
    } catch {
      // Reported by `sendMail`; the refusal stands.
    }
  }
  try {
    if (!container.hasRegistration('actionLogService')) throw new Error('[internal] actionLogService not registered')
    await container.resolve<ActionLogWriter>('actionLogService').log({
      tenantId: account.tenantId,
      organizationId: account.organizationId,
      actorUserId: null,
      commandId: FAILURES_LIMITED_COMMAND_ID,
      actionLabel: translate('foundation.audit.secondFactor.failuresLimited', 'Sign-in paused after wrong codes'),
      resourceKind: SECOND_FACTOR_AUDIT_KIND,
      resourceId: account.userId,
      parentResourceKind: 'auth.user',
      parentResourceId: account.userId,
      executionState: 'done',
      snapshotAfter: {
        userId: account.userId,
        failedCodes: FAILED_CODE_LIMIT,
        windowHours: FAILED_CODE_WINDOW_MS / 3_600_000,
        blockedUntil: new Date(account.retryAt).toISOString(),
      },
      context: { systemActor: 'foundation.second_factor' },
    })
  } catch (error: unknown) {
    reportSecondFactor('foundation.second_factor.unavailable', { step: 'cap_audit', err: error })
  }
}
