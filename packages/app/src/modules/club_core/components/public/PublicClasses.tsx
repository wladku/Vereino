'use client'
// The provider blocks of the public pages (club spec DD-28, DD-29, README P-01 and P-02, mock-up `screenSectionPage`;
// #91): on a section page, a card per public group (`groups.publicCatalog`) with its age and level, description,
// regular days and times with the place and its next sessions (`activities.publicSchedule`, a cancelled one struck
// through and labelled), requirements and instructors — "First L." with consent, else "Section coach" (team) or
// "Section instructor" (class group) — and the membership fee with the sibling discount (`payments.publicPrices`, #112,
// mock-up "Membership fee: 120 zł / month · siblings −30%"); a team names its age category (#263). The club's one-off
// events have their own page P-06 (`PublicEventsView.tsx`). Only what the API sends is shown: a block the club switched
// off never reaches the browser. Dates are formatted in the reader's locale; they are already club-zone dates. A card
// names its level from the club's level dictionary, and once the cards have two levels or more the page filters them
// by level (any-discipline spec REQ-AD05, #1502).
import * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  publicFeeText,
  formatPublicDate,
  weekdayLabel,
  type PublicGroupCard,
  type PublicGroupPrices,
  type PublicGroupSchedule,
  type PublicSession,
} from './public-client'
import { cardsAtLevel, groupAgeLabel, publicLevels } from '../../lib/public-page'
import { Button } from '@open-mercato/ui/primitives/button'
import { StatusTag, useVocabularyT } from '@vereino/ui'

type Translate = ReturnType<typeof useT>

function instructorsText(t: Translate, card: PublicGroupCard): string | null {
  if (!card.instructors || card.instructors.length === 0) return null
  const names = card.instructors.map((item) => item.name).filter((name): name is string => Boolean(name))
  if (names.length > 0) return names.join(', ')
  return card.kind === 'team'
    ? t('club_core.public.classes.sectionCoach')
    : t('club_core.public.classes.sectionInstructor')
}

function SessionDate({ session, locale }: { session: PublicSession; locale: string }) {
  const t = useVocabularyT(useT())
  const label = t('club_core.public.classes.sessionTime', {
    date: formatPublicDate(session.date, locale),
    start: session.startTime,
  })
  if (!session.cancelled) return <span>{label}</span>
  return (
    <span className="text-muted-foreground">
      <s>{label}</s> {t('club_core.public.classes.cancelled')}
    </span>
  )
}

function feeText(t: Translate, fee: PublicGroupPrices['fees'][number], locale: string): string {
  const amount = publicFeeText(t, fee, locale)
  if (fee.siblingDiscountPercent === null) return amount
  return `${amount} · ${t('club_core.public.classes.siblingDiscount', { percent: fee.siblingDiscountPercent })}`
}

