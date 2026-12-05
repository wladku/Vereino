// Staff session lifetime (S8.5, ENG-Q-12 answered 2026-11-26; #737). The platform checks on every request that the
// session row named by the JWT's `sid` exists and has not expired (`auth/lib/sessionIntegrity.ts`), and its session
// lifetime is fixed (8 hours, or `REMEMBER_ME_DAYS` with "remember me"; no idle timeout). Vereino narrows that row for
// staff accounts without changing platform code (S3.1):
//
// - at sign-in (the `auth/login` interceptor, the social sign-in) a staff session's `expires_at` is set to the idle
//   timeout, so "remember me" no longer keeps a staff account signed in;
// - `POST /api/foundation/session/activity`, which the app shell sends at most once a minute while the user works,
//   moves `expires_at` to the idle timeout after now, never past 8 hours after sign-in.
//
// A staff session without activity reports therefore ends after the idle timeout on the server, whatever the browser
// does. The writes touch only the platform's `sessions` row of the caller's own session (platform gap, reported
// upstream: no session lifetime hook).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Session } from '@open-mercato/core/modules/auth/data/entities'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { isStaffAccount, readStaffIdleMinutes, staffSessionExpiry } from '@vereino/core'
import { linkedSessionRule } from './session-policy'

/** The configured staff idle timeout in minutes (`VEREINO_STAFF_IDLE_MINUTES`, default 30). */
export function staffIdleMinutes(): number {
  return readStaffIdleMinutes(process.env)
}

/**
 * Whether a session is a staff one: the roles make the account a staff account, or (guardian account spec BR-GA7,
 * #1139) a club account linked to the user's account is a staff account in its club. Throws when the linked rule
 * cannot be read (the caller fails closed).
 */
export async function isStaffSession(
  container: AwilixContainer | null | undefined,
  input: {
    userId: string
    roles: readonly string[] | null | undefined
    tenantId?: string | null
    orgId?: string | null
  },
): Promise<boolean> {
  if (isStaffAccount(input.roles)) return true
  if (!container) return false
  const rule = await linkedSessionRule(container, input.userId, {
    tenantId: input.tenantId,
    organizationId: input.orgId,
  })
  return rule.staff
}

/**
 * `isStaffSession` for the signed-in user of a page: the layouts mount the activity reporter with it. When the linked
 * rule cannot be read the reporter is mounted anyway — harmless, the activity route leaves a member session alone.
 */
export async function isStaffSessionForAuth(auth: AuthContext): Promise<boolean> {
  if (!auth || auth.isApiKey || !auth.sub) return false
  if (isStaffAccount(auth.roles)) return true
  try {
    return await isStaffSession(await createRequestContainer(), {
      userId: auth.sub,
      roles: auth.roles,
      tenantId: auth.tenantId,
      orgId: auth.orgId,
    })
  } catch {
    return true
  }
}

/**
 * Narrows a new session to the staff idle timeout when the session is a staff one (`isStaffSession`). Returns whether
 * it did. The session must belong to `userId`.
 */
export async function limitStaffSessionAtSignIn(
  em: EntityManager,
  input: {
    sessionId: string
    userId: string
    roles: readonly string[]
    now?: Date
    /** With the container and the session's club the linked club accounts count too (BR-GA7). */
    container?: AwilixContainer
    tenantId?: string | null
    orgId?: string | null
  },
): Promise<boolean> {
  if (!(await isStaffSession(input.container, input))) return false
  const now = input.now ?? new Date()
  const expiresAt = staffSessionExpiry({ createdAt: now, now, idleMinutes: staffIdleMinutes() })
  await em.nativeUpdate(Session, { id: input.sessionId, user: input.userId, deletedAt: null }, { expiresAt })
  return true
}

/** The new expiry of a staff session created at `createdAt`, for activity at `now`. */
export function staffSessionExpiryAt(createdAt: Date, now: Date): Date {
  return staffSessionExpiry({ createdAt, now, idleMinutes: staffIdleMinutes() })
}

export type StaffActivityResult =
  | { staff: false; expiresAt: null; idleTimeoutSeconds: null }
  | { staff: true; expiresAt: string; idleTimeoutSeconds: number }

const MEMBER_RESULT: StaffActivityResult = { staff: false, expiresAt: null, idleTimeoutSeconds: null }

/**
 * Records activity of the caller's own session: a staff session moves its expiry to the idle timeout after now (never
 * past 8 hours after sign-in); a member session, an API key or a token without a session is left alone. Null when
 * the session is gone or expired (the caller answers 401).
 */
export async function recordStaffActivity(
  em: EntityManager,
  auth: NonNullable<AuthContext>,
  now: Date = new Date(),
  container?: AwilixContainer,
): Promise<StaffActivityResult | null> {
  const sessionId = typeof auth.sid === 'string' ? auth.sid : null
  if (auth.isApiKey || !sessionId) return MEMBER_RESULT
  const staff = await isStaffSession(container, {
    userId: auth.sub,
    roles: auth.roles,
    tenantId: auth.tenantId,
    orgId: auth.orgId,
  })
  if (!staff) return MEMBER_RESULT
  const session = await findOneWithDecryption(em, Session, { id: sessionId, user: auth.sub, deletedAt: null })
  if (!session || session.expiresAt.getTime() <= now.getTime()) return null
  const expiresAt = staffSessionExpiryAt(session.createdAt, now)
  await em.nativeUpdate(Session, { id: sessionId, user: auth.sub, deletedAt: null }, { expiresAt, lastUsedAt: now })
  return { staff: true, expiresAt: expiresAt.toISOString(), idleTimeoutSeconds: staffIdleMinutes() * 60 }
}

/** `recordStaffActivity` in a request container of its own (the activity route). */
export async function recordStaffActivityForRequest(
  auth: NonNullable<AuthContext>,
): Promise<StaffActivityResult | null> {
  const container = await createRequestContainer()
  return recordStaffActivity(container.resolve<EntityManager>('em').fork(), auth, new Date(), container)
}
