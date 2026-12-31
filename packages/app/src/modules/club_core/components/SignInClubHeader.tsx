'use client'
// The club above the sign-in form (navigation spec REQ-N10, DD-N10; M-01, mockup `screenLogin`; E09-S07 #261): the
// club's logo, its name and the tagline, read through the public club page `GET /api/club_core/public/{clubSlug}` —
// name and logo only. A slug from the link that resolves is remembered in the `vereino_club` cookie; a remembered slug
// that no longer resolves is forgotten, whether it came from the cookie or the link names it. While the club loads, a
// placeholder keeps the place; an unknown club, one that does not publish its page and a failed read all show nothing
// here, so the page reads the same as without a club (the platform card below carries Vereino's name).
// In the new app style (spec phase 2, `sign-in` mockup; #2163) the page passes `refresh` and the club stands in a tall
// header in its own colour, with the neutral line drawing, the logo (or its initial) on the header's text colour and the
// name in the display face; `AuthPageHeader` is the shorter header of the reset pages, with a back arrow to `/login`.
// The page decides `refresh` on the server from `VEREINO_STYLE_REFRESH` (the same switch as `html.vr`), so with the
// switch off the markup is exactly the one before.
import * as React from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { ClubAccentRoot, ClubLineArt } from '@vereino/ui'
import { forgetClubCookie, rememberClubCookie, rememberedClub, type SignInClub } from '../lib/sign-in-club'
import { LogoMark } from './public/PublicFrame'
import { usePublicClub } from './public/public-client'

/** Writes a `document.cookie` assignment; `Secure` whenever the page is served over HTTPS. */
function writeCookie(assignment: (secure: boolean) => string): void {
  document.cookie = assignment(window.location.protocol === 'https:')
}

function SignInClubBrand({ club, refresh }: { club: SignInClub; refresh: boolean }) {
  const t = useT()
  const query = usePublicClub(club.slug)
  const load = query.data
  const resolved = load?.status === 'ok' ? load.page.club : null
  const settled = load !== undefined && load.status !== 'ok'

  React.useEffect(() => {
    if (resolved && club.source === 'query') writeCookie((secure) => rememberClubCookie(club.slug, secure))
    if (settled && rememberedClub(document.cookie) === club.slug) writeCookie(forgetClubCookie)
  }, [resolved, settled, club])

  if (query.isPending) {
    const loading = (
      <div
        role="status"
        className={refresh ? 'flex flex-col items-start gap-3' : 'flex flex-col items-center gap-2'}
        data-testid="sign-in-club-loading"
      >
        <span aria-hidden="true" className="bg-muted size-16 animate-pulse rounded-md" />
        <span aria-hidden="true" className="bg-muted h-6 w-40 animate-pulse rounded" />
        <span className="sr-only">{t('vereino.login.clubLoading')}</span>
      </div>
    )
    if (!refresh) return loading
    return <header className="bg-card flex min-h-64 flex-col justify-end px-6 py-7">{loading}</header>
  }
  if (!resolved) return null
  if (!refresh) {
    return (
      <div className="flex flex-col items-center gap-2 text-center" data-testid="sign-in-club">
        <LogoMark logo={resolved.logo} size="lg" />
        <p className="text-xl font-semibold" data-testid="sign-in-club-name">
          {resolved.name}
        </p>
        <p className="text-muted-foreground text-sm" data-testid="sign-in-club-tagline">
          {t('vereino.login.tagline')}
        </p>
      </div>
    )
  }
  return (
    <ClubAccentRoot accent={resolved.accent}>
      <header className="bg-club-accent text-club-accent-foreground relative flex min-h-64 flex-col justify-end overflow-hidden px-6 py-7">
        <ClubLineArt className="absolute inset-0 size-full" />
        <div className="relative flex flex-col items-start gap-3" data-testid="sign-in-club">
          <LogoMark logo={resolved.logo} size="lg" onAccent />
          <p
            className="font-heading text-4xl leading-none font-extrabold tracking-tight break-words"
            data-testid="sign-in-club-name"
          >
            {resolved.name}
          </p>
          <p className="text-base" data-testid="sign-in-club-tagline">
            {t('vereino.login.tagline')}
          </p>
        </div>
      </header>
    </ClubAccentRoot>
  )
}

/** `refresh`: the new app style is on for this page (decided on the server, see above). */
export function SignInClubHeader({ club, refresh = false }: { club: SignInClub | null; refresh?: boolean }) {
  if (!club) return null
  if (refresh) return <SignInClubBrand club={club} refresh />
  return (
    <header className="flex justify-center px-4 pt-8">
      <SignInClubBrand club={club} refresh={false} />
    </header>
  )
}

/**
 * The header of the reset pages in the new app style (spec phase 2, `password-reset` mockup; #2163): the default club
 * colour (the primary pair; the reset pages know no club), the line drawing, a back arrow to the sign-in page with
 * Vereino's name beside it, and the page's one heading in the display face.
 */
export function AuthPageHeader({ title, backLabel, brand }: { title: string; backLabel: string; brand: string }) {
  return (
    <header className="bg-club-accent text-club-accent-foreground relative flex flex-col gap-4 overflow-hidden px-5 pt-4 pb-6">
      <ClubLineArt className="absolute inset-0 size-full" />
      <div className="relative flex min-h-11 items-center gap-2">
        <Link
          href="/login"
          aria-label={backLabel}
          className="focus-visible:focus-indicator -ml-3 inline-flex size-11 items-center justify-center rounded-md"
          data-testid="auth-page-back"
        >
          <ChevronLeft className="size-6" aria-hidden="true" />
        </Link>
        <span className="font-medium">{brand}</span>
      </div>
      <h1 className="font-heading relative text-3xl leading-tight font-extrabold tracking-tight">{title}</h1>
    </header>
  )
}
