'use client'
// `/p/[clubSlug]/sections/[sectionSlug]` — the public section page (club spec UI table and mock-up, J-008, DD-28,
// DD-29, REQ-025; #29): the section's name and effective logo and the blocks the club publishes — description,
// conditions, materials (file links with name and format) and contact, and the classes: a card per public group with
// its schedule and instructors from the `groups` and `activities` providers (#91; `PublicClasses`). Each card's fee
// and sibling discount come from `payments.publicPrices` (#112); without public groups the classes area says that no classes are published.
// A breadcrumb "Club › Sections › {name}" leads back to the club page (E06-S07, #89).
// The spot `vereino:public:section:actions` (context `{ clubSlug, sectionSlug, placement }`) renders once under the
// section's header and once after the classes: `enrolment` puts its "Apply" button there (sign-up form spec P-J1, #799).
// The conditions show as an information notice "Participation requirements" above the classes (mock-up P-02, #1553).
// Headings: h1 section, h2 blocks. States: loading, error with retry, 404 with a link back to the club page (#263) and
// "the club does not publish a page".
import type * as React from 'react'
import Link from 'next/link'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, VocabularyScope } from '@vereino/ui'
import { PublicClasses } from './PublicClasses'
import { LogoMark, PublicFrame, PublicNotice } from './PublicFrame'
import { phoneHref } from '../../lib/public-page'
import {
  clubHref,
  formatFileSize,
  formatLabel,
  usePublicSection,
  type PublicLoad,
  type PublicSectionPage,
} from './public-client'

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby={`public-block-${id}`} data-testid={`public-block-${id}`}>
      <h2 id={`public-block-${id}`} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** The next step under an empty list (REQ-N15). */
const EMPTY_ACTION_CLASS = 'inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-6'

/** The section's actions from other modules (the "Apply" button of `enrolment`, P-J1 #799). */
function SectionActions({ page, placement }: { page: PublicSectionPage; placement: 'header' | 'footer' }) {
  return (
    <InjectionSpot
      spotId="vereino:public:section:actions"
      context={{ clubSlug: page.club.slug, sectionSlug: page.section.slug, placement }}
    />
  )
}

/** "Club › Sections › {name}" (E06-S07, #89): the way back to the club page and to its section tiles. */
function Breadcrumb({ page }: { page: PublicSectionPage }) {
  const t = useT()
  const { club, section } = page
  const link =
    'text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center underline-offset-4 hover:underline sm:min-h-6'
  return (
    <nav aria-label={t('club_core.public.breadcrumb.label')} data-testid="public-breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-2 text-sm">
        <li>
          <Link href={clubHref(club.slug)} className={link} data-testid="public-breadcrumb-club">
            {club.name}
          </Link>
        </li>
        <li className="flex items-center gap-x-2">
          <span aria-hidden="true" className="text-muted-foreground">
            ›
          </span>
          <Link href={`${clubHref(club.slug)}#sections`} className={link} data-testid="public-breadcrumb-sections">
            {t('club_core.public.sections.title')}
          </Link>
        </li>
        <li className="flex items-center gap-x-2">
          <span aria-hidden="true" className="text-muted-foreground">
            ›
          </span>
          <span aria-current="page" className="text-foreground font-medium">
            {section.name}
          </span>
        </li>
      </ol>
    </nav>
  )
}

