import { Suspense } from 'react'
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import LoginPage from '@open-mercato/core/modules/auth/frontend/login'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { parseStyleRefresh, styleRefreshCovers } from '@vereino/core'
import { SignInClubHeader } from '@/modules/club_core/components/SignInClubHeader'
import { TwaOtherClubLink } from '@/modules/club_core/components/TwaOtherClubLink'
import { CLUB_FINDER_PATH, VEREINO_PRIVACY_PATH } from '@/modules/club_core/lib/store-app'
import { signInTenantRedirect } from '@/modules/club_core/lib/club-host'
import { SIGN_IN_CLUB_COOKIE, signInClub, type SignInClub } from '@/modules/club_core/lib/sign-in-club'
import { requestClub } from '@/modules/club_core/services/request-club'

type LoginRouteProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// The sign-in page (M-01; navigation spec REQ-N10, #261) never names the platform: the app catalog overrides its brand
// keys and `public/vereino-mark.svg` (copied into `public/open-mercato.svg`) carries the Vereino mark.
export async function generateMetadata(): Promise<Metadata> {
  const { translate } = await resolveTranslations()
  return { title: { absolute: translate('auth.login.brandName', 'Vereino') } }
}

export default async function LoginRoutePage({ searchParams }: LoginRouteProps) {
  const query = await searchParams
  // On a club's address (many clubs spec phase 3, #631) the form signs in to that club's tenant, and the club above the
  // form is the host's; elsewhere it comes from `?club=` (the public header's "Sign in" link) or the remembered-club
  // cookie, as on a one-club instance.
  const request = await requestClub()
  const tenantRedirect = signInTenantRedirect({ host: request.host, hostClub: request.hostClub, query })
  if (tenantRedirect) redirect(tenantRedirect)
  const club: SignInClub | null =
    request.host.kind === 'club'
      ? { slug: request.host.slug, source: 'host' }
      : signInClub(query.club, (await cookies()).get(SIGN_IN_CLUB_COOKIE)?.value)
  // Below the form: Vereino's privacy policy (Google Play spec REQ-GP05) and, inside the store app on a club's sign-in
  // page, the club finder on the instance's address (REQ-GP11, #1191).
  const { t } = await resolveTranslations()
  const appUrl = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '')
  const finderHref = request.host.kind === 'club' && appUrl ? `${appUrl}${CLUB_FINDER_PATH}` : null
  // The new app style (spec phase 2, `sign-in` mockup; #2163): `/login` is a member page, so the switch that puts `vr`
  // on `<html>` for it also gives the club its tall header; the form's look follows `html.vr .vereino-login-body`.
  const refresh = styleRefreshCovers(parseStyleRefresh(process.env.VEREINO_STYLE_REFRESH).mode, 'member')
  return (
    <div className="flex min-h-svh flex-col">
      <SignInClubHeader club={club} refresh={refresh} />
      {/* The platform page fills the rest of the screen instead of a whole screen of its own. */}
      <div className="vereino-login-body flex flex-1 flex-col">
        {/* LoginPage reads query params with useSearchParams; keep this boundary so the client-only params hydrate. */}
        <Suspense fallback={null}>
          <LoginPage />
        </Suspense>
      </div>
      <nav
        aria-label={t('club_core.signIn.linksLabel')}
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 pb-6 text-sm"
      >
        {finderHref ? <TwaOtherClubLink href={finderHref} /> : null}
        <a
          href={`${appUrl}${VEREINO_PRIVACY_PATH}`}
          className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          data-testid="sign-in-vereino-privacy"
        >
          {t('club_core.signIn.vereinoPrivacy')}
        </a>
      </nav>
    </div>
  )
}

export const dynamic = 'force-dynamic'
