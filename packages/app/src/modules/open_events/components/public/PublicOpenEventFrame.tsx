'use client'
// The frame of the public sign-up pages of an open event (open tournaments spec P-OE2…P-OE4; #1112), the same frame as
// the public club pages of `club_core` and the section sign-up pages of `enrolment` (which another module may not import
// at runtime, S4.3): the public header of `@vereino/ui` with the language switcher, the page body and a footer with the
// club name, its rules link and its privacy-policy link (the club's own address, else the default notice). Also a
// notice for a page with nothing to show, and the loading and error states with retry.
import type * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { LanguageSwitcher } from '@open-mercato/ui/frontend/LanguageSwitcher'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { ClubAccentRoot, MemberSkeleton, PublicHeader, privacyPolicyHref } from '@vereino/ui'
import type { PublicOpenEventClub } from './public-client'

const FOOTER_LINK_CLASS = 'text-foreground inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-6'

export const PUBLIC_LINK_CLASS = 'inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-6'

export function PublicOpenEventFrame({
  club,
  children,
}: {
  club: PublicOpenEventClub | null
  children: React.ReactNode
}) {
  const t = useT()
  const pathname = usePathname()
  const privacy = club ? privacyPolicyHref(club.slug, club.links.privacyPolicy) : null
  return (
    <ClubAccentRoot accent={club?.accent} className="bg-background text-foreground min-h-svh">
      <PublicHeader
        club={club}
        title={t('open_events.public.signup.frame.title')}
        labels={{
          nav: t('open_events.public.signup.frame.nav.label'),
          club: t('open_events.public.signup.frame.nav.club'),
          sections: t('open_events.public.signup.frame.nav.sections'),
          facilities: t('open_events.public.signup.frame.nav.facilities'),
          events: t('open_events.public.signup.frame.nav.events'),
          contact: t('open_events.public.signup.frame.nav.contact'),
          signIn: t('open_events.public.signup.frame.nav.signIn'),
        }}
        pathname={pathname}
        Link={Link}
        headerEnd={<LanguageSwitcher />}
      />
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">{children}</main>
      {club && privacy ? (
        <footer className="bg-card border-t" data-testid="public-footer">
          <div className="text-muted-foreground mx-auto flex max-w-3xl flex-col gap-1 px-4 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-foreground font-medium" data-testid="public-footer-club">
              {club.name}
            </span>
            <nav aria-label={t('open_events.public.signup.frame.footer.links')} data-testid="public-footer-links">
              <ul className="flex flex-wrap gap-x-4">
                {club.links.rules ? (
                  <li>
                    <a
                      className={FOOTER_LINK_CLASS}
                      href={club.links.rules}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="public-footer-rules"
                    >
                      {t('open_events.public.signup.frame.footer.rules')}
                    </a>
                  </li>
                ) : null}
                <li>
                  <a
                    className={FOOTER_LINK_CLASS}
                    href={privacy.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="public-footer-privacy"
                    data-source={privacy.source}
                  >
                    {t('open_events.public.signup.frame.footer.privacyPolicy')}
                  </a>
                </li>
              </ul>
            </nav>
          </div>
        </footer>
      ) : null}
    </ClubAccentRoot>
  )
}

/** A page with nothing more to show: a heading, one sentence and an optional way on. */
export function PublicOpenEventNotice({
  title,
  message,
  testId,
  children,
}: {
  title: string
  message: string
  testId: string
  children?: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-3" data-testid={testId} aria-labelledby={`${testId}-title`}>
      <h1 id={`${testId}-title`} className="text-2xl font-semibold">
        {title}
      </h1>
      <p className="text-muted-foreground max-w-prose">{message}</p>
      {children}
    </section>
  )
}

export function PublicOpenEventLoading({ club = null, label }: { club?: PublicOpenEventClub | null; label?: string }) {
  const t = useT()
  return (
    <PublicOpenEventFrame club={club}>
      <MemberSkeleton shape="rows" label={label ?? t('open_events.public.signup.frame.loading')} />
    </PublicOpenEventFrame>
  )
}

export function PublicOpenEventError({
  club = null,
  onRetry,
}: {
  club?: PublicOpenEventClub | null
  onRetry: () => void
}) {
  const t = useT()
  return (
    <PublicOpenEventFrame club={club}>
      <div data-testid="open-event-public-error">
        <ErrorMessage
          label={t('open_events.public.signup.errors.load')}
          action={
            <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
              {t('open_events.public.signup.actions.retry')}
            </Button>
          }
        />
      </div>
    </PublicOpenEventFrame>
  )
}

/** "Too many attempts" with the wait the server named, else a general "later". */
export function tooManyText(
  t: (key: string, params?: Record<string, string | number>) => string,
  retryAfter: number | null,
) {
  return retryAfter === null
    ? t('open_events.public.signup.errors.tooMany')
    : t('open_events.public.signup.errors.tooManyWait', { seconds: retryAfter })
}
