// The password reset request narrowed to one club (many clubs spec, *Same e-mail in two clubs*; #1384). The platform
// handler (`@open-mercato/core/modules/auth/api/reset.ts`) resets `authService.requestPasswordReset(email)`, which reads
// the first user with that e-mail in any tenant. This service keeps the platform's steps — a 60-minute token row, the
// `?tenant=` hint on the link, the `auth.password.reset.requested` event, the platform reset e-mail and the
// `auth.password_reset.requested` notification — but chooses the accounts itself: the hinted club's account when it
// has one, else every account of the address, one e-mail each naming its club (owner default on #1384, Q2 (a)). The
// lookups are the platform's own (`findUserByEmailAndTenant`, `findUsersByEmail`, as its sign-in uses them); every
// further read and write runs in the found user's tenant. The caller answers `{ ok: true }` whatever happens here.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { PasswordReset, User } from '@open-mercato/core/modules/auth/data/entities'
import ResetPasswordEmail from '@open-mercato/core/modules/auth/emails/ResetPasswordEmail'
import { emitAuthEvent } from '@open-mercato/core/modules/auth/events'
import { withTenantHintUrl } from '@open-mercato/core/modules/auth/lib/tenantHint'
import { generateAuthToken, hashAuthToken } from '@open-mercato/core/modules/auth/lib/tokenHash'
import notificationTypes from '@open-mercato/core/modules/auth/notifications'
import type { AuthService } from '@open-mercato/core/modules/auth/services/authService'
import { Organization } from '@open-mercato/core/modules/directory/data/entities'
import { buildNotificationFromType } from '@open-mercato/core/modules/notifications/lib/notificationBuilder'
import { resolveNotificationService } from '@open-mercato/core/modules/notifications/lib/notificationService'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { inAppOnly } from '../lib/club-title'
import { resetTargets } from '../lib/password-reset'
import { emailSender } from './email-sender'

const logger = createLogger('foundation').child({ component: 'password-reset' })

/** The platform's reset link lifetime (`AuthService.requestPasswordReset`). */
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000

export type ClubPasswordResetInput = {
  email: string
  /** The club the request is for (`resetTenantHint`), or null when none is known. */
  tenantId: string | null
  /** The absolute reset link with `__token__` in place of the token (`toSecurityEmailUrl(req, '/reset/__token__')`). */
  urlTemplate: string
}

type Translate = Awaited<ReturnType<typeof resolveTranslations>>['translate']

/** The users that get a reset e-mail (`resetTargets`): the hinted club's account, else every account of the address. */
async function resetUsers(container: AwilixContainer, email: string, tenantId: string | null): Promise<User[]> {
  const auth = container.resolve<AuthService>('authService')
  const hinted = tenantId ? await auth.findUserByEmailAndTenant(email, tenantId) : null
  return resetTargets(hinted, hinted ? [] : await auth.findUsersByEmail(email))
}

/** The name of the user's club (its platform organization), or null when it cannot be read. */
async function clubName(em: EntityManager, user: User): Promise<string | null> {
  if (!user.tenantId || !user.organizationId) return null
  const scope = { tenantId: user.tenantId, organizationId: user.organizationId }
  try {
    const organization = await findOneWithDecryption(
      em,
      Organization,
      { id: scope.organizationId, tenant: scope.tenantId, deletedAt: null },
      undefined,
      scope,
    )
    return organization?.name ?? null
  } catch (error: unknown) {
    logger.warn('The club name of a password reset could not be read', { err: error })
    return null
  }
}

/** The platform reset e-mail's copy, naming the club when its name is known. */
function resetCopy(translate: Translate, club: string | null) {
  return {
    subject: club
      ? translate('foundation.passwordReset.subject', 'Reset your password for {club}', { club })
      : translate('auth.email.resetPassword.subject', 'Reset your password'),
    copy: {
      preview: translate('auth.email.resetPassword.preview', 'Reset your password'),
      title: translate('auth.email.resetPassword.title', 'Reset your password'),
      body: club
        ? translate(
            'foundation.passwordReset.body',
            'Click the link below to set a new password for your account at {club}. This link will expire in 60 minutes.',
            { club },
          )
        : translate(
            'auth.email.resetPassword.body',
            'Click the link below to set a new password. This link will expire in 60 minutes.',
          ),
      cta: translate('auth.email.resetPassword.cta', 'Set a new password'),
      hint: translate('auth.email.resetPassword.hint', "If you didn't request this, you can safely ignore this email."),
    },
  }
}

/** One account's reset: the token row, the event, the e-mail and the in-app notification, as the platform sends them. */
async function resetOne(
  container: AwilixContainer,
  em: EntityManager,
  translate: Translate,
  user: User,
  urlTemplate: string,
): Promise<void> {
  const rawToken = generateAuthToken()
  await em
    .persist(
      em.create(PasswordReset, {
        user: em.getReference(User, user.id),
        token: hashAuthToken(rawToken),
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        createdAt: new Date(),
      }),
    )
    .flush()
  const tenantId = user.tenantId ?? null
  const organizationId = user.organizationId ?? null
  const resetUrl = withTenantHintUrl(urlTemplate.replace('__token__', rawToken), tenantId)
  void emitAuthEvent(
    'auth.password.reset.requested',
    { id: user.id, tenantId, organizationId, at: new Date().toISOString() },
    { persistent: true },
  ).catch(() => undefined)
  const { subject, copy } = resetCopy(translate, await clubName(em, user))
  try {
    await emailSender(container).send({
      to: user.email,
      subject,
      // Called, not `createElement`-ed, as the platform reset route does: the e-mail capture of test mode and the link
      // extraction read the expanded tree.
      react: ResetPasswordEmail({ resetUrl, copy }),
      tenantId: tenantId ?? undefined,
      organizationId,
    })
  } catch (error: unknown) {
    logger.error('Failed to send reset email', { err: error })
  }
  if (!tenantId) return
  try {
    const typeDef = notificationTypes.find((type) => type.type === 'auth.password_reset.requested')
    if (!typeDef) return
    // In-app only (`inAppOnly`, #2030, as #1977 for the club notices): a stored override of the type's channels
    // (`PATCH /api/notifications/types`) must not make the platform e-mail this notice next to the reset e-mail above.
    await resolveNotificationService(container).create(
      inAppOnly(
        buildNotificationFromType(typeDef, {
          recipientUserId: user.id,
          sourceEntityType: 'auth:user',
          sourceEntityId: user.id,
        }),
      ),
      { tenantId, organizationId },
    )
  } catch (error: unknown) {
    logger.error('Failed to create notification', { err: error })
  }
}

/** Sends the reset e-mails of one request (see the file header); never reveals whether any account exists. */
export async function requestClubPasswordReset(
  container: AwilixContainer,
  input: ClubPasswordResetInput,
): Promise<void> {
  const users = await resetUsers(container, input.email, input.tenantId)
  if (users.length === 0) return
  const em = container.resolve<EntityManager>('em').fork()
  const { translate } = await resolveTranslations()
  for (const user of users) {
    // One account's failure never stops the others, nor changes the uniform answer.
    try {
      await resetOne(container, em, translate, user, input.urlTemplate)
    } catch (error: unknown) {
      logger.error('Failed to start a password reset', { err: error })
    }
  }
}
