'use client'
// `/p/[clubSlug]` — the public club page (club spec UI table, J-008, REQ-025; #29): the club's name, logo and
// description, its contact with the `contact` block, a tile for each public section with the section's effective
// logo, short description and one line of facts (#1449): the age span, the training days and the lowest fee of its
// public groups (`sectionTileFacts` over the `finder` block, each only while the club publishes its source) and the
// number of public groups (`groups.publicCatalog`, #89); and a "Facilities" link to the
// club's public facility calendars when the club publishes them (`facilities.publicPlaces`, P-01 → P-03, #124). The
// one-off events moved to their own page P-06 (#263). The one "Sign up a child" action (#1447) sits in the hero under
// the club name (on the first screen however long the description) and, on a phone, stays pinned once that button scrolls
// away; it leads to the one open form or to the section list, and is absent while no section takes sign-ups
// (`blocks.signUp`, `enrolment.publicSignUp`). Under the header, the class finder by the child's birth year
// (`?rocznik=`, #1448; `PublicClassFinder`) while the club's `finder` block lists public groups. States: loading, error
// with retry, 404 (nothing about any club) and "the club does not publish a page".
import * as React from 'react'
import Link from 'next/link'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton } from '@vereino/ui'
import { groupAgeLabel, phoneHref, pluralForm, signUpTarget, type PublicTranslate } from '../../lib/public-page'
import { finderBlockOf, sectionTileFacts, type PublicFinderBlock, type SectionAgeSpan } from '../../lib/public-finder'
import { PublicClassFinder } from './PublicClassFinder'
import { LogoMark, PublicFrame, PublicNotice } from './PublicFrame'
import { SignUpHeroAction, SignUpStickyAction } from './PublicSignUpAction'
import {
  formatPublicAmount,
  sectionHref,
  usePublicClub,
  weekdayLabel,
  type PublicClubPage,
  type PublicLoad,
} from './public-client'

/** The tile's age: "Born 2012–2017" for teams with a "U" category, else "Age 4–14" as on the group cards. */
function sectionAgeLabel(t: PublicTranslate, locale: string, span: SectionAgeSpan): string | null {
  if (span.kind === 'age') return groupAgeLabel(t, locale, span.from, span.to)
  if (span.from === null) return t('club_core.public.finder.bornUpTo', { year: span.to })
  if (span.from === span.to) return t('club_core.public.finder.bornIn', { year: span.to })
  return t('club_core.public.finder.bornRange', { from: span.from, to: span.to })
}

/**
 * The one line of facts under a section tile's description (#1449), wrapping on a phone: age, days, the lowest fee and
 * the number of public groups; a fact whose source the club does not publish is left out, and so is an empty line.
 */
function SectionFacts({
  slug,
  finder,
  groupCount,
}: {
  slug: string
  finder: PublicFinderBlock | null
  groupCount: number
}) {
  const t = useT()
  const locale = useLocale()
  const facts = sectionTileFacts(finder, slug)
  const items: { key: string; node: React.ReactNode }[] = []
  const age = facts.age ? sectionAgeLabel(t, locale, facts.age) : null
  if (age) items.push({ key: 'age', node: age })
  if (facts.weekdays.length > 0) {
    items.push({
      key: 'days',
      node: (
        <>
          <span className="sr-only">{t('club_core.public.sections.days')} </span>
          {facts.weekdays.map((day) => weekdayLabel(day, locale)).join(', ')}
        </>
      ),
    })
  }
  if (facts.fee) {
    const fee = t(`club_core.public.classes.feePeriod.${facts.fee.fee.period}`, {
      amount: formatPublicAmount(facts.fee.fee.amount, facts.fee.fee.currency, locale),
    })
    items.push({ key: 'fee', node: facts.fee.several ? t('club_core.public.finder.feeFrom', { fee }) : fee })
  }
  if (groupCount > 0) {
    items.push({
      key: 'groups',
      node: t(`club_core.public.sections.groups.${pluralForm(locale, groupCount)}`, { count: groupCount }),
    })
  }
  if (items.length === 0) return null
  return (
    <span className="text-muted-foreground text-sm font-normal" data-testid={`public-section-${slug}-facts`}>
      {items.map((item, index) => (
        <React.Fragment key={item.key}>
          {index > 0 ? <span aria-hidden="true"> · </span> : null}
          <span className="whitespace-nowrap" data-testid={`public-section-${slug}-${item.key}`}>
            {item.node}
          </span>
        </React.Fragment>
      ))}
    </span>
  )
}

/**
 * `initial`: the state the server already read (#487), so the page's HTML holds its content without JavaScript;
 * `birthYear`: the finder's year from `?rocznik=` (#1448), null without one.
 */
