import type { Metadata } from 'next'
import ResetWithTokenPage from '@open-mercato/core/modules/auth/frontend/reset/[token]/page'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { LogoMark } from '@/modules/club_core/components/public/PublicFrame'
import { clubBrandForScope, type ClubBrand } from '@/modules/club_core/services/club-brand'
import { requestClub } from '@/modules/club_core/services/request-club'
import { invitedPasswordSetupScope } from '@/modules/foundation'
import { TENANT_HINT_PARAM, passwordSetupTenant } from '@/modules/foundation/lib/password-reset'
import { InvitedPasswordPage } from '@/modules/people/components/club/InvitedPasswordPage'

export const dynamic = 'force-dynamic'

const logger = createLogger('people.invited-password-page')

type ResetTokenRouteProps = {
  params: Promise<{ token: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata(): Promise<Metadata> {
  const { translate } = await resolveTranslations()
  return { title: translate('auth.reset.title', 'Set a new password') }
}

/**
 * The club of an invited person's live password-setup token, or null for any other token or on any failure. The tenant
 * comes from the club address (the approved D-024 host lookup of `requestClub`) or, on `APP_URL`, from the link's
 * `?tenant=` hint; it only narrows the token lookup, and the token must belong to an invited account of that tenant.
 */
async function invitedClub(token: string, hint: unknown): Promise<ClubBrand | null> {
  try {
    const request = await requestClub()
    const tenantId = passwordSetupTenant({
      onClubHost: request.host.kind === 'club',
      hostTenantId: request.hostClub?.tenantId ?? null,
      hint,
    })
    if (!tenantId) return null
    const { bootstrap } = await import('@/bootstrap')
    bootstrap()
    const container = await createRequestContainer()
    const scope = await invitedPasswordSetupScope(container, token, tenantId)
    if (!scope) return null
    return await clubBrandForScope(container, scope)
  } catch (error: unknown) {
    logger.warn('The club of a password-setup link could not be read; the platform page is shown', {
      errorName: error instanceof Error ? error.name : typeof error,
    })
    return null
  }
}

// The password-setup page `/reset/{token}` (#1947), in front of the platform's page that the frontend catch-all
// rendered until now. A live token of an invited account (no password yet) of the club on whose address the page opens
// (or whose tenant the link names on `APP_URL`) gets the club's frame around the form (`InvitedPasswordPage`); every
// other token — an ordinary reset, an unknown, used or expired one, another club's — gets the platform's page exactly as
// before, which names no club. Both send the same `POST /api/auth/reset/confirm`.
export default async function ResetTokenRoutePage({ params, searchParams }: ResetTokenRouteProps) {
  const { token } = await params
  const club = await invitedClub(token, (await searchParams)[TENANT_HINT_PARAM])
  if (!club) return <ResetWithTokenPage params={{ token }} />
  return (
    <InvitedPasswordPage
      token={token}
      club={{ name: club.name, accent: club.accent }}
      logo={<LogoMark logo={club.logo} />}
    />
  )
}
