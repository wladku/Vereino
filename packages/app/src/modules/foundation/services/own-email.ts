// The own login e-mail change of `PUT /api/foundation/profile/email` (S8.5, ENG-Q-12 answered 2026-11-26; #737): the
// current password is checked, then `auth.users.update` runs with the auth context marked as confirmed for the new
// e-mail (`markEmailChangeConfirmed`), the only way past the command interceptor `foundation.email-change-confirmation`.
// A new password given with it goes into the same command (Vereino's password check intercepts it there). Since Open
// Mercato 0.11.0 `auth.users.update` ends every session of the user when the e-mail or the password changes, as the
// platform's profile route does, so the user signs in again and no token is signed here (#1930).
import type { EntityManager } from '@mikro-orm/postgresql'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import type { AuthService } from '@open-mercato/core/modules/auth/services/authService'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { normalizeLoginEmail } from '@vereino/core'
import { foundationErrors } from '../api/errors'
import { markEmailChangeConfirmed } from '../lib/email-change'
import { updateAccount } from './accounts'

export type OwnEmailChange = { email: string; currentPassword: string; password?: string }

/** The outcome: the e-mail now stored and whether the account changed (its sessions then ended). Null when the user is gone. */
export type OwnEmailChangeResult = { email: string; changed: boolean } | null

export async function changeOwnEmail(
  request: Request,
  auth: NonNullable<AuthContext>,
  input: OwnEmailChange,
): Promise<OwnEmailChangeResult> {
  const container = await createRequestContainer()
  const em = container.resolve<EntityManager>('em').fork()
  const scope = { tenantId: auth.tenantId ?? null, organizationId: auth.orgId ?? null }
  const user = await findOneWithDecryption(em, User, { id: auth.sub, deletedAt: null }, undefined, scope)
  if (!user) return null
  const authService = container.resolve<AuthService>('authService')
  if (!(await authService.verifyPassword(user, input.currentPassword))) {
    return await foundationErrors.throw('current_password_invalid')
  }
  const emailChanged = normalizeLoginEmail(input.email) !== normalizeLoginEmail(user.email)
  if (!emailChanged && input.password === undefined) return { email: user.email, changed: false }
  const ctx: CommandRuntimeContext = {
    container,
    auth: markEmailChangeConfirmed(auth, input.email),
    organizationScope: null,
    selectedOrganizationId: auth.orgId ?? null,
    organizationIds: auth.orgId ? [auth.orgId] : null,
    request,
  }
  await updateAccount(ctx, auth.sub, {
    ...(emailChanged ? { email: input.email } : {}),
    ...(input.password !== undefined ? { password: input.password } : {}),
  })
  return { email: emailChanged ? input.email : user.email, changed: true }
}