export function PublicClubView({
  clubSlug,
  initial,
  birthYear = null,
}: {
  clubSlug: string
  initial?: PublicLoad<PublicClubPage>
  birthYear?: number | null
}) {
  const t = useT()
  const query = usePublicClub(clubSlug, !initial)
  const load = initial ?? query.data
  const signUpRef = React.useRef<HTMLDivElement>(null)

  if (!load && query.isFetching) {
    return (
      <PublicFrame club={null}>
        <MemberSkeleton shape="rows" label={t('club_core.public.loading')} />
      </PublicFrame>
    )
  }
  if (!load) {
    return (
      <PublicFrame club={null}>
        <ErrorMessage
          label={t('club_core.public.errors.load')}
          action={
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
              {t('club_core.public.actions.retry')}
            </Button>
          }
        />
      </PublicFrame>
    )
  }
  if (load.status === 'not_found') {
    return (
      <PublicFrame club={null}>
        <PublicNotice
          title={t('club_core.public.notFound.title')}
          message={t('club_core.public.notFound.message')}
          testId="public-not-found"
        />
      </PublicFrame>
    )
  }
  if (load.status === 'disabled') {
    return (
      <PublicFrame club={null}>
        <PublicNotice
          title={t('club_core.public.disabled.title')}
          message={t('club_core.public.disabled.message')}
          testId="public-disabled"
        />
      </PublicFrame>
    )
  }

  const { club, sections, blocks } = load.page
  const groupCounts = blocks.groups?.counts ?? {}
  const places = blocks.places
  const finder = finderBlockOf(blocks.finder)
  const signUp = signUpTarget(blocks.signUp)
  return (
    <PublicFrame club={club}>
      {signUp ? <SignUpStickyAction target={signUp} anchorRef={signUpRef} /> : null}
      <section
        className="bg-club-accent text-club-accent-foreground flex items-start gap-4 rounded-lg p-4"
        aria-labelledby="public-club-title"
        data-testid="public-hero"
      >
        <LogoMark logo={club.logo} size="lg" onAccent />
        <div className="flex flex-col gap-2">
          <h1 id="public-club-title" className="text-2xl font-semibold" data-testid="public-club-name">
            {club.name}
          </h1>
          {signUp ? <SignUpHeroAction target={signUp} anchorRef={signUpRef} /> : null}
          {club.description ? (
            <p className="max-w-prose whitespace-pre-line" data-testid="public-club-description">
              {club.description}
            </p>
          ) : null}
        </div>
      </section>
      {finder ? <PublicClassFinder page={load.page} block={finder} birthYear={birthYear} /> : null}
      <section
        id="sections"
        className="flex scroll-mt-20 flex-col gap-3 sm:scroll-mt-4"
        aria-labelledby="public-sections-title"
      >
        <h2 id="public-sections-title" className="text-lg font-semibold">
          {t('club_core.public.sections.title')}
        </h2>
        {sections.length === 0 ? (
          <div className="flex flex-col items-start gap-1" data-testid="public-sections-empty">
            <p className="text-muted-foreground max-w-prose">{t('club_core.public.sections.empty')}</p>
            {club.contact ? (
              <a href="#contact" className="inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-6">
                {t('club_core.public.askClub')}
              </a>
            ) : null}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="public-sections">
            {sections.map((section) => (
              <li key={section.slug}>
                <Link
                  href={sectionHref(club.slug, section.slug)}
                  className="bg-card hover:bg-muted flex min-h-16 items-center gap-3 rounded-lg border p-3 font-medium"
                  data-testid={`public-section-${section.slug}`}
                >
                  <LogoMark logo={section.logo} />
                  <span className="flex min-w-0 flex-col">
                    <span>{section.name}</span>
                    {section.shortDescription ? (
                      <span
                        className="text-muted-foreground text-sm font-normal"
                        data-testid={`public-section-${section.slug}-short`}
                      >
                        {section.shortDescription}
                      </span>
                    ) : null}
                    <SectionFacts slug={section.slug} finder={finder} groupCount={groupCounts[section.slug] ?? 0} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {places ? (
        <section className="flex flex-col gap-3" aria-labelledby="public-places-title">
          <h2 id="public-places-title" className="text-lg font-semibold">
            {t('club_core.public.places.title')}
          </h2>
          <Link
            href={places.path}
            className="bg-card hover:bg-muted flex min-h-16 flex-col justify-center rounded-lg border p-3 font-medium sm:max-w-sm"
            data-testid="public-club-places-link"
          >
            <span>{t('club_core.public.places.title')}</span>
            <span className="text-muted-foreground text-sm font-normal">
              {places.onlineRequests
                ? t('club_core.public.places.checkFreeOnline')
                : t('club_core.public.places.checkFree')}
            </span>
          </Link>
        </section>
      ) : null}
      {club.contact ? (
        <section id="contact" className="flex scroll-mt-4 flex-col gap-2" aria-labelledby="public-club-contact-title">
          <h2 id="public-club-contact-title" className="text-lg font-semibold">
            {t('club_core.public.contact.title')}
          </h2>
          <p data-testid="public-club-contact">
            <a className="underline underline-offset-4" href={phoneHref(club.contact.phone)}>
              {club.contact.phone}
            </a>
          </p>
        </section>
      ) : null}
    </PublicFrame>
  )
}
