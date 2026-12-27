'use client'
// `/club/duties/fairness` — "Sprawiedliwość" (volunteer duty spec S-D4, REQ-VD15, J-VD05, Q-VD07; phase 4, #1129): the
// families of a section the caller coordinates with their duties done, upcoming, swapped and released in a period (the
// current season unless the coordinator picks a from–to), fewest done first, families with none included — so the
// coordinator sees who has not helped yet. A stacked list on the phone, one row per family; a sort control switches to
// alphabetical order. Only for `duties.coordinate`: the page checks the feature and the club switch before its first
// duties read, and says the view is for the coordinator only (no public ranking, D51).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { FEATURE_CHECK_RETRIES, MemberSkeleton, StatusTag } from '@vereino/ui'
import {
  DUTIES_COORDINATE_FEATURE,
  DUTIES_FAIRNESS_QUERY_KEY,
  DUTIES_FEATURE_QUERY_KEY,
  DUTIES_HREF,
  DUTIES_STATUS_QUERY_KEY,
  dutiesEnabled,
  fetchFairness,
  holdsFeature,
  type FairnessFamily,
  type FairnessFilter,
} from '../duties-client'
import { periodOf } from '../../lib/season'
import { CARD_CLASS } from '../slot-parts'
import { DutiesClubFrame } from './DutiesClubFrame'

const FIELD_CLASS =
  'border-input bg-background focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'

type SortOrder = 'done' | 'name'

const COUNT_KEYS = ['done', 'upcoming', 'swapped', 'released'] as const

function sorted(items: readonly FairnessFamily[], order: SortOrder, locale: string): FairnessFamily[] {
  // The route already answers fewest done first; the alphabetical order is the coordinator's other view.
  if (order === 'done') return [...items]
  return [...items].sort((a, b) => a.familyLabel.localeCompare(b.familyLabel, locale))
}