function SectionBody({ page }: { page: PublicSectionPage }) {
  const t = useT()
  const locale = useLocale()
  const { club, section, blocks } = page
  const contact = blocks.contact
  return (
    <>
      <Breadcrumb page={page} />
      <section
        className="bg-club-accent text-club-accent-foreground flex items-start gap-4 rounded-lg p-4"
        aria-labelledby="public-section-title"
        data-testid="public-hero"
      >
        <LogoMark logo={section.logo} size="lg" onAccent />
        <div className="flex flex-col gap-2">
          <h1 id="public-section-title" className="text-2xl font-semibold" data-testid="public-section-name">
            {section.name}
          </h1>
          {blocks.description ? (
            <p className="max-w-prose whitespace-pre-line" data-testid="public-block-description">
              {blocks.description.text}
            </p>
          ) : null}
        </div>
      </section>
      <SectionActions page={page} placement="header" />
      {blocks.conditions ? (
        <section aria-labelledby="public-block-conditions" data-testid="public-block-conditions">
          <Alert style="light" status="information">
            <h2 id="public-block-conditions" className="mb-1 text-sm leading-5 font-semibold">
              {t('club_core.public.conditions.title')}
            </h2>
            <AlertDescription className="max-w-prose whitespace-pre-line">{blocks.conditions.text}</AlertDescription>
          </Alert>
        </section>
      ) : null}
      <Block id="classes" title={t('club_core.public.classes.title')}>
        {/* The cards name the section's instructors in the section's words (REQ-SV08, #1683). */}
        <VocabularyScope vocabulary={section.vocabulary ?? null}>
          <PublicClasses
            groups={blocks.groups}
            schedule={blocks.schedule}
            prices={blocks.prices}
            emptyAction={
              contact ? (
                <a href="#public-block-contact" className={EMPTY_ACTION_CLASS}>
                  {t('club_core.public.askSection')}
                </a>
              ) : (
                <Link href={`${clubHref(club.slug)}#sections`} className={EMPTY_ACTION_CLASS}>
                  {t('club_core.public.events.seeSections')}
                </Link>
              )
            }
          />
        </VocabularyScope>
      </Block>
      <SectionActions page={page} placement="footer" />
      {blocks.materials ? (
        <Block id="materials" title={t('club_core.public.materials.title')}>
          <ul className="flex flex-col gap-2">
            {blocks.materials.items.map((material) => (
              <li key={material.id}>
                <a
                  href={material.url}
                  className="inline-flex min-h-11 items-center gap-2 underline underline-offset-4"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('club_core.public.materials.link', {
                    title: material.title,
                    format: formatLabel(material.mimeType),
                    size: formatFileSize(material.fileSize, locale),
                  })}
                </a>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {contact ? (
        <Block id="contact" title={t('club_core.public.contact.title')}>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-3">
            {contact.name ? (
              <>
                <dt className="text-muted-foreground">{t('club_core.public.contact.name')}</dt>
                <dd className="sm:col-span-2">{contact.name}</dd>
              </>
            ) : null}
            {contact.email ? (
              <>
                <dt className="text-muted-foreground">{t('club_core.public.contact.email')}</dt>
                <dd className="sm:col-span-2">
                  <a className="underline underline-offset-4" href={`mailto:${contact.email}`}>
                    {contact.email}
                  </a>
                </dd>
              </>
            ) : null}
            {contact.phone ? (
              <>
                <dt className="text-muted-foreground">{t('club_core.public.contact.phone')}</dt>
                <dd className="sm:col-span-2">
                  <a className="underline underline-offset-4" href={phoneHref(contact.phone)}>
                    {contact.phone}
                  </a>
                </dd>
              </>
            ) : null}
          </dl>
        </Block>
      ) : null}
    </>
  )
}

/** `initial`: the state the server already read (#487), so the page's HTML holds its content without JavaScript. */
export function PublicSectionView({
  clubSlug,
  sectionSlug,
  initial,
}: {
  clubSlug: string
  sectionSlug: string
  initial?: PublicLoad<PublicSectionPage>
}) {
  const t = useT()
  const query = usePublicSection(clubSlug, sectionSlug, !initial)
  const load = initial ?? query.data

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
          title={t('club_core.public.sectionNotFound.title')}
          message={t('club_core.public.sectionNotFound.message')}
          testId="public-not-found"
          action={
            <Link
              href={clubHref(clubSlug)}
              className="inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-6"
              data-testid="public-club-page-link"
            >
              {t('club_core.public.clubPage')}
            </Link>
          }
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
  return (
    <PublicFrame club={load.page.club}>
      <SectionBody page={load.page} />
    </PublicFrame>
  )
}
