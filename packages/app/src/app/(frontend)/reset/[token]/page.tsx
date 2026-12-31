import type { Metadata } from 'next'
import ResetWithTokenPage from '@open-mercato/core/modules/auth/frontend/reset/[token]/page'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { parseStyleRefresh, styleRefreshCovers } from '@vereino/core'
import { AuthPageHeader } from '@/modules/club_core/components/SignInClubHeader'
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
  // The new app style (spec phase 2, `password-reset` mockup; #2163): the platform page gets the reset pages' header
  // and the `vereino-reset-body` look, the club's page its club header (`InvitedPasswordPage`, logo on the header's
  // text colour). With the switch off both are exactly as before.
  const refresh = styleRefreshCovers(parseStyleRefresh(process.env.VEREINO_STYLE_REFRESH).mode, 'member')
  if (!club) {
    if (!refresh) return <ResetWithTokenPage params={{ token }} />
    const { translate } = await resolveTranslations()
    return (
      <div className="flex min-h-svh flex-col">
        <AuthPageHeader
          title={translate('auth.resetPassword', 'Reset password')}
          backLabel={translate('auth.reset.backToLogin', 'Back to login')}
          brand={translate('auth.login.brandName', 'Vereino')}
        />
        <div className="vereino-reset-body flex flex-1 flex-col">
          <ResetWithTokenPage params={{ token }} />
        </div>
      </div>
    )
  }
  return (
    <InvitedPasswordPage
      token={token}
      club={{ name: club.name, accent: club.accent }}
      logo={<LogoMark logo={club.logo} onAccent={refresh} />}
    />
  )
}