function Fairness() {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const granted = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_COORDINATE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_COORDINATE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const enabled = useQuery({
    queryKey: [DUTIES_STATUS_QUERY_KEY],
    queryFn: dutiesEnabled,
    enabled: granted.data === true,
    retry: false,
  })
  const [filter, setFilter] = React.useState<FairnessFilter>({ sectionId: null, from: null, to: null })
  const [draft, setDraft] = React.useState<{ from: string; to: string } | null>(null)
  const [order, setOrder] = React.useState<SortOrder>('done')
  const view = useQuery({
    queryKey: [DUTIES_FAIRNESS_QUERY_KEY, filter],
    queryFn: () => fetchFairness(filter),
    enabled: granted.data === true && enabled.data === true,
    retry: false,
    placeholderData: (previous) => previous,
  })
  // A period the route would refuse (one bound, the end first, over 400 days) is caught here, before any read.
  const [periodError, setPeriodError] = React.useState(false)

  if (granted.isLoading || (granted.data === true && enabled.isLoading)) {
    return <MemberSkeleton shape="rows" label={t('duties.fairness.loading')} />
  }
  if (granted.data !== true) {
    return (
      <p className="text-muted-foreground max-w-prose text-sm" data-testid="duties-fairness-denied">
        {t('duties.fairness.denied')}
      </p>
    )
  }
  if (enabled.data !== true) {
    return (
      <p className="text-muted-foreground max-w-prose text-sm" data-testid="duties-page-off">
        {t('duties.my.off')}
      </p>
    )
  }

  const outcome = view.data
  const loaded = outcome?.ok ? outcome.view : null
  const period = draft ?? (loaded ? { from: loaded.period.from, to: loaded.period.to } : { from: '', to: '' })

  let body: React.ReactNode
  if (view.isLoading) body = <MemberSkeleton shape="rows" label={t('duties.fairness.loading')} />
  else if (!outcome || !outcome.ok) {
    body = (
      <section className={CARD_CLASS} data-testid="duties-fairness-error">
        <p className="text-sm">{outcome?.message ?? t('duties.fairness.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void view.refetch()}>
          {t('duties.club.retry')}
        </Button>
      </section>
    )
  } else if (outcome.view.sections.length === 0) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="duties-fairness-no-sections">
        {t('duties.templates.noSections')}
      </p>
    )
  } else if (outcome.view.items.length === 0) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="duties-fairness-empty">
        {t('duties.fairness.empty')}
      </p>
    )
  } else {
    body = (
      <ul className="flex flex-col gap-2" aria-label={t('duties.fairness.families')} data-testid="duties-fairness-list">
        {sorted(outcome.view.items, order, locale).map((family, index) => {
          const titleId = `${id}-family-${String(index)}`
          const none = COUNT_KEYS.every((key) => family[key] === 0)
          return (
            <li
              key={`${family.familyLabel}-${family.members.join('|')}`}
              className={CARD_CLASS}
              data-testid="duties-fairness-family"
              data-done={family.done}
              aria-labelledby={titleId}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span id={titleId} className="font-medium">
                  {family.familyLabel}
                </span>
                {none ? (
                  <span data-testid="duties-fairness-none">
                    <StatusTag status="neutral">{t('duties.fairness.none')}</StatusTag>
                  </span>
                ) : null}
              </div>
              <p className="text-muted-foreground text-sm break-words">{family.members.join(', ')}</p>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
                {COUNT_KEYS.map((key) => (
                  <div key={key} className="flex items-baseline justify-between gap-2 sm:flex-col sm:justify-start">
                    <dt className="text-muted-foreground">{t(`duties.fairness.counts.${key}`)}</dt>
                    <dd className="font-medium tabular-nums" data-testid={`duties-fairness-${key}`}>
                      {family[key]}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('duties.fairness.title')}</h1>
        <Link
          href={DUTIES_HREF}
          className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
        >
          {t('duties.my.title')}
        </Link>
      </div>
      <p className="text-muted-foreground max-w-prose text-sm">{t('duties.fairness.lead')}</p>
      <form
        className="flex flex-col gap-3"
        aria-label={t('duties.fairness.filters')}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (!periodOf(period.from, period.from, period.to)) {
            setPeriodError(true)
            return
          }
          setPeriodError(false)
          setFilter((current) => ({ ...current, from: period.from, to: period.to }))
        }}
      >
        {loaded && loaded.sections.length > 1 ? (
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-section`}>{t('duties.templates.form.section')}</Label>
            <select
              id={`${id}-section`}
              className={FIELD_CLASS}
              value={loaded.sectionId ?? ''}
              data-testid="duties-fairness-section"
              onChange={(event) => {
                setFilter((current) => ({ ...current, sectionId: event.target.value || null }))
              }}
            >
              {loaded.sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.name}
                </option>
              ))}
            </select>
          </div>
        ) : loaded && loaded.sections.length === 1 ? (
          <p className="text-sm">{t('duties.fairness.section', { name: loaded.sections[0]?.name ?? '' })}</p>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-from`}>{t('duties.fairness.from')}</Label>
            <input
              id={`${id}-from`}
              type="date"
              className={FIELD_CLASS}
              value={period.from}
              aria-invalid={periodError ? true : undefined}
              aria-describedby={periodError ? `${id}-period-error` : undefined}
              data-testid="duties-fairness-from"
              onChange={(event) => {
                setDraft({ ...period, from: event.target.value })
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-to`}>{t('duties.fairness.to')}</Label>
            <input
              id={`${id}-to`}
              type="date"
              className={FIELD_CLASS}
              value={period.to}
              aria-invalid={periodError ? true : undefined}
              aria-describedby={periodError ? `${id}-period-error` : undefined}
              data-testid="duties-fairness-to"
              onChange={(event) => {
                setDraft({ ...period, to: event.target.value })
              }}
            />
          </div>
        </div>
        {periodError ? (
          <p
            id={`${id}-period-error`}
            className="text-destructive text-sm"
            role="alert"
            data-testid="duties-fairness-period-error"
          >
            {t('duties.errors.duties_period_invalid')}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="min-h-11" data-testid="duties-fairness-apply" disabled={view.isFetching}>
            {t('duties.fairness.apply')}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            data-testid="duties-fairness-season"
            disabled={view.isFetching}
            onClick={() => {
              setDraft(null)
              setPeriodError(false)
              setFilter((current) => ({ ...current, from: null, to: null }))
            }}
          >
            {t('duties.fairness.season')}
          </Button>
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">{t('duties.fairness.sort')}</legend>
          {(['done', 'name'] as const).map((value) => (
            <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-sort`}
                className="size-5"
                value={value}
                checked={order === value}
                data-testid={`duties-fairness-sort-${value}`}
                onChange={() => {
                  setOrder(value)
                }}
              />
              {t(`duties.fairness.sortBy.${value}`)}
            </label>
          ))}
        </fieldset>
      </form>
      {body}
    </div>
  )
}

export function ClubFairnessPage() {
  return <DutiesClubFrame>{() => <Fairness />}</DutiesClubFrame>
}