function GroupCard({
  card,
  schedule,
  prices,
}: {
  card: PublicGroupCard
  schedule: PublicGroupSchedule | undefined
  prices: PublicGroupPrices | undefined
}) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const age = groupAgeLabel(t, locale, card.ageFrom, card.ageTo)
  const instructors = instructorsText(t, card)
  return (
    <li
      id={`group-${card.id}`}
      className="bg-card flex scroll-mt-4 flex-col gap-2 rounded-lg border p-4"
      data-testid={`public-group-${card.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-base font-semibold">{card.name}</h3>
        <div className="flex flex-wrap gap-1">
          {age ? <StatusTag status="info">{age}</StatusTag> : null}
          {card.ageCategory ? (
            <StatusTag status="info">
              {t('club_core.public.classes.category', { category: card.ageCategory })}
            </StatusTag>
          ) : null}
          {card.levelName ? (
            <StatusTag status="neutral" data-testid="public-group-level">
              {card.levelName}
            </StatusTag>
          ) : null}
          {card.level && card.level !== card.levelName ? <StatusTag status="neutral">{card.level}</StatusTag> : null}
        </div>
      </div>
      {card.description ? <p className="text-sm whitespace-pre-line">{card.description}</p> : null}
      {schedule && schedule.series.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm" aria-label={t('club_core.public.classes.when')}>
          {schedule.series.map((series, index) => (
            <li key={index} data-testid="public-group-series">
              <span className="font-medium">
                {series.daily
                  ? t('club_core.public.classes.everyDay', {
                      from: formatPublicDate(series.daily.from, locale),
                      to: formatPublicDate(series.daily.to, locale),
                    })
                  : series.weekdays.map((day) => weekdayLabel(day, locale)).join(', ')}{' '}
                {series.startTime}–{series.endTime}
              </span>
              {series.place ? <span className="text-muted-foreground"> · {series.place}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {schedule && schedule.upcoming.length > 0 ? (
        <div className="text-sm">
          <span className="text-muted-foreground">{t('club_core.public.classes.upcoming')}</span>{' '}
          <ul className="inline" data-testid="public-group-upcoming">
            {schedule.upcoming.map((session, index) => (
              <li key={`${session.date}-${session.startTime}`} className="inline">
                {index > 0 ? ', ' : null}
                <SessionDate session={session} locale={locale} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {card.conditions ? (
        <p className="text-sm whitespace-pre-line">
          <span className="font-medium">{t('club_core.public.classes.requirements')}</span> {card.conditions}
        </p>
      ) : null}
      {prices && prices.fees.length > 0 ? (
        <p className="text-sm" data-testid="public-group-fee">
          <span className="font-medium">{t('club_core.public.classes.fee')}</span>{' '}
          {prices.fees.map((fee) => feeText(t, fee, locale)).join('; ')}
        </p>
      ) : null}
      {instructors ? (
        <p className="text-sm" data-testid="public-group-instructors">
          <span className="font-medium">{t('club_core.public.classes.ledBy')}</span> {instructors}
        </p>
      ) : null}
    </li>
  )
}

/** The level choice above the cards (#1502): "All levels" and one toggle per level; nothing with fewer than two. */
function LevelFilter({
  levels,
  value,
  onChange,
}: {
  levels: string[]
  value: string | null
  onChange: (level: string | null) => void
}) {
  const t = useVocabularyT(useT())
  if (levels.length === 0) return null
  // A level no card has any more shows every card, so "All levels" is the pressed choice then.
  const selected = value !== null && levels.includes(value) ? value : null
  const choices: Array<{ key: string; label: string; level: string | null }> = [
    { key: 'all', label: t('club_core.public.classes.levels.all'), level: null },
    ...levels.map((item) => ({ key: item, label: item, level: item })),
  ]
  return (
    <div
      role="group"
      aria-label={t('club_core.public.classes.levels.label')}
      className="flex flex-wrap gap-2"
      data-testid="public-level-filter"
    >
      {choices.map((choice) => {
        const active = choice.level === selected
        return (
          <Button
            key={choice.key}
            type="button"
            size="sm"
            variant={active ? 'default' : 'outline'}
            aria-pressed={active}
            className="min-h-11"
            onClick={() => {
              onChange(choice.level)
            }}
          >
            {choice.label}
          </Button>
        )
      })}
    </div>
  )
}

/** The classes of a section: its public group cards, or the "nothing published" line. */
export function PublicClasses({
  groups,
  schedule,
  prices,
  emptyAction,
}: {
  groups: { items: PublicGroupCard[] } | undefined
  schedule: { groups: PublicGroupSchedule[] } | undefined
  prices: { groups: PublicGroupPrices[] } | undefined
  /** The next step under "no classes yet" (REQ-N15): the section's contact or the club page. */
  emptyAction?: React.ReactNode
}) {
  const t = useVocabularyT(useT())
  const [level, setLevel] = React.useState<string | null>(null)
  if (!groups || groups.items.length === 0) {
    return (
      <div className="flex flex-col items-start gap-1" data-testid="public-classes-empty">
        <p className="text-muted-foreground max-w-prose">{t('club_core.public.classes.empty')}</p>
        {emptyAction}
      </div>
    )
  }
  const byGroup = new Map((schedule?.groups ?? []).map((item) => [item.groupId, item]))
  const pricesByGroup = new Map((prices?.groups ?? []).map((item) => [item.groupId, item]))
  return (
    <div className="flex flex-col gap-3">
      <LevelFilter levels={publicLevels(groups.items)} value={level} onChange={setLevel} />
      <ul className="flex flex-col gap-3" data-testid="public-groups">
        {cardsAtLevel(groups.items, level).map((card) => (
          <GroupCard key={card.id} card={card} schedule={byGroup.get(card.id)} prices={pricesByGroup.get(card.id)} />
        ))}
      </ul>
    </div>
  )
}
