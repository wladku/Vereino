'use client'
// `/club/training/inspection` — "For an inspection" on the phone (season plan and inspection pack spec, phase 1:
// *Inspection pack of a group and month*, *UI/UX* → Pack; #2026): a group picker and a month stepper, the counts at the
// top ("6 of 8 with an outline", without, cancelled), one card per session (date, time, status, the outline's topic
// linked to it or "No outline", "From the series" for a series outline) and the cancelled sessions apart, then
// "Print / PDF". The group and month live in the address, so the print page and a reload keep them. The copy is a
// list of own sessions and outlines; it claims nothing about what PZPN requires (copy rule). No created or edited
// times (gate answer Q6). States: loading, error with retry, no group, not found, no sessions.
import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberNotFound, MemberSkeleton, StatusTag } from '@vereino/ui'
import { isCalendarMonth, shiftMonth } from '../../lib/coverage'
import { OUTLINES_HREF, outlineHref } from './club-client'
import { inspectionHref, monthLabel, sessionWhen, useInspectionPack } from './inspection-client'
import { ReviewStatusTag } from './ReviewStatusTag'
import { TrainingClubFrame } from './TrainingClubFrame'

const selectClass =
  'border-input bg-background focus-visible:ring-ring min-h-11 rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'

function SessionStatus({ status }: { status: string }) {
  const t = useT()
  if (status === 'cancelled')
    return <StatusTag status="canceled">{t('training.inspection.status.cancelled')}</StatusTag>
  if (status === 'done') return <StatusTag status="success">{t('training.inspection.status.done')}</StatusTag>
  return <StatusTag status="neutral">{t('training.inspection.status.planned')}</StatusTag>
}

