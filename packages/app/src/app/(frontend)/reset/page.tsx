import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import ResetPage from '@open-mercato/core/modules/auth/frontend/reset'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { parseStyleRefresh, styleRefreshCovers } from '@vereino/core'
import { AuthPageHeader } from '@/modules/club_core/components/SignInClubHeader'
import { ResetTenantHint } from '@/modules/foundation/components/ResetTenantHint'
import { TENANT_HINT_PARAM, clubResetRedirect, tenantHintValue } from '@/modules/foundation/lib/password-reset'
import { requestClub } from '@/modules/club_core/services/request-club'

type ResetRouteProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata(): Promise<Metadata> {
  const { translate } = await resolveTranslations()
  return { title: translate('auth.resetPassword', 'Reset password') }
}

// The password reset request page (#1384): the platform page, which stays on `APP_URL` (option (c) of #631). Opened on
// a club's address it moves there with that club's tenant as `?tenant=`; on `APP_URL` a `?tenant=` is remembered
// (`ResetTenantHint`), so the request reaches that club's account (`POST /api/auth/reset`). `/reset/<token>` stays on
// the frontend catch-all.
export default async function ResetRoutePage({ searchParams }: ResetRouteProps) {
  const request = await requestClub()
  if (request.host.kind === 'club') {
    const moved = clubResetRedirect({ appUrl: process.env.APP_URL, hostTenantId: request.hostClub?.tenantId ?? null })
    if (moved) redirect(moved)
  }
  const tenantId = tenantHintValue((await searchParams)[TENANT_HINT_PARAM])
  // The new app style (spec phase 2, `password-reset` mockup; #2163): a header with a back arrow above the platform
  // card, which `html.vr .vereino-reset-body` restyles. With the switch off the page is exactly as before.
  if (!styleRefreshCovers(parseStyleRefresh(process.env.VEREINO_STYLE_REFRESH).mode, 'member')) {
    return (
      <>
        <ResetTenantHint tenantId={tenantId} />
        <ResetPage />
      </>
    )
  }
  const { translate } = await resolveTranslations()
  return (
    <div className="flex min-h-svh flex-col">
      <ResetTenantHint tenantId={tenantId} />
      <AuthPageHeader
        title={translate('auth.resetPassword', 'Reset password')}
        backLabel={translate('auth.reset.backToLogin', 'Back to login')}
        brand={translate('auth.login.brandName', 'Vereino')}
      />
      <div className="vereino-reset-body flex flex-1 flex-col" data-reset-step="request">
        <ResetPage />
      </div>
    </div>
  )
}
