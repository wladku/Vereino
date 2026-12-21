'use client'
// `/p/[clubSlug]/documents/[versionId]` — the public text of a club document version (participation declarations spec
// *UI* row "Sign-up form", REQ-PD11, Q-PD17, phase 3; #1699): the page a question of the sign-up form links to, opened
// in a new tab, so an applicant without an account reads the whole text before ticking "I have read". It shows the
// title, the kind, the version and its date, a correction's reason, and the club's exact text; never a person. Like
// every public club page it has the public header of `@vereino/ui` and a footer with the club name and its rules and
// privacy-policy links (the frame of `club_core` may not be imported at runtime, S4.3). States: loading, error with
// retry, 404 without detail. Phone first: one column, the text wraps, no sideways scroll.
import type * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { LanguageSwitcher } from '@open-mercato/ui/frontend/LanguageSwitcher'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { ClubAccentRoot, MemberSkeleton, PublicHeader, privacyPolicyHref } from '@vereino/ui'
import { formatDate, kindKey } from '../member/documents-client'
import { PrintBody } from '../print/PrintShell'

type PublicDocumentClub = {
  name: string
  slug: string
  logo: { url: string | null; source: 'section' | 'club' | 'initial'; initial: string }
  contact: { phone: string } | null
  links: { rules: string | null; privacyPolicy: string | null }
  accent: { color: string; foreground: '#000000' | '#ffffff' } | null
  nav: { facilities: boolean; events: boolean }
}

type PublicDocumentPage = {
  club: PublicDocumentClub
  timeZone: string
  version: {
    id: string
    title: string
    kind: string
    number: number
    publishedAt: string
    asksAgain: boolean
    changeReason: string | null
    body: string
    current: boolean
  }
}

type PublicDocumentLoad = { status: 'ok'; page: PublicDocumentPage } | { status: 'not_found' }

/** A guest has no session: a 401 or 403 is never a reason to redirect to the staff sign-in. */
const GUEST_HEADERS = { 'x-om-unauthorized-redirect': '0', 'x-om-forbidden-redirect': '0' }

const FOOTER_LINK_CLASS = 'text-foreground inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-6'

function usePublicDocument(clubSlug: string, versionId: string) {
  return useQuery({
    queryKey: ['club-documents-public-version', clubSlug, versionId],
    queryFn: async (): Promise<PublicDocumentLoad> => {
      const call = await apiCall<PublicDocumentPage>(
        `/api/club_documents/public/${encodeURIComponent(clubSlug)}/versions/${encodeURIComponent(versionId)}`,
        { headers: GUEST_HEADERS },
      )
      if (call.ok && call.result) return { status: 'ok', page: call.result }
      if (call.status === 404) return { status: 'not_found' }
      throw new Error(`[internal] public document request failed with ${String(call.status)}`)
    },
    retry: false,
  })
}

function Frame({ club = null, children }: { club?: PublicDocumentClub | null; children: React.ReactNode }) {
  const t = useT()
  const pathname = usePathname()
  const privacy = club ? privacyPolicyHref(club.slug, club.links.privacyPolicy) : null
  return (
    <ClubAccentRoot accent={club?.accent} className="bg-background text-foreground min-h-svh">
      <PublicHeader
        club={club}
        title={t('club_documents.public.title')}
        labels={{
          nav: t('club_documents.public.nav.label'),
          club: t('club_documents.public.nav.club'),
          sections: t('club_documents.public.nav.sections'),
          facilities: t('club_documents.public.nav.facilities'),
          events: t('club_documents.public.nav.events'),
          contact: t('club_documents.public.nav.contact'),
          signIn: t('club_documents.public.nav.signIn'),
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
            <nav aria-label={t('club_documents.public.footer.links')} data-testid="public-footer-links">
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
                      {t('club_documents.public.footer.rules')}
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
                    {t('club_documents.public.footer.privacyPolicy')}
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

export function PublicDocumentView({ clubSlug, versionId }: { clubSlug: string; versionId: string }) {
  const t = useT()
  const locale = useLocale()
  const query = usePublicDocument(clubSlug, versionId)
  const load = query.data

  if (!load && query.isFetching) {
    return (
      <Frame>
        <MemberSkeleton shape="rows" label={t('club_documents.public.loading')} />
      </Frame>
    )
  }
  if (!load) {
    return (
      <Frame>
        <div data-testid="club-documents-public-error">
          <ErrorMessage
            label={t('club_documents.public.errors.load')}
            action={
              <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
                {t('club_documents.public.actions.retry')}
              </Button>
            }
          />
        </div>
      </Frame>
    )
  }
  if (load.status === 'not_found') {
    return (
      <Frame>
        <section
          className="flex flex-col gap-2"
          aria-labelledby="club-documents-public-not-found-title"
          data-testid="club-documents-public-not-found"
        >
          <h1 id="club-documents-public-not-found-title" className="text-2xl font-semibold">
            {t('club_documents.public.notFound.title')}
          </h1>
          <p className="text-muted-foreground max-w-prose">{t('club_documents.public.notFound.message')}</p>
        </section>
      </Frame>
    )
  }

  const { club, version, timeZone } = load.page
  return (
    <Frame club={club}>
      <article
        className="flex min-w-0 flex-col gap-4"
        aria-labelledby="club-documents-public-title"
        data-testid="club-documents-public-document"
      >
        <header className="flex flex-col gap-1">
          <p className="text-muted-foreground text-sm" data-testid="club-documents-public-kind">
            {t(kindKey(version.kind))}
          </p>
          <h1
            id="club-documents-public-title"
            className="text-2xl font-semibold break-words"
            data-testid="club-documents-public-heading"
          >
            {version.title}
          </h1>
          <p className="text-muted-foreground text-sm" data-testid="club-documents-public-version">
            {t('club_documents.public.version', {
              number: version.number,
              date: formatDate(version.publishedAt, locale, timeZone),
            })}
          </p>
          {version.changeReason ? (
            <p className="text-muted-foreground text-sm" data-testid="club-documents-public-reason">
              {t('club_documents.public.correction', { reason: version.changeReason })}
            </p>
          ) : null}
          {version.current ? null : (
            <p className="text-sm font-medium" role="note" data-testid="club-documents-public-superseded">
              {t('club_documents.public.superseded')}
            </p>
          )}
        </header>
        <div className="max-w-prose text-base">
          <PrintBody body={version.body} testId="club-documents-public-body" />
        </div>
      </article>
    </Frame>
  )
}
