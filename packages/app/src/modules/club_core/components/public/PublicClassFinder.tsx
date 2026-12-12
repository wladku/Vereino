'use client'
// "Find classes for your child" on the public club page P-01 (#1448): the parent picks the child's birth year (a chip
// per year some public group takes; links, so it works without JavaScript and the page's HTML already holds the result
// for `?rocznik=`), and the page lists every matching public group across the public sections — section, group, days
// and hours with the place, the fee "from …" while the club publishes prices, a link to the group on its section page
// and the section's sign-up form while the group takes applications (D-041). A year no group takes shows a plain
// message and the club contact; a year outside the ages of a child (3–17) shows only that message, with no chip. Groups
// without ages match no year, so they are listed apart under "No age limit" once a year is chosen (#1482). Groups and
// ages come from the `finder` block (`enrolment.publicFinder`), judged with the sign-up form's own rule on its
// reference date (`lib/public-finder.ts`).
import * as React from 'react'
import Link from 'next/link'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import { groupAgeLabel } from '../../lib/public-page'
import {
  agelessGroups,
  birthYearHref,
  finderMatches,
  finderYears,
  isChildBirthYear,
  lowestFee,
  type PublicFinderBlock,
  type PublicFinderGroup,
  type PublicFinderMatch,
} from '../../lib/public-finder'
import { clubHref, formatPublicAmount, sectionHref, weekdayLabel, type PublicClubPage } from './public-client'

type Translate = ReturnType<typeof useT>

/** A birth date as "1 September 2017" in the reader's locale. */
function formatBirthDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
}

/** Who the group takes: its birth years (a team with a "U" category) or its ages, as the section page says it. */
function ageLabel(t: Translate, locale: string, group: PublicFinderGroup): string | null {
  const rule = group.fitRule
  if (rule?.kind === 'birth_years') {
    if (rule.from === null) return t('club_core.public.finder.bornUpTo', { year: rule.to })
    if (rule.from === rule.to) return t('club_core.public.finder.bornIn', { year: rule.to })
    return t('club_core.public.finder.bornRange', { from: rule.from, to: rule.to })
  }
  return groupAgeLabel(t, locale, group.ageFrom, group.ageTo)
}

/** A group without ages takes every year: the card shows no "born until/from" line. */
const WHOLE_YEAR: PublicFinderMatch['fit'] = { kind: 'all' }

