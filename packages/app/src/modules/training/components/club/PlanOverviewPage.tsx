'use client'
// `/club/training/plan/overview` — the coordinator overview of the season plans (season plan and inspection pack spec
// phase 2: *Coordinator overview*; #2027): one card per team of the coordinated sections (every team for the club
// administrator), each with the current week and the next four, "Planned" or "No plan" and "x of y outlines", and a
// link to the team's plan. States: loading, error with retry, no groups (a caller who coordinates nothing).
import * as React from 'react'
import Link from 'next/link'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberNotFound, MemberSkeleton, StatusTag } from '@vereino/ui'
import { addDays } from '../../lib/plan'
import { PLAN_HREF, planHref, usePlanOverview, weekLabel } from './plan-client'
import { TrainingClubFrame } from './TrainingClubFrame'

function Overview() {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const query = usePlanOverview()
  const overview = query.data?.status === 'ok' ? query.data.data : null

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('training.plan.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('training.plan.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (!overview) {
    body = (
      <MemberNotFound
        title={t('training.plan.notFoundTitle')}
        message={t('training.plan.notFound')}
        data-testid="training-plan-overview-missing"
      />
    )
  } else if (overview.groups.length === 0) {
    body = (
      <p className="text-muted-foreground" data-testid="training-plan-overview-empty">
        {t('training.plan.overview.empty')}
      </p>
    )
  } else {
    body = (
      <ul className="flex flex-col gap-3" data-testid="training-plan-overview-groups">
        {overview.groups.map((group) => (
          <li
            key={group.id}
            className="bg-card flex flex-col gap-2 rounded-lg border p-4"
            data-testid="training-plan-overview-group"
            data-group-id={group.id}
          >
            <Link
              href={planHref(group.id)}
              className="text-primary inline-flex min-h-11 items-center font-semibold underline"
            >
              {group.name}
            </Link>
            <ul className="flex flex-col gap-1">
              {group.weeks.map((week) => (
                <li
                  key={week.weekStart}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  data-testid="training-plan-overview-week"
                  data-week-start={week.weekStart}
                  data-planned={week.planned ? 'yes' : 'no'}
                >
                  <span>{weekLabel(week.weekStart, addDays(week.weekStart, 6), locale)}</span>
                  <span className="flex flex-wrap gap-2">
                    <StatusTag status={week.planned ? 'success' : 'neutral'}>
                      {t(week.planned ? 'training.plan.overview.planned' : 'training.plan.overview.notPlanned')}
                    </StatusTag>
                    <span data-testid="training-plan-overview-coverage">
                      {t('training.plan.coverage', { covered: week.counts.covered, sessions: week.counts.sessions })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby={`${id}-heading`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id={`${id}-heading`} className="text-xl font-semibold">
          {t('training.plan.overview.title')}
        </h1>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={PLAN_HREF}>{t('training.plan.overview.back')}</Link>
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">{t('training.plan.overview.intro')}</p>
      {body}
    </section>
  )
}

export function PlanOverviewPage() {
  return <TrainingClubFrame>{() => <Overview />}</TrainingClubFrame>
}