function Inspection() {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const router = useRouter()
  const params = useSearchParams()
  const requestedMonth = params.get('month')
  const groupId = params.get('groupId')
  const month = requestedMonth && isCalendarMonth(requestedMonth) ? requestedMonth : null
  const query = useInspectionPack({ groupId, month })
  const pack = query.data?.status === 'ok' ? query.data.pack : null

  const go = (next: { groupId?: string | null; month?: string | null }) => {
    router.replace(
      inspectionHref({
        groupId: next.groupId === undefined ? (pack?.group?.id ?? groupId) : next.groupId,
        month: next.month === undefined ? (pack?.month ?? month) : next.month,
      }),
    )
  }

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('training.inspection.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('training.inspection.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (!pack) {
    body = (
      <MemberNotFound
        title={t('training.inspection.notFoundTitle')}
        message={t('training.inspection.notFound')}
        data-testid="training-inspection-missing"
      />
    )
  } else if (!pack.group) {
    body = (
      <p className="text-muted-foreground" data-testid="training-inspection-no-groups">
        {t('training.inspection.noGroups')}
      </p>
    )
  } else {
    const { counts } = pack
    body = (
      <>
        <dl className="grid grid-cols-3 gap-2" data-testid="training-inspection-counts">
          <div className="bg-card flex flex-col rounded-lg border p-3">
            <dt className="text-muted-foreground text-xs">{t('training.inspection.counts.coveredLabel')}</dt>
            <dd className="font-semibold" data-testid="training-inspection-covered">
              {t('training.inspection.counts.covered', { covered: counts.covered, sessions: counts.sessions })}
            </dd>
          </div>
          <div className="bg-card flex flex-col rounded-lg border p-3">
            <dt className="text-muted-foreground text-xs">{t('training.inspection.counts.missingLabel')}</dt>
            <dd className="font-semibold" data-testid="training-inspection-missing-count">
              {counts.missing}
            </dd>
          </div>
          <div className="bg-card flex flex-col rounded-lg border p-3">
            <dt className="text-muted-foreground text-xs">{t('training.inspection.counts.cancelledLabel')}</dt>
            <dd className="font-semibold" data-testid="training-inspection-cancelled-count">
              {counts.cancelled}
            </dd>
          </div>
        </dl>
        {pack.rows.length === 0 && pack.cancelled.length === 0 ? (
          <p className="text-muted-foreground" data-testid="training-inspection-empty">
            {t('training.inspection.empty')}
          </p>
        ) : null}
        {pack.rows.length > 0 ? (
          <ul className="flex flex-col gap-3" data-testid="training-inspection-sessions">
            {pack.rows.map(({ session, outline }) => (
              <li
                key={session.id}
                className="bg-card flex flex-col gap-2 rounded-lg border p-4"
                data-testid="training-inspection-session"
                data-covered={outline ? outline.source : 'none'}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{sessionWhen(session, locale)}</span>
                  <SessionStatus status={session.status} />
                </div>
                {session.activityName ? (
                  <span className="text-muted-foreground text-sm">{session.activityName}</span>
                ) : null}
                {outline ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={outlineHref(outline.id)}
                      className="text-primary inline-flex min-h-11 items-center underline"
                      data-testid="training-inspection-outline"
                    >
                      {outline.topic}
                    </Link>
                    {outline.source === 'series' ? (
                      <StatusTag status="info" data-testid="training-inspection-series">
                        {t('training.inspection.fromSeries')}
                      </StatusTag>
                    ) : null}
                    {outline.reviewStatus ? (
                      <ReviewStatusTag status={outline.reviewStatus} testId="training-inspection-review" />
                    ) : null}
                  </div>
                ) : (
                  <StatusTag status="warning" data-testid="training-inspection-no-outline">
                    {t('training.inspection.noOutline')}
                  </StatusTag>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {pack.cancelled.length > 0 ? (
          <section className="flex flex-col gap-2" aria-labelledby={`${id}-cancelled`}>
            <h2 id={`${id}-cancelled`} className="font-semibold">
              {t('training.inspection.cancelledTitle')}
            </h2>
            <ul className="flex flex-col gap-2" data-testid="training-inspection-cancelled">
              {pack.cancelled.map((session) => (
                <li
                  key={session.id}
                  className="bg-card text-muted-foreground flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                  data-testid="training-inspection-cancelled-session"
                >
                  <span>{sessionWhen(session, locale)}</span>
                  <SessionStatus status={session.status} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </>
    )
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby={`${id}-heading`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id={`${id}-heading`} className="text-xl font-semibold">
          {t('training.inspection.title')}
        </h1>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={OUTLINES_HREF}>{t('training.inspection.back')}</Link>
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">{t('training.inspection.intro')}</p>
      {pack?.group ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-group`}>{t('training.inspection.group')}</Label>
            <select
              id={`${id}-group`}
              className={selectClass}
              value={pack.group.id}
              onChange={(event) => {
                go({ groupId: event.target.value })
              }}
              data-testid="training-inspection-group"
            >
              {pack.groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <span id={`${id}-month`} className="text-sm font-medium">
              {t('training.inspection.month')}
            </span>
            <div role="group" aria-labelledby={`${id}-month`} className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  go({ month: shiftMonth(pack.month, -1) })
                }}
                aria-label={t('training.inspection.previousMonth')}
                data-testid="training-inspection-previous"
              >
                ‹
              </Button>
              <span className="min-w-0 flex-1 text-center font-semibold" data-testid="training-inspection-month">
                {monthLabel(pack.month, locale)}
              </span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  go({ month: shiftMonth(pack.month, 1) })
                }}
                aria-label={t('training.inspection.nextMonth')}
                data-testid="training-inspection-next"
              >
                ›
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {pack?.group ? (
        <Button asChild className="min-h-11 w-full sm:w-auto sm:self-start">
          <Link
            href={inspectionHref({ groupId: pack.group.id, month: pack.month, print: true })}
            data-testid="training-inspection-print"
          >
            {t('training.inspection.print')}
          </Link>
        </Button>
      ) : null}
      {body}
    </section>
  )
}

export function InspectionPage() {
  return <TrainingClubFrame>{() => <Inspection />}</TrainingClubFrame>
}