function FinderCard({
  match,
  clubSlug,
  sectionName,
}: {
  match: PublicFinderMatch
  clubSlug: string
  sectionName: string
}) {
  const t = useT()
  const locale = useLocale()
  const { group, fit } = match
  const age = ageLabel(t, locale, group)
  const fee = lowestFee(group.fees)
  const feeText = fee
    ? t(`club_core.public.classes.feePeriod.${fee.fee.period}`, {
        amount: formatPublicAmount(fee.fee.amount, fee.fee.currency, locale),
      })
    : null
  return (
    <li className="bg-card flex flex-col gap-2 rounded-lg border p-4" data-testid={`public-finder-group-${group.id}`}>
      <div className="flex flex-col gap-0.5">
        <span className="text-muted-foreground text-sm" data-testid="public-finder-group-section">
          {sectionName}
        </span>
        <h3 className="text-base font-semibold">{group.name}</h3>
      </div>
      {age || group.ageCategory ? (
        <div className="flex flex-wrap gap-1">
          {age ? <StatusTag status="info">{age}</StatusTag> : null}
          {group.ageCategory ? (
            <StatusTag status="info">
              {t('club_core.public.classes.category', { category: group.ageCategory })}
            </StatusTag>
          ) : null}
        </div>
      ) : null}
      {fit.kind !== 'all' ? (
        <p className="text-sm" data-testid="public-finder-group-part">
          {t(`club_core.public.finder.part.${fit.kind}`, { date: formatBirthDay(fit.date, locale) })}
        </p>
      ) : null}
      {group.series.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm" aria-label={t('club_core.public.classes.when')}>
          {group.series.map((series, index) => (
            <li key={index} data-testid="public-finder-group-series">
              <span className="font-medium">
                {series.weekdays.map((day) => weekdayLabel(day, locale)).join(', ')} {series.startTime}–{series.endTime}
              </span>
              {series.place ? <span className="text-muted-foreground"> · {series.place}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {fee && feeText ? (
        <p className="text-sm" data-testid="public-finder-group-fee">
          <span className="font-medium">{t('club_core.public.classes.fee')}</span>{' '}
          {fee.several ? t('club_core.public.finder.feeFrom', { fee: feeText }) : feeText}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {group.signUpPath ? (
          <Button asChild className="h-auto min-h-11 max-w-full whitespace-normal">
            <Link href={group.signUpPath} data-testid="public-finder-group-sign-up">
              {t('club_core.public.finder.signUp')}
            </Link>
          </Button>
        ) : null}
        <Link
          href={`${sectionHref(clubSlug, group.sectionSlug)}#group-${group.id}`}
          className="inline-flex min-h-11 items-center underline underline-offset-4"
          data-testid="public-finder-group-link"
        >
          {t('club_core.public.finder.seeGroup', { section: sectionName })}
        </Link>
      </div>
    </li>
  )
}

export function PublicClassFinder({
  page,
  block,
  birthYear,
}: {
  page: PublicClubPage
  block: PublicFinderBlock
  /** The year of `?rocznik=`; null before the parent picks one. */
  birthYear: number | null
}) {
  const t = useT()
  const { club, sections } = page
  const years = finderYears(block, birthYear)
  const matches = birthYear === null ? [] : finderMatches(block, birthYear)
  const ageless = agelessGroups(block)
  // Groups without ages show once a child year is chosen, or at once when no group has ages (no chip to pick).
  const showAgeless =
    ageless.length > 0 && (years.length === 0 || (birthYear !== null && isChildBirthYear(block, birthYear)))
  const sectionNameOf = (slug: string) => sectionNames.get(slug) ?? slug
  const sectionNames = new Map(sections.map((section) => [section.slug, section.name]))
  const base = clubHref(club.slug)
  return (
    <section
      id="finder"
      className="bg-muted/40 flex scroll-mt-4 flex-col gap-3 rounded-lg border p-4"
      aria-labelledby="public-finder-title"
      data-testid="public-finder"
    >
      <h2 id="public-finder-title" className="text-lg font-semibold">
        {t('club_core.public.finder.title')}
      </h2>
      <p id="public-finder-hint" className="text-muted-foreground text-sm">
        {t('club_core.public.finder.hint')}
      </p>
      {years.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-describedby="public-finder-hint" data-testid="public-finder-years">
          {years.map((year) => {
            const chosen = year === birthYear
            return (
              <li key={year}>
                <Link
                  href={birthYearHref(base, year)}
                  scroll={false}
                  // Each chip is a full server render of the club page; prefetching all of them on view costs one
                  // render per chip and visitor (QA on #1470).
                  prefetch={false}
                  aria-current={chosen ? 'true' : undefined}
                  aria-label={t('club_core.public.finder.yearLabel', { year })}
                  className={
                    chosen
                      ? 'bg-club-accent text-club-accent-foreground border-club-accent inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 font-medium'
                      : 'bg-card hover:bg-muted inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4'
                  }
                  data-testid={`public-finder-year-${String(year)}`}
                >
                  {year}
                </Link>
              </li>
            )
          })}
        </ul>
      ) : null}
      {birthYear === null ? null : matches.length === 0 ? (
        <div className="flex flex-col items-start gap-1" role="status" data-testid="public-finder-empty">
          <p className="max-w-prose">{t('club_core.public.finder.empty', { year: birthYear })}</p>
          {club.contact ? (
            <a href="#contact" className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t('club_core.public.askClub')}
            </a>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="font-medium" role="status" data-testid="public-finder-summary">
            {t('club_core.public.finder.found', { year: birthYear })}
          </p>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="public-finder-results">
            {matches.map((match) => (
              <FinderCard
                key={match.group.id}
                match={match}
                clubSlug={club.slug}
                sectionName={sectionNameOf(match.group.sectionSlug)}
              />
            ))}
          </ul>
        </div>
      )}
      {showAgeless ? (
        <div className="flex flex-col gap-2" data-testid="public-finder-ageless">
          <h3 id="public-finder-ageless-title" className="font-medium">
            {t('club_core.public.finder.ageless')}
          </h3>
          <ul
            className="grid grid-cols-1 gap-3 md:grid-cols-2"
            aria-labelledby="public-finder-ageless-title"
            data-testid="public-finder-ageless-results"
          >
            {ageless.map((group) => (
              <FinderCard
                key={group.id}
                match={{ group, fit: WHOLE_YEAR }}
                clubSlug={club.slug}
                sectionName={sectionNameOf(group.sectionSlug)}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
